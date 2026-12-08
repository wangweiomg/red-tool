'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const sandbox = { window: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '..', 'dist', 'data.js'), 'utf8'),
  sandbox
);
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '..', 'dist', 'engine.js'), 'utf8'),
  sandbox
);

const Data = sandbox.window.RISK_QUIZ_DATA;
const Engine = sandbox.window.RiskQuizEngine;
const Meta = Data.meta;
const Qs = Data.questions;

assert.ok(Data && Engine, 'data and engine exist');

/* ---------- 数据完整性 ---------- */

assert.strictEqual(Qs.length, 30, '30 questions');
assert.strictEqual(Meta.questionCount, 30, 'meta questionCount');
assert.strictEqual(Meta.maxScore, 90, 'max score 90');
assert.strictEqual(Meta.dimMax, 15, 'dim max 15');
assert.strictEqual(Meta.dimensions.length, 6, 'six dimensions');
assert.strictEqual(Meta.calc.layers.length, 5, 'five calc layers');
assert.strictEqual(Meta.calc.coverageLevels.length, 6, 'six coverage levels');

const dimIds = {};
for (const dim of Meta.dimensions) {
  assert.ok(dim.id && dim.name && dim.full && dim.desc, 'dimension fields ' + dim.id);
  assert.ok(!dimIds[dim.id], 'unique dimension ' + dim.id);
  dimIds[dim.id] = true;
}

const layerIds = {};
let layerPri = 0;
for (const layer of Meta.calc.layers) {
  assert.ok(layer.id && layer.name && layer.gapReason && layer.gapAction, 'layer fields ' + layer.id);
  assert.ok(!layerIds[layer.id], 'unique layer ' + layer.id);
  layerIds[layer.id] = true;
  assert.ok(layer.pri > layerPri, 'layer pri ascending ' + layer.id);
  layerPri = layer.pri;
}

const ids = {};
const dimCounts = {};
for (const q of Qs) {
  assert.ok(q.id && q.prompt && q.dim, 'question fields ' + q.id);
  assert.ok(dimIds[q.dim], 'valid dim ' + q.id);
  assert.ok(!ids[q.id], 'unique question ' + q.id);
  ids[q.id] = true;
  assert.strictEqual(q.options.length, 4, 'four options ' + q.id);
  dimCounts[q.dim] = (dimCounts[q.dim] || 0) + 1;

  let safeCount = 0;
  for (const opt of q.options) {
    assert.ok(opt.id && opt.text && opt.note, 'option fields ' + q.id + ':' + opt.id);
    assert.ok(Number.isInteger(opt.risk) && opt.risk >= 0 && opt.risk <= 3,
      'risk range ' + q.id + ':' + opt.id);
    if (opt.risk === 0) safeCount += 1;
  }
  assert.strictEqual(safeCount, 1, 'exactly one safe option ' + q.id);
}

for (const dim of Meta.dimensions) {
  assert.strictEqual(dimCounts[dim.id], 5, 'five questions for ' + dim.id);
}

/* ---------- 判分 ---------- */

// 全选稳健答案：0 分，低危，无 review
const safeAnswers = Qs.map((q) => q.options.findIndex((o) => o.risk === 0));
let result = Engine.evaluate(Meta, Qs, safeAnswers);
assert.strictEqual(result.total, 0, 'all-safe total 0');
assert.strictEqual(result.level.id, 'low', 'all-safe level low');
assert.strictEqual(result.review.length, 0, 'all-safe no review');
assert.strictEqual(result.weakest.ratio, 0, 'all-safe weakest ratio 0');

// 全选最高风险答案：90 分，高危，30 条 review
const worstAnswers = Qs.map((q) => q.options.reduce(
  (worst, o, i) => (o.risk > q.options[worst].risk ? i : worst), 0));
result = Engine.evaluate(Meta, Qs, worstAnswers);
assert.strictEqual(result.total, 90, 'all-worst total 90');
assert.strictEqual(result.level.id, 'high', 'all-worst level high');
assert.strictEqual(result.review.length, 30, 'all-worst 30 review items');

// 未作答跳过不扣分
result = Engine.evaluate(Meta, Qs, [0]);
assert.strictEqual(result.total, 0, 'unanswered skipped');
result = Engine.evaluate(Meta, Qs, new Array(30).fill(null));
assert.strictEqual(result.total, 0, 'null answers skipped');

// 只让收款账户维度出问题：payout 6/15，应为最薄弱层
const partial = safeAnswers.slice();
const q06 = Qs.findIndex((q) => q.id === 'q06');
const q07 = Qs.findIndex((q) => q.id === 'q07');
partial[q06] = Qs[q06].options.findIndex((o) => o.risk === 3);
partial[q07] = Qs[q07].options.findIndex((o) => o.risk === 3);
result = Engine.evaluate(Meta, Qs, partial);
assert.strictEqual(result.total, 6, 'partial total 6');
assert.strictEqual(result.level.id, 'low', 'partial level low');
assert.strictEqual(result.dims.payout.score, 6, 'payout score 6');
assert.strictEqual(result.dims.payout.blind, 2, 'payout blind count 2');
assert.strictEqual(result.weakest.dim.id, 'payout', 'weakest is payout');
assert.strictEqual(result.review.length, 2, 'partial review 2');

