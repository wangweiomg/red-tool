/* 出海风控自测表 · 界面逻辑 */
(function () {
  'use strict';

  var Data = window.RISK_QUIZ_DATA;
  var Engine = window.RiskQuizEngine;
  if (!Data || !Engine) return;

  var Meta = Data.meta;
  var Questions = Data.questions;
  var Layers = Meta.calc.layers;
  var KEY = 'riskquiz.v1.state';

  var dimMap = {};
  var layerMap = {};
  var tagMap = {};
  for (var d = 0; d < Meta.dimensions.length; d += 1) {
    dimMap[Meta.dimensions[d].id] = Meta.dimensions[d];
  }
  for (var l = 0; l < Layers.length; l += 1) {
    layerMap[Layers[l].id] = Layers[l];
  }
  for (var t = 0; t < Meta.riskTags.length; t += 1) {
    tagMap[Meta.riskTags[t].risk] = Meta.riskTags[t];
  }

  var state = {
    screen: 'home',
    quiz: {
      index: 0,
      answered: false,
      picked: -1,
      answers: []
    },
    calc: {
      counts: {}
    },
    storageReady: false,
    sound: { sfx: true, bgm: true },
    profile: {
      attempts: 0,
      best: null,
      weak: null,
      calc: null
    }
  };
  var audio = {
    ctx: null,
    master: null,
    bgmRunning: false,
    bgmTimer: null,
    bgmStep: 0,
    bgmToken: 0
  };

  var els = {
    home: document.getElementById('home-screen'),
    quiz: document.getElementById('quiz-screen'),
    result: document.getElementById('result-screen'),
    calc: document.getElementById('calc-screen'),
    statAttempts: document.getElementById('stat-attempts'),
    statBest: document.getElementById('stat-best'),
    statWeak: document.getElementById('stat-weak'),
    sfxBtn: document.getElementById('toggle-sfx'),
    bgmBtn: document.getElementById('toggle-bgm'),
    soundNote: document.getElementById('sound-note'),
    openQuiz: document.getElementById('open-quiz'),
    openCalc: document.getElementById('open-calc'),
    storageNote: document.getElementById('storage-note'),
    quizBack: document.getElementById('quiz-back'),
    quizProgressText: document.getElementById('quiz-progress-text'),
    quizProgressBar: document.getElementById('quiz-progress-bar'),
    quizDim: document.getElementById('quiz-dim'),
    questionPrompt: document.getElementById('question-prompt'),
    options: document.getElementById('options'),
    feedback: document.getElementById('feedback'),
    feedbackTitle: document.getElementById('feedback-title'),
    feedbackExplain: document.getElementById('feedback-explain'),
    nextBtn: document.getElementById('next-btn'),
    resultKicker: document.getElementById('result-kicker'),
    resultScore: document.getElementById('result-score'),
    resultMax: document.getElementById('result-max'),
    resultLevelChip: document.getElementById('result-level-chip'),
    resultSummary: document.getElementById('result-summary'),
    resultWeak: document.getElementById('result-weak'),
    weakTitle: document.getElementById('weak-title'),
    weakDesc: document.getElementById('weak-desc'),
    againBtn: document.getElementById('again-btn'),
    resultHome: document.getElementById('result-home'),
    dimBars: document.getElementById('dim-bars'),
    reviewWrap: document.getElementById('review-wrap'),
    reviewCount: document.getElementById('review-count'),
    reviewList: document.getElementById('review-list'),
    calcBack: document.getElementById('calc-back'),
    calcCount: document.getElementById('calc-count'),
    calcLayers: document.getElementById('calc-layers'),
    calcRun: document.getElementById('calc-run'),
    calcResult: document.getElementById('calc-result'),
    calcCoverageScore: document.getElementById('calc-coverage-score'),
    calcCoverageLevel: document.getElementById('calc-coverage-level'),
    calcShares: document.getElementById('calc-shares'),
    calcNextKicker: document.getElementById('calc-next-kicker'),
    calcNextName: document.getElementById('calc-next-name'),
    calcReason: document.getElementById('calc-reason'),
    calcAction: document.getElementById('calc-action'),
    calcNote: document.getElementById('calc-note')
  };

  /* ---------- 屏幕切换 ---------- */

  function show(screen) {
    state.screen = screen;
    els.home.hidden = screen !== 'home';
    els.quiz.hidden = screen !== 'quiz';
    els.result.hidden = screen !== 'result';
    els.calc.hidden = screen !== 'calc';
    if (screen !== 'quiz' && screen !== 'calc' && screen !== 'result') {
      window.scrollTo(0, 0);
    }
  }

  function goHome() {
    show('home');
    renderHomeStats();
  }

  /* ---------- 平台存储（仅 window.xhs.miniTool，失败不回退浏览器存储） ---------- */

  function miniTool() {
    return window.xhs && window.xhs.miniTool;
  }

  function getStorage(key) {
    return new Promise(function (resolve) {
      var mt = miniTool();
      if (!mt || typeof mt.getStorage !== 'function') {
        resolve(null);
        return;
      }
      var settled = false;
      mt.getStorage({
        key: key,
        success: function (res) {
          if (!settled) { settled = true; resolve(res && res.data); }
        },
        fail: function () {
          if (!settled) { settled = true; resolve(null); }
        }
      });
    });
  }

  function setStorage(key, data) {
    var mt = miniTool();
    if (!mt || typeof mt.setStorage !== 'function') return;
    try {
      mt.setStorage({ key: key, data: data, fail: function () {} });
    } catch (error) {
      /* 忽略保存失败 */
    }
  }

  function save() {
    if (!state.storageReady) return;
    setStorage(KEY, JSON.stringify({
      attempts: state.profile.attempts,
      best: state.profile.best,
      weak: state.profile.weak,
      calc: state.profile.calc,
      sound: state.sound
    }));
  }

  function load() {
    var mt = miniTool();
    if (!mt || typeof mt.getStorage !== 'function') {
      state.storageReady = false;
      els.storageNote.hidden = false;
      return;
    }
    getStorage(KEY).then(function (raw) {
      if (raw == null || raw === '') {
        state.storageReady = true;
        els.storageNote.hidden = true;
        return;
      }
      state.storageReady = true;
      els.storageNote.hidden = true;
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.attempts === 'number') state.profile.attempts = parsed.attempts;
          if (typeof parsed.best === 'number') state.profile.best = parsed.best;
          if (typeof parsed.weak === 'string') state.profile.weak = parsed.weak;
          if (parsed.calc && typeof parsed.calc === 'object') state.profile.calc = parsed.calc;
          if (parsed.sound && typeof parsed.sound === 'object') {
            state.sound.sfx = parsed.sound.sfx !== false;
            state.sound.bgm = parsed.sound.bgm !== false;
          }
        }
      } catch (error) {
        /* 数据损坏则忽略 */
      }
      renderHomeStats();
      renderSound();
      restoreCalcForm();
    });
  }

  /* ---------- 音频（Web Audio 合成，无外部资源） ---------- */

  function ensureAudio() {
    if (!(window.AudioContext || window.webkitAudioContext)) return null;
    if (!audio.ctx) {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      try {
        audio.ctx = new Ctor();
        audio.master = audio.ctx.createGain();
        audio.master.gain.value = 0.6;
        audio.master.connect(audio.ctx.destination);
      } catch (error) {
        audio.ctx = null;
        return null;
      }
    }
    if (audio.ctx.state === 'suspended' && typeof audio.ctx.resume === 'function') {
      try {
        var ret = audio.ctx.resume();
        if (ret && typeof ret.catch === 'function') ret.catch(function () {});
      } catch (error) {
        /* 等下一次手势 */
      }
    }
    return audio.ctx;
  }

  function tone(freq, start, duration, type, volume) {
    var ctx = ensureAudio();
    if (!ctx || !audio.master) return;
    try {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      var t0 = ctx.currentTime + (start || 0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume || 0.05), t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (duration || 0.12));
      osc.connect(gain);
      gain.connect(audio.master);
      osc.start(t0);
      osc.stop(t0 + (duration || 0.12) + 0.03);
    } catch (error) {
      /* 忽略 */
    }
  }

  function playSfx(kind) {
    if (!state.sound.sfx) return;
    if (kind === 'tap') {
      tone(660, 0, 0.06, 'sine', 0.04);
    } else if (kind === 'click') {
      tone(520, 0, 0.05, 'sine', 0.03);
    } else if (kind === 'good') {
      tone(523.25, 0, 0.1, 'triangle', 0.05);
      tone(659.25, 0.06, 0.12, 'triangle', 0.05);
      tone(783.99, 0.13, 0.16, 'triangle', 0.045);
    } else if (kind === 'warn') {
      tone(440, 0, 0.1, 'triangle', 0.045);
      tone(392, 0.08, 0.14, 'triangle', 0.04);
    } else if (kind === 'danger') {
      tone(220, 0, 0.14, 'triangle', 0.05);
      tone(174.61, 0.09, 0.18, 'triangle', 0.045);
    } else if (kind === 'complete') {
      tone(392, 0, 0.12, 'sine', 0.05);
      tone(523.25, 0.08, 0.14, 'sine', 0.045);
      tone(659.25, 0.17, 0.16, 'sine', 0.045);
      tone(783.99, 0.26, 0.22, 'sine', 0.04);
    }
  }

  /* 舒缓背景音乐：C 大调五声音阶音乐盒 + C–Am–F–G 和弦铺底，32 步约 12.8 秒循环。 */
  var BGM_STEP = 400;
  var BGM_MELODY = [
    261.63, 0, 329.63, 0, 392, 0, 329.63, 0,
    293.66, 0, 329.63, 0, 440, 0, 392, 0,
    329.63, 0, 392, 0, 523.25, 0, 440, 0,
    392, 0, 329.63, 0, 261.63, 0, 0, 0
  ];
  var BGM_CHORDS = [
    [130.81, 164.81, 196.0],
    [110.0, 130.81, 164.81],
    [87.31, 110.0, 130.81],
    [98.0, 123.47, 146.83]
  ];

  function startBgm() {
    if (!state.sound.bgm || audio.bgmRunning) return;
    var ctx = ensureAudio();
    if (!ctx) return;
    audio.bgmRunning = true;
    audio.bgmStep = 0;
    audio.bgmToken += 1;
    var token = audio.bgmToken;

    function step() {
      if (!audio.bgmRunning || token !== audio.bgmToken) return;
      var index = audio.bgmStep % 32;
      var note = BGM_MELODY[index];
      if (note) {
        tone(note, 0, 1.0, 'sine', 0.026);
      }
      if (index % 8 === 0) {
        var chord = BGM_CHORDS[(index / 8) % 4];
        for (var i = 0; i < chord.length; i += 1) {
          tone(chord[i], i * 0.04, 2.4, 'sine', i === 0 ? 0.016 : 0.01);
        }
      }
      audio.bgmStep += 1;
      audio.bgmTimer = window.setTimeout(step, BGM_STEP);
    }
    step();
  }

  function stopBgm() {
    audio.bgmRunning = false;
    audio.bgmToken += 1;
    if (audio.bgmTimer) {
      window.clearTimeout(audio.bgmTimer);
      audio.bgmTimer = null;
    }
  }

  function renderSound() {
    els.sfxBtn.className = state.sound.sfx ? 'switch is-on' : 'switch';
    els.sfxBtn.setAttribute('aria-checked', state.sound.sfx ? 'true' : 'false');
    els.bgmBtn.className = state.sound.bgm ? 'switch is-on' : 'switch';
    els.bgmBtn.setAttribute('aria-checked', state.sound.bgm ? 'true' : 'false');
    els.soundNote.textContent = !(window.AudioContext || window.webkitAudioContext) ?
      '当前环境不支持声音播放。' :
      (state.sound.bgm ? '背景音乐已开启，离开页面会自动暂停。' : '背景音乐已关闭。');
  }

  /* ---------- 首页 ---------- */

  function renderHomeStats() {
    els.statAttempts.textContent = String(state.profile.attempts || 0);
    els.statBest.textContent = state.profile.best == null ? '—' : String(Math.round(state.profile.best));
    els.statWeak.textContent = state.profile.weak || '—';
  }

  /* ---------- 自测流程 ---------- */

  function startQuiz() {
    state.quiz = { index: 0, answered: false, picked: -1, answers: [] };
    show('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    var q = Questions[state.quiz.index];
    var total = Questions.length;
    els.quizProgressText.textContent = '第 ' + (state.quiz.index + 1) + ' / ' + total + ' 题';
    els.quizProgressBar.style.width = Math.round((state.quiz.index + 1) / total * 100) + '%';
    els.quizDim.textContent = dimMap[q.dim].name;
    els.questionPrompt.textContent = q.prompt;
    els.feedback.hidden = true;
    els.nextBtn.disabled = true;
    els.nextBtn.textContent = state.quiz.index === Questions.length - 1 ? '查看结果' : '下一题';

    els.options.textContent = '';
    var letters = ['A', 'B', 'C', 'D'];
    for (var i = 0; i < q.options.length; i += 1) {
      (function (index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'option';
        var letter = document.createElement('span');
        letter.className = 'option-letter';
        letter.textContent = letters[index];
        button.appendChild(letter);
        button.appendChild(document.createTextNode(q.options[index].text));
        button.addEventListener('click', function () {
          pickOption(index);
        });
        els.options.appendChild(button);
      }(i));
    }
  }

  function pickOption(index) {
    if (state.quiz.answered) return;
    state.quiz.answered = true;
    state.quiz.picked = index;

    var q = Questions[state.quiz.index];
    var option = q.options[index];
    var tag = tagMap[option.risk];
    var buttons = els.options.children;

    for (var i = 0; i < buttons.length; i += 1) {
      buttons[i].classList.add('mark-' + tagMap[q.options[i].risk].cls);
      if (i === index) {
        buttons[i].classList.add('picked');
      } else {
        buttons[i].classList.add('dimmed');
      }
      buttons[i].disabled = true;
    }

    els.feedbackTitle.textContent = tag.name;
    els.feedbackTitle.className = 'feedback-title ' + tag.cls;
    els.feedbackExplain.textContent = option.note;
    els.feedback.hidden = false;

    els.nextBtn.disabled = false;
    els.nextBtn.scrollIntoView(false);
    playSfx(option.risk === 0 ? 'good' : (option.risk === 3 ? 'danger' : 'warn'));
  }

  function nextStep() {
    if (els.nextBtn.disabled) return;
    state.quiz.answers[state.quiz.index] = state.quiz.picked;
    if (state.quiz.index < Questions.length - 1) {
      state.quiz.index += 1;
      state.quiz.answered = false;
      state.quiz.picked = -1;
      playSfx('click');
      renderQuestion();
      window.scrollTo(0, 0);
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    var result = Engine.evaluate(Meta, Questions, state.quiz.answers);
    recordResult(result);
    renderResult(result);
    playSfx('complete');
    show('result');
    window.scrollTo(0, 0);
  }

  function recordResult(result) {
    state.profile.attempts += 1;
    if (state.profile.best == null || result.total < state.profile.best) {
      state.profile.best = result.total;
    }
    if (result.weakest.ratio > 0) {
      state.profile.weak = result.weakest.dim.name;
    }
    save();
    renderHomeStats();
  }

  function fillClass(ratio) {
    if (ratio <= 0) return 'ok';
    if (ratio < 0.35) return 'warn';
    if (ratio < 0.6) return 'blind';
    return 'danger';
  }

  function renderResult(result) {
    els.resultKicker.textContent = '自测完成';
    els.resultScore.textContent = String(Math.round(result.total));
    els.resultMax.textContent = ' / ' + result.max + ' 分';
    els.resultLevelChip.textContent = result.level.name;
    els.resultLevelChip.className = 'level-chip ' + result.level.cls;
    els.resultSummary.textContent = result.level.summary;

    if (result.weakest.ratio > 0) {
      els.resultWeak.hidden = false;
      els.weakTitle.textContent = '你最可能在「' + result.weakest.dim.full + '」这一层出问题';
      els.weakDesc.textContent = result.weakest.dim.desc + '。本层得分 ' +
        Math.round(result.weakest.data.score) + ' / ' + Meta.dimMax +
        (result.weakest.data.blind > 0 ? '，含 ' + result.weakest.data.blind + ' 个明显盲区。' : '。');
    } else {
      els.resultWeak.hidden = true;
    }

    els.dimBars.textContent = '';
    for (var d = 0; d < Meta.dimensions.length; d += 1) {
      var dim = Meta.dimensions[d];
      var data = result.dims[dim.id] || { score: 0, blind: 0 };
      var ratio = data.score / Meta.dimMax;
      var row = document.createElement('div');
      row.className = 'dim-row';
      if (result.weakest.ratio > 0 && result.weakest.dim.id === dim.id) {
        row.classList.add('is-weak');
      }
      var top = document.createElement('div');
      top.className = 'dim-row-top';
      var name = document.createElement('span');
      name.className = 'dim-name';
      name.textContent = dim.full;
      var scoreEl = document.createElement('span');
      scoreEl.className = 'dim-score';
      scoreEl.textContent = Math.round(data.score) + ' / ' + Meta.dimMax;
      top.appendChild(name);
      top.appendChild(scoreEl);
      var track = document.createElement('div');
      track.className = 'dim-track';
      var fill = document.createElement('div');
      fill.className = 'dim-fill ' + fillClass(ratio);
      fill.style.width = Math.round(ratio * 100) + '%';
      track.appendChild(fill);
      row.appendChild(top);
      row.appendChild(track);
      els.dimBars.appendChild(row);
    }

    els.reviewList.textContent = '';
    els.reviewCount.textContent = result.review.length ? result.review.length + ' 项' : '全部稳健';
    if (!result.review.length) {
      els.reviewWrap.hidden = false;
      var empty = document.createElement('p');
      empty.className = 'review-empty';
      empty.textContent = '这次自测没有发现明显盲区，继续保持监控与回测节奏。';
      els.reviewList.appendChild(empty);
      return;
    }
    els.reviewWrap.hidden = false;
    for (var r = 0; r < result.review.length; r += 1) {
      var item = result.review[r];
      var tag = tagMap[item.option.risk];
      var card = document.createElement('div');
      card.className = 'review-item';
      var cardTop = document.createElement('div');
      cardTop.className = 'review-item-top';
      var dimTag = document.createElement('span');
      dimTag.className = 'review-dim';
      dimTag.textContent = dimMap[item.question.dim].name + ' · 第 ' + (item.index + 1) + ' 题';
      var badge = document.createElement('span');
      badge.className = 'review-badge ' + tag.cls;
      badge.textContent = tag.name;
      cardTop.appendChild(dimTag);
      cardTop.appendChild(badge);
      var prompt = document.createElement('p');
      prompt.className = 'review-prompt';
      prompt.textContent = item.question.prompt;
      var answer = document.createElement('p');
      answer.className = 'review-answer';
      var prefix = document.createElement('span');
      prefix.className = 'answer-prefix';
      prefix.textContent = '你的回答：';
      answer.appendChild(prefix);
      answer.appendChild(document.createTextNode(item.option.text));
      var note = document.createElement('p');
      note.className = 'review-note';
      note.textContent = item.option.note;
      card.appendChild(cardTop);
      card.appendChild(prompt);
      card.appendChild(answer);
      card.appendChild(note);
      els.reviewList.appendChild(card);
    }
  }

  /* ---------- 规则优先级计算器 ---------- */

  function layerCountOf(id) {
    return state.calc.counts[id] || 0;
  }

  function syncCalcTotal() {
    var sum = 0;
    for (var i = 0; i < Layers.length; i += 1) {
      sum += layerCountOf(Layers[i].id);
    }
    els.calcCount.value = String(sum);
  }

  function renderCalcLayers() {
    els.calcLayers.textContent = '';
    for (var i = 0; i < Layers.length; i += 1) {
      (function (layer) {
        var row = document.createElement('div');
        row.className = 'layer-row';
        var name = document.createElement('span');
        name.className = 'layer-name';
        name.textContent = layer.name;
        var hint = document.createElement('span');
        hint.className = 'layer-hint';
        hint.textContent = '建议约 ' + layer.baseShare + '%';
        var input = document.createElement('input');
        input.className = 'layer-count';
        input.type = 'number';
        input.setAttribute('inputmode', 'numeric');
        input.setAttribute('min', '0');
        input.setAttribute('max', '5000');
        input.setAttribute('step', '1');
        input.setAttribute('placeholder', '0');
        input.setAttribute('aria-label', layer.name + '层规则数量');
        input.value = String(layerCountOf(layer.id));
        input.addEventListener('input', function () {
          state.calc.counts[layer.id] = Engine.clampCount(input.value);
          syncCalcTotal();
        });
        row.appendChild(name);
        row.appendChild(hint);
        row.appendChild(input);
        els.calcLayers.appendChild(row);
      }(Layers[i]));
    }
    syncCalcTotal();
  }

  function restoreCalcForm() {
    if (!state.profile.calc) {
      renderCalcLayers();
      return;
    }
    var saved = state.profile.calc;
    if (saved.counts && typeof saved.counts === 'object') {
      for (var i = 0; i < Layers.length; i += 1) {
        var id = Layers[i].id;
        state.calc.counts[id] = Engine.clampCount(saved.counts[id]);
      }
    } else if (saved.covered && saved.covered.length) {
      // 旧格式迁移：把旧总数均摊到当时勾选的层
      var each = Math.max(1, Math.floor((saved.count || 0) / saved.covered.length));
      for (var j = 0; j < saved.covered.length; j += 1) {
        if (layerMap[saved.covered[j]]) state.calc.counts[saved.covered[j]] = each;
      }
    }
    renderCalcLayers();
  }

  function runCalc() {
    var result = Engine.analyze(Meta, { layerCounts: state.calc.counts });
    state.profile.calc = { counts: {} };
    for (var id in state.calc.counts) {
      if (Object.prototype.hasOwnProperty.call(state.calc.counts, id)) {
        state.profile.calc.counts[id] = state.calc.counts[id];
      }
    }
    save();

    els.calcCoverageScore.textContent = '覆盖 ' + result.coverageScore + ' / 5 · 合计 ' + result.count + ' 条';
    els.calcCoverageLevel.textContent = result.coverageLevel;
    els.calcCoverageLevel.className = 'level-chip ' + (
      result.coverageScore >= 4 ? 'ok' : (result.coverageScore >= 2 ? 'warn' : 'danger')
    );

    els.calcShares.textContent = '';
    for (var s = 0; s < result.shares.length; s += 1) {
      var share = result.shares[s];
      var row = document.createElement('div');
      row.className = 'share-row';
      if (result.next === share.id) row.classList.add('is-next');
      var name = document.createElement('span');
      name.className = 'share-name';
      name.textContent = share.name;
      var count = document.createElement('span');
      count.className = 'share-count';
      count.textContent = share.count + ' 条 · 占 ' + share.sharePct + '%';
      var vs = document.createElement('span');
      vs.className = 'share-vs';
      vs.textContent = '建议 ' + share.baseShare + '%';
      row.appendChild(name);
      row.appendChild(count);
      row.appendChild(vs);
      els.calcShares.appendChild(row);
    }

    if (result.next) {
      els.calcNextKicker.textContent = '下一优先补';
      els.calcNextName.textContent = result.nextName + '层';
    } else {
      els.calcNextKicker.textContent = '下一优先';
      els.calcNextName.textContent = '质量优化';
    }
    els.calcReason.textContent = result.reason;
    els.calcAction.textContent = result.action;
    els.calcNote.textContent = Meta.calc.note;
    els.calcResult.hidden = false;
    playSfx('good');
    window.scrollTo(0, document.body.scrollHeight);
  }

  /* ---------- 事件绑定 ---------- */

  els.openQuiz.addEventListener('click', function () {
    playSfx('click');
    startQuiz();
  });
  els.openCalc.addEventListener('click', function () {
    playSfx('click');
    show('calc');
  });
  els.quizBack.addEventListener('click', function () {
    playSfx('click');
    goHome();
  });
  els.nextBtn.addEventListener('click', nextStep);
  els.againBtn.addEventListener('click', function () {
    playSfx('click');
    startQuiz();
  });
  els.resultHome.addEventListener('click', function () {
    playSfx('click');
    goHome();
  });
  els.calcBack.addEventListener('click', function () {
    playSfx('click');
    goHome();
  });
  els.calcRun.addEventListener('click', runCalc);

  els.sfxBtn.addEventListener('click', function () {
    state.sound.sfx = !state.sound.sfx;
    renderSound();
    save();
    if (state.sound.sfx) playSfx('tap');
  });
  els.bgmBtn.addEventListener('click', function () {
    state.sound.bgm = !state.sound.bgm;
    renderSound();
    save();
    if (state.sound.bgm) {
      ensureAudio();
      startBgm();
    } else {
      stopBgm();
    }
  });

  function unlockAudioOnGesture() {
    ensureAudio();
    if (state.sound.bgm) startBgm();
  }
  document.addEventListener('pointerdown', unlockAudioOnGesture, { once: true });
  document.addEventListener('keydown', unlockAudioOnGesture, { once: true });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopBgm();
    } else if (state.sound.bgm) {
      startBgm();
    }
  });

  /* ---------- 启动 ---------- */

  renderHomeStats();
  renderSound();
  renderCalcLayers();
  load();
}());
