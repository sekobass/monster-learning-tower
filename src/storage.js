import { config, items, subjects } from './data/config.js';
import { byId } from './data/monsters.js';
import { gearById } from './data/gear.js';
import { floors } from './data/tower.js';
import { questionsById } from './data/questions.js';
import { newGame, newTeam, teamSorts, teamNameLimit, saveKey, nextXp } from './game.js';

const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
const dateString = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const dayFormat = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const bool = (value) => typeof value === 'boolean';
const versions = {
  1(state, fail) {
    if (
      !Array.isArray(state.teams) ||
      !integer(state.teams.length, 1, 5) ||
      !integer(state.active, 0, state.teams.length - 1) ||
      state.teams.some((members) => !Array.isArray(members) || members.length !== 6) ||
      !Array.isArray(state.combo) ||
      state.combo.some((entry) => !record(entry) || !integer(entry.team, 0, state.teams.length - 1))
    )
      fail();
    return {
      ...state,
      version: 2,
      teams: state.teams.map((members, index) => newTeam(index + 1, index + 1, members)),
      active: state.active + 1,
      nextTeamId: state.teams.length + 1,
      teamSort: 'number',
      combo: state.combo.map((entry) => ({ ...entry, team: entry.team + 1 })),
    };
  },
};

export function importSave(text) {
  let state = JSON.parse(text);
  const fail = () => {
    throw new Error('セーブデータの形式が正しくありません。');
  };
  if (!record(state) || !integer(state.version, 1, config.saveVersion))
    throw new Error('このバージョンのセーブには対応していません。');
  while (state.version < config.saveVersion) {
    if (!versions[state.version]) throw new Error('このセーブを変換できません。');
    state = versions[state.version](state, fail);
  }
  const { owned, gear, teams, history, claim, milestones, combo } = state;
  if (
    !['gold', 'points', 'credits', 'wins', 'battles'].every((key) => integer(state[key])) ||
    !integer(state.nextFloor, 1, floors.length + 1) ||
    !record(owned) ||
    !Object.keys(owned).length ||
    !record(state.items) ||
    !Object.keys(items).every((key) => integer(state.items[key])) ||
    !record(gear) ||
    !Array.isArray(teams) ||
    !integer(teams.length, 0, config.teamLimit) ||
    !integer(state.nextTeamId, 1) ||
    !Object.hasOwn(teamSorts, state.teamSort) ||
    (teams.length ? !teams.some((team) => team?.id === state.active) : state.active !== null) ||
    !Array.isArray(history) ||
    !record(claim) ||
    !Array.isArray(milestones) ||
    !Array.isArray(combo) ||
    combo.length > config.battle.comboLimit ||
    ![1, 2, 4].includes(state.speed) ||
    !bool(state.motion) ||
    (Object.hasOwn(state, 'shake') && !bool(state.shake)) ||
    !bool(state.tutorial)
  )
    fail();
  const assigned = {};
  for (const [id, member] of Object.entries(owned)) {
    if (
      !Object.hasOwn(byId, id) ||
      !record(member) ||
      !integer(member.level, 1, config.maxLevel) ||
      !integer(member.xp, 0, nextXp(member.level) - 1) ||
      !bool(member.evolved) ||
      !bool(member.favorite) ||
      !integer(member.awakened, 0, 3) ||
      !integer(member.skill, 1, 4) ||
      !record(member.gear)
    )
      fail();
    for (const [slot, gid] of Object.entries(member.gear)) {
      if (!Object.hasOwn(gearById, gid) || gearById[gid].slot !== slot) fail();
      assigned[gid] = (assigned[gid] || 0) + 1;
    }
  }
  if (
    Object.entries(gear).some(([id, count]) => !Object.hasOwn(gearById, id) || !integer(count, 1)) ||
    Object.entries(assigned).some(([id, count]) => count > (gear[id] || 0))
  )
    fail();
  function members(values) {
    return (
      Array.isArray(values) &&
      values.every((id) => id === null || Object.hasOwn(owned, id)) &&
      new Set(values.filter(Boolean)).size === values.filter(Boolean).length
    );
  }
  if (
    teams.some(
      (team) =>
        !record(team) ||
        !integer(team.id, 1, state.nextTeamId - 1) ||
        !integer(team.number, 1, config.teamLimit) ||
        typeof team.name !== 'string' ||
        !team.name.trim() ||
        team.name.length > teamNameLimit ||
        !members(team.members) ||
        team.members.length !== 6 ||
        (team.lastSortie !== null && !integer(team.lastSortie, 1, 8.64e15)),
    ) ||
    new Set(teams.map((team) => team.id)).size !== teams.length ||
    new Set(teams.map((team) => team.number)).size !== teams.length ||
    combo.some(
      (entry) =>
        !record(entry) ||
        !integer(entry.team, 1, state.nextTeamId - 1) ||
        !members(entry.members) ||
        !integer(entry.members.length, 1, 6) ||
        entry.members.includes(null),
    )
  )
    fail();
  for (const row of history) {
    if (
      !record(row) ||
      typeof row.id !== 'string' ||
      !dateString(row.date) ||
      !dayFormat(row.day) ||
      !dayFormat(row.week) ||
      !Object.hasOwn(subjects, row.subject) ||
      typeof row.unit !== 'string' ||
      !integer(row.level, 1, 5) ||
      !integer(row.hints, 0, 2) ||
      !integer(row.seconds) ||
      !['correct', 'retry', 'rewarded'].every((key) => bool(row[key]))
    )
      fail();
    if (!Object.hasOwn(questionsById, row.id)) {
      const q = row.generated;
      if (
        !row.id.startsWith('dynamic-') ||
        !record(q) ||
        q.id !== row.id ||
        q.subject !== 'calculation' ||
        q.level !== row.level ||
        ['unit', 'text', 'answer', 'hint', 'explanation'].some((key) => typeof q[key] !== 'string')
      )
        fail();
    }
  }
  if (
    Object.entries(claim).some(
      ([id, count]) =>
        (!Object.hasOwn(questionsById, id) && !id.startsWith('dynamic-')) ||
        !integer(count, 1, state.credits),
    ) ||
    milestones.some((id) => !config.training.rewards.some((r) => !r.repeat && r.item === id))
  )
    fail();
  return { ...state, shake: state.shake ?? true };
}
export const exportSave = (state) => JSON.stringify(state, null, 2);
export function saveGame(state, storage = globalThis.localStorage) {
  storage.setItem(saveKey, exportSave(state));
}
export function loadGame(storage = globalThis.localStorage) {
  const text = storage.getItem(saveKey);
  return text ? importSave(text) : newGame();
}
