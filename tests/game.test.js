import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/game.js';
import * as b from '../src/battle.js';
import * as t from '../src/training.js';
import * as s from '../src/storage.js';
import { config, items, modes } from '../src/data/config.js';
import { monsters, byId } from '../src/data/monsters.js';
import { floors } from '../src/data/tower.js';
import { questions, generateQuestion } from '../src/data/questions.js';
import { sprite } from '../src/art.js';

const fresh = () => g.newGame();
const train = (state, count, target = 'seed') =>
  questions.slice(0, count).forEach((q) => t.recordAnswer(state, q, q.answer, { target }));
const fullHp = { hp: 100, atk: 40, def: 20, mag: 40, res: 20, spd: 30, crit: 0, heal: 1, proc: 0 };
const combat = (id, slot, stats = {}) => ({
  ...byId[id],
  slot,
  level: 1,
  evolved: false,
  skillLevel: 1,
  stats: { ...fullHp, ...stats },
});

test('物理・魔法の防御と最低ダメージ', () => {
  assert.equal(b.damage(100, 0), 100);
  assert.equal(b.damage(100, 40), 53);
  assert.equal(b.damage(25, 90, 0.1), 1);
  const magic = b.simulateBattle([combat('ice', 0, { spd: 80 })], [combat('seed', 0, { res: 100, def: 0 })], {
    seed: 77,
  });
  assert.ok(magic.events[0].amount < 20);
});
test('火木水、光闇、無属性の相性', () => {
  for (const [a, c] of [
    ['fire', 'wood'],
    ['wood', 'water'],
    ['water', 'fire'],
  ]) {
    assert.equal(b.affinity(a, c), 1.27);
    assert.equal(b.affinity(c, a), 0.79);
  }
  assert.equal(b.affinity('light', 'dark'), 1.27);
  assert.equal(b.affinity('dark', 'light'), 1.27);
  assert.equal(b.affinity('neutral', 'wood'), 1);
});
test('固有スキル、必殺技と回復が自動発動する', () => {
  const battle = b.simulateBattle(
    [combat('axolotl', 0), combat('wind', 1)],
    [combat('golem', 0, { hp: 720, atk: 23 })],
    { seed: 42 },
  );
  assert.ok(battle.events.some((event) => event.label.includes('しずくの歌')));
  assert.ok(battle.events.some((event) => event.label.startsWith('必殺技')));
  assert.ok(battle.summary[0].healing > 0);
});
test('やけどと眠りがターンに反映される', () => {
  const battle = b.simulateBattle(
    [combat('lamp', 0), combat('mushroom', 1)],
    [combat('golem', 0, { hp: 1000, atk: 17 })],
    { seed: 11 },
  );
  assert.ok(battle.events.some((event) => event.label === 'やけど'));
  assert.ok(battle.events.some((event) => event.label === '眠りでおやすみ'));
});
test('前衛を優先し、貫通は後衛を狙う', () => {
  const enemies = [combat('seed', 0, { spd: 8, hp: 500 }), combat('ghost', 3, { spd: 8, hp: 500 })];
  const battle = b.simulateBattle([combat('tiger', 0, { spd: 80, proc: 1 })], enemies, { seed: 12 });
  assert.equal(battle.events[0].target, '1-3');
  assert.equal(
    b
      .simulateBattle([combat('seed', 0, { spd: 80 })], enemies, { seed: 120 })
      .events.find((x) => x.kind === 'hit').target,
    '1-0',
  );
});
test('敵全滅で勝利、味方全滅と時間切れで敗北', () => {
  assert.equal(b.simulateBattle([combat('flame', 0, { atk: 500, spd: 80 })], [combat('seed', 0)]).won, true);
  assert.equal(b.simulateBattle([combat('seed', 0)], [combat('flame', 0, { atk: 500, spd: 80 })]).won, false);
  const draw = b.simulateBattle([combat('seed', 0, { hp: 100000 })], [combat('turtle', 0, { hp: 100000 })]);
  assert.equal(draw.timedOut, true);
  assert.equal(draw.won, false);
});
test('同じシードの結果は再生速度ごとに一致し、標準戦は15〜28秒', () => {
  const state = fresh(),
    reference = b.battleFor(state, floors[0], 4242);
  for (const speed of [1, 2, 4]) {
    const result = b.battleFor(state, floors[0], 4242);
    assert.deepEqual(result, reference);
    assert.equal(b.battleDelay(speed, result) * speed, b.battleDelay(1, reference));
    const duration = (result.events.length + 1) * b.battleDelay(1, result);
    assert.ok(duration >= 15000 && duration <= 28000);
  }
});
test('初回の魔塔報酬、加入、再戦、重複時の魂', () => {
  const state = fresh(),
    first = g.rewardsForBattle(state, floors[0], { won: true, combo: 0 }, 0, () => 0.99);
  assert.deepEqual(first.joins, ['bird']);
  assert.equal(state.nextFloor, 2);
  assert.ok(first.gear);
  assert.equal(g.recruit(state, 'bird'), false);
  assert.equal(state.items.essence, 1);
  const replay = g.rewardsForBattle(state, floors[0], { won: true, combo: 0 }, 0, () => 0.99);
  assert.equal(state.nextFloor, 2);
  assert.deepEqual(replay.joins, []);
  assert.equal(replay.gear, null);
});
test('召喚の素材を消費し、所持不足は変更しない', () => {
  const state = fresh();
  assert.equal(g.summon(state), null);
  state.items.shard = 4;
  assert.ok(g.summon(state, () => 0.75).id);
  assert.equal(state.items.shard, 0);
});
test('TPで指名交換し、交換券で未解放のマモノを指名できる', () => {
  const state = fresh();
  state.points = 100;
  assert.equal(g.exchange(state, 'orb'), false);
  assert.equal(g.exchange(state, 'bird'), true);
  assert.equal(state.points, 100 - g.exchangeCost('bird'));
  state.items.monsterTicket = 1;
  assert.equal(g.exchange(state, 'orb', true), true);
  assert.equal(state.items.monsterTicket, 0);
});
test('経験値からレベルが上がり、上限を超えない', () => {
  const member = g.newMember();
  assert.equal(g.grantXp(member, g.nextXp(1)), true);
  assert.equal(member.level, 2);
  assert.equal(member.xp, 0);
  g.grantXp(member, 100000);
  assert.equal(member.level, config.maxLevel);
  assert.equal(member.xp, 0);
});
test('修行素材を使って進化・覚醒・スキル強化できる', () => {
  const state = fresh();
  train(state, 20);
  const per = g.stats('seed', state.owned.seed);
  assert.equal(g.upgrade(state, 'seed', 'evolve'), true);
  assert.ok(g.stats('seed', state.owned.seed).hp > per.hp);
  assert.equal(g.upgrade(state, 'seed', 'awaken'), false);
  state.items.essence = 2;
  assert.equal(g.upgrade(state, 'seed', 'awaken'), true);
  assert.equal(g.upgrade(state, 'seed', 'skill'), true);
  assert.equal(state.owned.seed.skill, 2);
  assert.equal(state.items.evolution, 1);
  assert.equal(state.items.awakening, 0);
});
test('装備の能力差・自動装備・個数管理・一括売却', () => {
  const state = fresh(),
    before = g.stats('axolotl', state.owned.axolotl);
  g.autoGear(state, 'axolotl');
  assert.equal(state.owned.axolotl.gear.weapon, 'twig');
  assert.equal(g.stats('axolotl', state.owned.axolotl).mag, before.mag + 7);
  assert.equal(g.equip(state, 'seed', 'weapon', 'twig'), false);
  g.addGear(state, 'twig');
  g.addGear(state, 'twig');
  assert.equal(g.salvage(state, ['twig', 'vest']), 2);
  assert.equal(state.gear.twig, 1);
  assert.equal(state.gear.vest, 1);
});
test('方向リンクは両者の実ステータスに反映される', () => {
  const state = fresh(),
    before = g.teamPower(state);
  assert.equal(g.linksFor(state.teams[0]).length, 2);
  assert.ok(g.lineup(state)[0].stats.def > g.stats('seed', state.owned.seed).def);
  g.setSlot(state, 3, 'axolotl');
  assert.equal(g.linksFor(state.teams[0]).length, 1);
  assert.ok(g.teamPower(state) < before);
  g.setSlot(state, 0, 'flame');
  assert.equal(new Set(state.teams[0].filter(Boolean)).size, 3);
});
test('追加チームは段階開放され、最大5隊・各6枠', () => {
  const state = fresh();
  assert.equal(g.addTeam(state), false);
  state.nextFloor = 18;
  for (let i = 1; i < 5; i++) assert.equal(g.addTeam(state), true);
  assert.equal(g.addTeam(state), false);
  assert.ok(state.teams.every((team) => team.length === 6));
  g.autoTeam(state);
  assert.equal(state.teams[4].filter(Boolean).length, 3);
});
test('出撃コンボは連勝・十分な別メンバーを要求し、上限内で強化', () => {
  const state = fresh();
  state.nextFloor = 18;
  for (let i = 0; i < 4; i++) g.addTeam(state);
  for (const [i, id] of ['bird', 'cat', 'tiger', 'horse'].entries()) {
    g.recruit(state, id);
    state.teams[i + 1][0] = id;
  }
  g.recordSortie(state, 0, true);
  assert.equal(g.comboFor(state, 0), 0);
  for (let i = 1; i < 4; i++) {
    assert.equal(g.comboFor(state, i), i);
    g.recordSortie(state, i, true);
  }
  assert.equal(g.comboFor(state, 4), 3);
  assert.equal(b.battleFor(state, floors[0], 15, 4).combo, 3);
  g.recordSortie(state, 4, false);
  assert.equal(g.comboFor(state, 0), 0);
  state.teams[1] = [...state.teams[0]];
  g.recordSortie(state, 0, true);
  assert.equal(g.comboFor(state, 1), 0);
});
test('階のボス配置、エリア切替、修行条件', () => {
  const state = fresh();
  state.nextFloor = 20;
  assert.deepEqual(
    floors.filter((f) => f.boss).map((f) => f.number),
    [5, 10, 15, 20],
  );
  assert.notEqual(floors[9].zone, floors[10].zone);
  assert.equal(g.canEnter(state, 11), false);
  train(state, 12);
  assert.equal(g.canEnter(state, 20), true);
});
test('4択と全角を含む数値入力を判定する', () => {
  const q = questions[0];
  assert.equal(t.isCorrect(q, q.answer), true);
  assert.equal(t.isCorrect(q, q.options[1]), false);
  assert.ok(t.isCorrect({ answer: '4' }, ' ４.０ '));
  assert.equal(t.isCorrect({ answer: '4' }, '4e0'), false);
});
test('難易度は初回正答を参照して上げ下げし、苦手を優先する', () => {
  const state = fresh();
  assert.equal(t.difficulty(state), 1);
  train(state, 6);
  assert.ok(t.difficulty(state, 'reading') > 1);
  for (const q of questions.slice(12, 22))
    t.recordAnswer(state, { ...q, level: 3 }, q.options[1], { target: 'seed' });
  assert.equal(t.difficulty(state, 'reading'), 2);
  const review = t.chooseQuestion(state, 'review');
  assert.ok(t.reviewQuestions(state).some((row) => row.id === review.id));
  for (const mode of Object.keys(modes))
    assert.ok(modes[mode][1].includes(t.chooseQuestion(state, mode).subject));
});
test('1・3・5・10・20・30問の修行報酬と周期・一回報酬', () => {
  const state = fresh();
  train(state, 60);
  assert.equal(state.points, 180);
  assert.equal(state.items.ore, 20);
  assert.equal(state.items.gearTicket, 12);
  assert.equal(state.items.evolution, 6);
  assert.equal(state.items.awakening, 3);
  assert.equal(state.items.monsterTicket, 1);
});
test('直後の再挑戦・連打で再報酬が発生せず、間隔を空けた復習は対象', () => {
  const state = fresh(),
    q = questions[0];
  const record = (answer, immediate = false) =>
    t.recordAnswer(state, q, answer, { target: 'seed', hints: 1, immediate });
  assert.equal(record('誤答').rewarded, false);
  assert.equal(record(q.answer, true).rewarded, false);
  assert.equal(record(q.answer).rewarded, true);
  assert.equal(record(q.answer).rewarded, false);
  questions.slice(1, 9).forEach((item) => t.recordAnswer(state, item, item.answer, { target: 'seed' }));
  assert.equal(record(q.answer).rewarded, true);
  assert.equal(state.credits, 10);
});
test('初回と再挑戦、ヒント、回答時間、日時を別記録', () => {
  const state = fresh(),
    q = questions[0],
    date = new Date('2026-12-09T10:30:00+09:00');
  t.recordAnswer(state, q, q.options[2], { target: 'seed', date, seconds: 7, hints: 0 });
  t.recordAnswer(state, q, q.answer, { target: 'seed', date, seconds: 5, hints: 2, immediate: true });
  const report = t.learningReport(state);
  assert.equal(report.first, 0);
  assert.equal(report.correct, 1);
  assert.equal(report.seconds, 12);
  assert.equal(state.history[1].retry, true);
  assert.equal(state.history[1].hints, 2);
  assert.equal(report.days[0].count, 2);
  assert.equal(state.history[0].date, date.toISOString());
});
test('表示する正解残数と実際に進化できる時点が一致', () => {
  const state = fresh();
  assert.equal(t.growthGoals(state, 'seed').evolution, 10);
  train(state, 9);
  assert.equal(t.growthGoals(state, 'seed').evolution, 1);
  t.recordAnswer(state, questions[9], questions[9].answer, { target: 'seed' });
  assert.equal(t.growthGoals(state, 'seed').evolution, 0);
  assert.equal(g.upgradeList(state, 'seed').evolve.available, true);
});
test('修行前後の戦力・TPが実データと一致', () => {
  const state = fresh(),
    start = t.trainingSnapshot(state, 'seed');
  train(state, 5);
  const end = t.trainingSnapshot(state, 'seed');
  assert.equal(end.power, g.power(g.stats('seed', state.owned.seed)));
  assert.ok(end.power > start.power);
  assert.equal(end.points - start.points, 15);
});
test('自動セーブとロード、バージョン付きの入出力', () => {
  const cache = new Map(),
    storage = { getItem: (key) => cache.get(key), setItem: (key, val) => cache.set(key, val) };
  const state = fresh();
  train(state, 4);
  g.autoGear(state, 'seed');
  assert.deepEqual(s.loadGame(storage), fresh());
  s.saveGame(state, storage);
  assert.deepEqual(s.loadGame(storage), state);
  assert.deepEqual(s.importSave(s.exportSave(state)), state);
  assert.throws(() => s.importSave(JSON.stringify({ ...state, version: 77 })), /バージョン/);
  assert.throws(() => s.importSave(JSON.stringify({ ...state, apply: true, teams: [['missing']] })), /形式/);
});
test('CSVはBOM付きで初回・再挑戦・教科を含む', () => {
  const state = fresh(),
    q = questions[1];
  t.recordAnswer(state, q, q.answer, { target: 'seed' });
  t.recordAnswer(state, q, q.answer, { target: 'seed', immediate: true });
  const csv = t.learningCsv(state);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /初回回答.*再挑戦/);
  assert.match(csv, /国語・文章読解/);
  assert.equal(csv.split('\r\n').length, 3);
});
test('固定問題200件のID、5段階、選択肢、正解・解説、内訳', () => {
  assert.equal(new Set(questions.map((q) => q.id)).size, 200);
  assert.deepEqual(
    Object.entries(Object.groupBy(questions, (q) => q.subject)).map(([id, group]) => [id, group.length]),
    [
      ['reading', 80],
      ['word', 50],
      ['calculation', 30],
      ['language', 20],
      ['science', 20],
    ],
  );
  for (const q of questions) {
    assert.ok(q.text && q.hint && q.explanation && q.unit, q.id);
    assert.ok(q.level >= 1 && q.level <= 5, q.id);
    assert.equal(new Set(q.options.map((x) => x.normalize('NFKC'))).size, 4, q.id);
    assert.equal(q.options.filter((value) => t.isCorrect(q, value)).length, 1, q.id);
    if (q.subject === 'reading') assert.ok(q.passage && q.title && q.evidence, q.id);
  }
});
test('動的生成の5種類について式と正解を別計算で検証', () => {
  for (let seed = 0; seed < 100; seed++) {
    const q = generateQuestion(5, g.seeded(seed * 10237)),
      [, a, op, b] = q.text.match(/^([0-9.]+) (＋|−|×|÷) ([0-9.]+)/);
    const l = Number(a),
      r = Number(b),
      expected = { '＋': () => l + r, '−': () => l - r, '×': () => l * r, '÷': () => l / r }[op]();
    assert.ok(Math.abs(Number(q.answer) - expected) < 1e-9, q.text);
  }
});
test('独自30体には別の絵・固有スキル・有効なリンク条件がある', () => {
  assert.equal(new Set(monsters.map((m) => m.skill)).size, 30);
  assert.equal(new Set(monsters.map((m) => sprite(m.id))).size, 30);
  for (const m of monsters) {
    assert.ok(m.description && m.line && m.floor > 0);
    assert.ok(Object.hasOwn(items, 'evolution'));
    assert.notEqual(sprite(m.id), sprite(m.id, true));
  }
});