// 平局时按维度顺序取先出现者
const tie = safeAnswers.slice();
for (const id of ['q01', 'q06']) {
  const idx = Qs.findIndex((q) => q.id === id);
  tie[idx] = Qs[idx].options.findIndex((o) => o.risk === 3);
}
result = Engine.evaluate(Meta, Qs, tie);
assert.strictEqual(result.dims.device.score, result.dims.payout.score, 'tie scores equal');
assert.strictEqual(result.weakest.dim.id, 'device', 'tie broken by dimension order');

/* ---------- 等级边界 ---------- */

assert.strictEqual(Engine.levelOf(0, Meta.levels).id, 'low');
assert.strictEqual(Engine.levelOf(10, Meta.levels).id, 'low');
assert.strictEqual(Engine.levelOf(11, Meta.levels).id, 'mid');
assert.strictEqual(Engine.levelOf(25, Meta.levels).id, 'mid');
assert.strictEqual(Engine.levelOf(26, Meta.levels).id, 'high');
assert.strictEqual(Engine.levelOf(90, Meta.levels).id, 'high');

/* ---------- 计算器（分层数量输入） ---------- */

const L0 = { identity: 0, device: 0, behavior: 0, multi: 0, relation: 0 };

// 全空白：下一优先补身份层
let calc = Engine.analyze(Meta, { layerCounts: L0 });
assert.strictEqual(calc.count, 0, 'empty total 0');
assert.strictEqual(calc.coverageScore, 0, 'coverage 0');
assert.strictEqual(calc.coverageLevel, '无覆盖', 'coverage level 无覆盖');
assert.strictEqual(calc.next, 'identity', 'next is identity');
assert.strictEqual(calc.gaps.length, 5, 'five gaps');

// 只覆盖身份：下一优先补设备
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 5, device: 0, behavior: 0, multi: 0, relation: 0 }
});
assert.strictEqual(calc.coverageScore, 1, 'coverage 1');
assert.strictEqual(calc.coverageLevel, '危险', 'coverage level 危险');
assert.strictEqual(calc.next, 'device', 'next is device');

// 覆盖身份+设备：下一优先补行为
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 3, device: 4, behavior: 0, multi: 0, relation: 0 }
});
assert.strictEqual(calc.next, 'behavior', 'next is behavior');
assert.strictEqual(calc.covered.join(','), 'identity,device', 'covered order by pri');

// 五层全覆盖但总量不足（10 < 15）：补最薄的层；并列时先补建议占比高的层（设备）
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 2, device: 2, behavior: 2, multi: 2, relation: 2 }
});
assert.strictEqual(calc.coverageScore, 5, 'coverage 5');
assert.strictEqual(calc.coverageLevel, '完整', 'coverage level 完整');
assert.strictEqual(calc.next, 'device', 'thin stack next is device');
assert.ok(calc.reason.indexOf('深度不够') !== -1, 'thin reason mentions depth');

// 五层全覆盖、总量适中：与建议占比差距最大的层优先
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 20, device: 2, behavior: 3, multi: 3, relation: 2 }
});
assert.strictEqual(calc.count, 30, 'total 30');
assert.strictEqual(calc.next, 'device', 'biggest deficit is device');
assert.ok(calc.reason.indexOf('缺口最大') !== -1, 'balanced reason mentions gap');

calc = Engine.analyze(Meta, {
  layerCounts: { identity: 15, device: 5, behavior: 5, multi: 3, relation: 2 }
});
assert.strictEqual(calc.next, 'multi', 'second case next is multi');

// 占比明细
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 20, device: 2, behavior: 3, multi: 3, relation: 2 }
});
assert.strictEqual(calc.shares.length, 5, 'five share rows');
assert.strictEqual(calc.shares[0].id, 'identity', 'share order by pri');
assert.strictEqual(calc.shares[0].sharePct, 67, 'identity share 67%');
assert.strictEqual(calc.shares[0].baseShare, 20, 'identity baseShare 20');
assert.ok(calc.shares[0].deficit < 0, 'identity over-represented');

// 数量充足：质量优先，不再补层
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 20, device: 25, behavior: 25, multi: 20, relation: 10 }
});
assert.strictEqual(calc.count, 100, 'total 100');
assert.strictEqual(calc.next, null, 'large stack next is null');
assert.ok(calc.reason.indexOf('质量') !== -1, 'large reason mentions quality');
assert.ok(calc.action.length > 0, 'large stack still has action');

// 输入钳制与清洗
assert.strictEqual(Engine.clampCount('abc'), 0, 'non-numeric to 0');
assert.strictEqual(Engine.clampCount(-5), 0, 'negative to 0');
assert.strictEqual(Engine.clampCount(999999), 5000, 'over max to 5000');
assert.strictEqual(Engine.clampCount('23'), 23, 'numeric string parsed');
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 'abc', device: -5, behavior: 999999, multi: 0, relation: 0 }
});
assert.strictEqual(calc.counts.identity, 0, 'invalid identity clamped');
assert.strictEqual(calc.counts.device, 0, 'negative device clamped');
assert.strictEqual(calc.counts.behavior, 5000, 'over-max behavior clamped');
assert.strictEqual(calc.coverageScore, 1, 'coverage 1 after clamp');
assert.strictEqual(calc.count, 5000, 'total after clamp');

// 缺层时其余层全 0 也不影响缺口推荐顺序
calc = Engine.analyze(Meta, {
  layerCounts: { identity: 7, device: 0, behavior: 0, multi: 0, relation: 3 }
});
assert.strictEqual(calc.next, 'device', 'gap order device before behavior/multi');

console.log('risk overseas quiz tests passed, questions:', Qs.length);
