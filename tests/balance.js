import { battleFor, battleDelay } from '../src/battle.js';
import {
  newGame,
  seeded,
  autoTeam,
  autoGear,
  upgrade,
  rewardsForBattle,
  canEnter,
  teamPower,
  summon,
} from '../src/game.js';
import { recordAnswer } from '../src/training.js';
import { floors } from '../src/data/tower.js';
import { questions } from '../src/data/questions.js';

export function runCampaign(seed, answersPerFloor, maxAnswers) {
  const state = newGame(),
    random = seeded(seed);
  let question = 0,
    time = 0,
    bossWins = 0,
    bossAttempts = 0,
    evolutions = 0,
    awakenings = 0,
    attempts = 0;
  for (const floor of floors) {
    autoTeam(state);
    const ids = state.teams[0].members.filter(Boolean);
    for (let i = 0; i < answersPerFloor && question < maxAnswers; i++) {
      const target = ids[(floor.number + i) % ids.length],
        q = questions[question++];
      recordAnswer(state, q, q.answer, { target, seconds: 22 });
      time += 22;
    }
    if (!canEnter(state, floor.number)) break;
    for (const id of ids) {
      autoGear(state, id);
      if (upgrade(state, id, 'evolve')) evolutions++;
      if (upgrade(state, id, 'awaken')) awakenings++;
      upgrade(state, id, 'skill');
      upgrade(state, id, 'level');
    }
    for (let attempt = 1; attempt <= 3; attempt++) {
      const result = battleFor(state, floor, Math.floor(random() * 2 ** 32));
      attempts++;
      time += ((result.events.length + 1) * battleDelay(2, result)) / 1000 + 6;
      if (floor.boss) {
        bossAttempts++;
        if (result.won) bossWins++;
      }
      rewardsForBattle(state, floor, result, state.active, random);
      if (result.won) {
        if (state.items.shard >= 4 && floor.number % 2 === 0) summon(state, random);
        break;
      }
      if (attempt === 3) return summary();
      const previous = floors[Math.max(0, floor.number - 2)];
      const practice = battleFor(state, previous, Math.floor(random() * 2 ** 32));
      attempts++;
      time += ((practice.events.length + 1) * battleDelay(2, practice)) / 1000 + 6;
      rewardsForBattle(state, previous, practice, state.active, random);
      autoTeam(state);
      for (const id of state.teams[0].members.filter(Boolean)) autoGear(state, id);
    }
  }
  return summary();
  function summary() {
    const team = state.teams[0].members.filter(Boolean);
    return {
      floor: state.nextFloor - 1,
      battles: attempts,
      minutes: time / 60,
      power: teamPower(state),
      level: team.reduce((sum, id) => sum + state.owned[id].level, 0) / team.length,
      evolutions,
      awakenings,
      bossWins,
      bossAttempts,
      answers: question,
    };
  }
}

const groups = [
  ['A 修行なし', 0, 0],
  ['B 少量', 1, 8],
  ['C 継続', 3, 45],
];
const output = groups.map(([name, rate, limit]) => {
  const results = Array.from({ length: 24 }, (_, i) => runCampaign(101 + i * 19, rate, limit));
  const average = (key) => Number((results.reduce((sum, r) => sum + r[key], 0) / results.length).toFixed(1));
  return {
    name,
    floor: average('floor'),
    minFloor: Math.min(...results.map((r) => r.floor)),
    maxFloor: Math.max(...results.map((r) => r.floor)),
    battles: average('battles'),
    minutes: average('minutes'),
    power: average('power'),
    level: average('level'),
    evolutions: average('evolutions'),
    awakenings: average('awakenings'),
    answers: average('answers'),
    bossRate: `${Math.round((100 * results.reduce((sum, r) => sum + r.bossWins, 0)) / results.reduce((sum, r) => sum + r.bossAttempts, 0))}%`,
    clears: results.filter((r) => r.floor === floors.length).length,
  };
});
console.table(output);
