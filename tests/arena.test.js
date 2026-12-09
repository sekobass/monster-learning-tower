import assert from 'node:assert/strict';
import test from 'node:test';
import { battleCues, eventEffect, eventFeedback } from '../src/arena.js';
import { battleFor, enemiesFor } from '../src/battle.js';
import { floors } from '../src/data/tower.js';
import { addTeam, lineup, linksFor, newGame, recordSortie, recruit, setSlot } from '../src/game.js';
import { exportSave, importSave } from '../src/storage.js';

test('浮かせる数値はHPの実際の増減・会心・弱点・耐性・防御に一致する', () => {
  const state = newGame();
  for (const id of ['lamp', 'ghost', 'tiger']) recruit(state, id);
  state.teams[0].members = ['seed', 'flame', 'tiger', 'axolotl', 'lamp', 'ghost'];
  const seen = new Set();
  for (const floor of floors) {
    for (let seed = 1; seed <= 5; seed++) {
      const { initial, events } = battleFor(state, floor, seed);
      const hp = new Map(initial.map((unit) => [unit.key, unit.hp]));
      for (const event of events) {
        const next = event.state.find((unit) => unit.key === event.target).hp;
        const delta = next - hp.get(event.target);
        assert.equal(Math.abs(delta), event.amount);
        const feedback = eventFeedback(event);
        if (delta) assert.equal(feedback.value, (delta > 0 ? '+' : '−') + event.amount);
        if (event.critical) assert.ok(feedback.tags.includes('クリティカル'));
        if (event.matchup > 1) assert.ok(feedback.tags.includes('弱点'));
        if (event.matchup < 1) assert.ok(feedback.tags.includes('耐性'));
        if (event.guarded) assert.ok(feedback.tags.includes('GUARD'));
        if (event.kind === 'heal') assert.equal(eventEffect(event), 'heal');
        if (event.technique === 'guard') assert.equal(eventEffect(event), 'guard');
        if (event.thunder) assert.equal(eventEffect(event), 'thunder');
        seen.add(eventEffect(event));
        for (const unit of event.state) hp.set(unit.key, unit.hp);
      }
    }
  }
  for (const key of ['wood', 'fire', 'water', 'light', 'dark', 'neutral', 'heal', 'guard', 'thunder'])
    assert.ok(seen.has(key), key);
  assert.equal(eventFeedback({ kind: 'miss' }).value, 'MISS');
});

test('イントロは実際のリンク・コンボだけを描き、ボス敗北イベントは撃破時だけ', () => {
  const state = newGame();
  const floor = floors[4];
  const playerTeam = state.active;
  const other = addTeam(state);
  recruit(state, 'cat');
  setSlot(state, 0, 'cat', other.id);
  const renderCues = () =>
    battleCues({
      floor,
      result: battleFor(state, floor, 1, playerTeam),
      allies: lineup(state, playerTeam),
      enemies: enemiesFor(floor),
      links: linksFor(state.teams[0].members),
    });
  const intro = renderCues();
  assert.equal(intro[0].type, 'boss');
  assert.equal(intro[1].type, 'links');
  assert.match(intro[1].notes[0], /防御力 \+14%/);
  assert.ok(!intro.some((cue) => cue.type === 'combo'));
  recordSortie(state, other.id, true);
  assert.ok(renderCues().some((cue) => cue.type === 'combo'));
  state.teams[0].members = ['cat', null, null, null, null, null];
  const overlapped = renderCues();
  assert.ok(
    !overlapped.some((cue) => cue.type === 'links' || cue.type === 'combo' || cue.type === 'boss-defeat'),
  );
  const strong = newGame();
  strong.owned.flame.level = 35;
  const result = battleFor(strong, floor, 50);
  const finish = battleCues({ floor, result, allies: lineup(strong), enemies: enemiesFor(floor), links: [] });
  assert.equal(finish.at(-1).type, 'boss-defeat');
});

test('旧v2セーブの振動設定を補完し、振動オフと簡易演出を保存する', () => {
  const state = newGame();
  delete state.shake;
  assert.equal(importSave(exportSave(state)).shake, true);
  state.shake = false;
  state.motion = false;
  assert.deepEqual(importSave(exportSave(state)), state);
  state.shake = 'off';
  assert.throws(() => importSave(exportSave(state)), /形式/);
});
