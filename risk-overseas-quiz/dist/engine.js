/*
 * 出海风控自测表 · 判分与优先级计算引擎
 * 纯逻辑，不依赖 DOM，可在 Node 中测试。
 */
(function (global) {
  'use strict';

  /* ---------- 自测判分 ---------- */

  function clampCount(value) {
    var n = parseInt(value, 10);
    if (isNaN(n)) n = 0;
    if (n < 0) n = 0;
    if (n > 5000) n = 5000;
    return n;
  }

  function optionOf(question, index) {
    if (typeof index !== 'number' || index < 0 || index >= question.options.length) {
      return null;
    }
    return question.options[index];
  }

  // answers: 与 questions 等长的数组，每项是选项下标；未作答（null/undefined）跳过不扣分
  // 权重归一：每题按「最高风险选项」归一到满分 3 分（满分 90，每层 15），保证各层可横向比较
  function score(questions, answers) {
    var dims = {};
    var total = 0;
    var review = [];
    var i;
    for (i = 0; i < questions.length; i += 1) {
      var q = questions[i];
      var option = optionOf(q, answers[i]);
      if (!option) continue;
      var qMax = 0;
      for (var k = 0; k < q.options.length; k += 1) {
        if (q.options[k].risk > qMax) qMax = q.options[k].risk;
      }
      var weight = qMax > 0 ? 3 / qMax : 1;
      var contribution = option.risk * weight;
      if (!dims[q.dim]) dims[q.dim] = { score: 0, blind: 0 };
      dims[q.dim].score += contribution;
      if (option.risk >= 2) dims[q.dim].blind += 1;
      total += contribution;
      if (option.risk > 0) {
        review.push({ question: q, index: i, option: option });
      }
    }
    return { total: total, dims: dims, review: review };
  }

  function levelOf(total, levels) {
    for (var i = 0; i < levels.length; i += 1) {
      if (total >= levels[i].min && total <= levels[i].max) return levels[i];
    }
    return levels[levels.length - 1];
  }

  // 最薄弱层：按 风险占比（得分/单层满分）取最高；占比相同看得分，再相同按维度顺序取先出现者
  function weakest(dims, dimensions, dimMax) {
    var best = null;
    for (var i = 0; i < dimensions.length; i += 1) {
      var dim = dimensions[i];
      var data = dims[dim.id] || { score: 0, blind: 0 };
      var ratio = dimMax > 0 ? data.score / dimMax : 0;
      if (!best) {
        best = { dim: dim, data: data, ratio: ratio };
        continue;
      }
      if (ratio > best.ratio || (ratio === best.ratio && data.score > best.data.score)) {
        best = { dim: dim, data: data, ratio: ratio };
      }
    }
    return best;
  }

  function evaluate(meta, questions, answers) {
    var s = score(questions, answers);
    return {
      total: s.total,
      max: meta.maxScore,
      level: levelOf(s.total, meta.levels),
      dims: s.dims,
      review: s.review,
      weakest: weakest(s.dims, meta.dimensions, meta.dimMax)
    };
  }

  /* ---------- 反欺诈规则优先级计算器 ---------- */

  function layerById(layers, id) {
    for (var i = 0; i < layers.length; i += 1) {
      if (layers[i].id === id) return layers[i];
    }
    return null;
  }

  // input.layerCounts: { identity: n, device: n, behavior: n, multi: n, relation: n }
  // 每层 0..5000；数量为 0 的层视为未覆盖。
  // 推荐顺序：先补未覆盖层（按 pri）；全覆盖后总量 < thinCount 补最薄的层（并列先补建议占比高者）；
  // 总量 thinCount–balancedCount 补「实际占比与建议占比差距最大」的层；达到 balancedCount 后不再补层，转质量动作。
  function analyze(meta, input) {
    var calc = meta.calc;
    var layers = calc.layers;
    var counts = {};
    var total = 0;
    var covered = [];
    var gaps = [];
    var shares = [];
    var i;

    for (i = 0; i < layers.length; i += 1) {
      var layer = layers[i];
      var raw = input && input.layerCounts ? input.layerCounts[layer.id] : 0;
      var n = clampCount(raw);
      counts[layer.id] = n;
      total += n;
      if (n > 0) covered.push(layer.id);
      else gaps.push(layer);
    }

    var coverageScore = covered.length;
    var coverageLevel = calc.coverageLevels[coverageScore];

    for (i = 0; i < layers.length; i += 1) {
      var shareLayer = layers[i];
      var sharePct = total > 0 ? Math.round(counts[shareLayer.id] / total * 100) : 0;
      shares.push({
        id: shareLayer.id,
        name: shareLayer.name,
        count: counts[shareLayer.id],
        sharePct: sharePct,
        baseShare: shareLayer.baseShare,
        deficit: shareLayer.baseShare - sharePct
      });
    }

    // 选层通用比较：defV 大者优先；并列时建议占比高者优先，再并列取 pri 小者
    function betterPick(candidate, current) {
      var cDef = candidate.baseShare - (total > 0 ? Math.round(counts[candidate.id] / total * 100) : 0);
      var curDef = current.baseShare - (total > 0 ? Math.round(counts[current.id] / total * 100) : 0);
      if (cDef > curDef) return true;
      if (cDef === curDef && candidate.baseShare > current.baseShare) return true;
      if (cDef === curDef && candidate.baseShare === current.baseShare && candidate.pri < current.pri) return true;
      return false;
    }

    var next = null;
    var reason = '';
    var action = '';

    if (gaps.length > 0) {
      next = gaps[0];
      reason = next.gapReason + '（当前该层规则数为 0。）';
      action = next.gapAction;
    } else if (total < calc.thinCount) {
      var thinnest = layers[0];
      for (i = 1; i < layers.length; i += 1) {
        var cur = layers[i];
        if (counts[cur.id] < counts[thinnest.id]) {
          thinnest = cur;
        } else if (counts[cur.id] === counts[thinnest.id] && betterPick(cur, thinnest)) {
          thinnest = cur;
        }
      }
      next = thinnest;
      reason = '五类信号都已覆盖，但规则总量只有 ' + total + ' 条，平均每层不足 3 条，深度不够。「' +
        thinnest.name + '」层当前仅 ' + counts[thinnest.id] + ' 条，优先补强。';
      action = thinnest.gapAction;
    } else if (total < calc.balancedCount) {
      var pick = layers[0];
      for (i = 1; i < layers.length; i += 1) {
        if (betterPick(layers[i], pick)) pick = layers[i];
      }
      next = pick;
      var pickShare = total > 0 ? Math.round(counts[pick.id] / total * 100) : 0;
      reason = '五层已覆盖，总量 ' + total + ' 条。与建议占比相比，「' + pick.name +
        '」层缺口最大（当前 ' + counts[pick.id] + ' 条，占 ' + pickShare +
        '%，建议约 ' + pick.baseShare + '%）。下一优先补这一层。';
      action = pick.gapAction;
    } else {
      next = null;
      reason = '规则总量已达 ' + total + ' 条，继续堆数量边际收益很低。下一优先不是补层，而是质量动作：回测通过率与误杀率、清理失效规则、做阈值版本管理。';
      action = '对现有规则池做一次全量效果回测，下线无贡献规则，给剩余规则补上 owner 与阈值版本记录。';
    }

    return {
      count: total,
      counts: counts,
      covered: covered,
      coverageScore: coverageScore,
      coverageLevel: coverageLevel,
      gaps: gaps.map(function (g) { return g.id; }),
      shares: shares,
      next: next ? next.id : null,
      nextName: next ? next.name : null,
      reason: reason,
      action: action
    };
  }

  global.RiskQuizEngine = {
    clampCount: clampCount,
    optionOf: optionOf,
    score: score,
    levelOf: levelOf,
    weakest: weakest,
    evaluate: evaluate,
    layerById: layerById,
    analyze: analyze
  };
}(typeof window !== 'undefined' ? window : this));
