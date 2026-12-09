import { config, items } from './data/config.js';
import { byId, monsters, starters } from './data/monsters.js';
import { gear, gearById, slots } from './data/gear.js';
import { floors } from './data/tower.js';

export const saveKey = 'sky-tower-save';
export const nextXp = (level) => 25 + level * 13;
export const newMember = () => ({
  level: 1,
  xp: 0,
  evolved: false,
  awakened: 0,
  skill: 1,
  favorite: false,
  gear: {},
});
export function newGame() {
  return {
    version: config.saveVersion,
    gold: 80,
    points: 0,
    items: Object.fromEntries(Object.keys(items).map((id) => [id, id === 'shard' ? 3 : 0])),
    owned: Object.fromEntries(starters.map((id) => [id, newMember()])),
    gear: { twig: 1, sword: 1, vest: 1 },
    teams: [newTeam(1, 1, [starters[0], starters[1], null, null, starters[2], null])],
    active: 1,
    nextTeamId: 2,
    teamSort: 'number',
    nextFloor: 1,
    wins: 0,
    battles: 0,
    combo: [],
    history: [],
    credits: 0,
    claim: {},
    milestones: [],
    tutorial: false,
    speed: 1,
    motion: true,
    shake: true,
  };
}
export function seeded(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
export function grantXp(member, amount) {
  if (member.level >= config.maxLevel) return false;
  const start = member.level;
  member.xp += amount;
  while (member.level < config.maxLevel && member.xp >= nextXp(member.level)) {
    member.xp -= nextXp(member.level++);
  }
  if (member.level === config.maxLevel) member.xp = 0;
  return member.level > start;
}
export function stats(id, member) {
  const m = byId[id],
    level = member.level - 1;
  const total = { ...m.base };
  for (const key of Object.keys(total)) {
    const increase = { hp: 8, atk: 2.7, def: 2.4, mag: 2.6, res: 2.2, spd: 1.0, crit: 0.18 }[key];
    total[key] = Math.round(
      (total[key] + level * increase * (key === m.growth ? 1.46 : 1)) *
        (1 + (member.evolved ? 0.19 : 0) + member.awakened * 0.08),
    );
  }
  for (const gid of Object.values(member.gear))
    for (const [key, amount] of Object.entries(gearById[gid].stats)) total[key] += amount;
  return { ...total, skillRank: member.skill };
}
export const power = ({ hp, atk, def, mag, res, spd, crit, skillRank = 1, heal = 1, proc = 0 }) =>
  Math.round(
    hp * 0.65 +
      atk * 2 +
      def * 1.45 +
      mag * 1.7 +
      res * 1.2 +
      spd +
      crit * 1.6 +
      (skillRank - 1) * 12 +
      (heal - 1) * 60 +
      proc * 65,
  );
const offsets = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
export function linksFor(team) {
  return team.flatMap((id, i) => {
    if (!id) return [];
    const { direction, kind, value, stat } = byId[id].link;
    const [dr, dc] = offsets[direction],
      row = Math.floor(i / 3) + dr,
      col = (i % 3) + dc;
    if (row < 0 || row > 1 || col < 0 || col > 2) return [];
    const to = row * 3 + col,
      target = byId[team[to]];
    return target && target[kind === 'monster' ? 'id' : kind] === value
      ? [{ from: i, to, stat, direction }]
      : [];
  });
}
export function lineup(game, teamId = game.active) {
  const team = teamById(game, teamId)?.members ?? [];
  const links = linksFor(team);
  return team.flatMap((id, slot) => {
    if (!id) return [];
    const member = game.owned[id],
      s = { ...stats(id, member), heal: 1, proc: 0 };
    for (const link of links.filter((l) => l.from === slot || l.to === slot)) {
      if (link.stat === 'heal') s.heal += config.link.heal;
      else if (link.stat === 'proc') s.proc += config.link.proc;
      else if (link.stat === 'crit') s.crit += config.link.crit;
      else s[link.stat] = Math.round(s[link.stat] * config.link.statMultiplier);
    }
    return [
      { ...byId[id], slot, level: member.level, evolved: member.evolved, skillLevel: member.skill, stats: s },
    ];
  });
}
export const teamPower = (game, teamId = game.active) =>
  lineup(game, teamId).reduce((total, unit) => total + power(unit.stats), 0);

export const teamNameLimit = 24;
export const teamSorts = {
  number: 'チーム番号順',
  created: '作成順',
  power: '総合戦力順',
  level: '平均レベル順',
  sortie: '最終出撃日時順',
};
export function newTeam(id, number, members = Array(6).fill(null), name = `チーム ${number}`) {
  return { id, number, name, members: [...members], lastSortie: null };
}
export const teamById = (game, teamId = game.active) => game.teams.find((team) => team.id === teamId);
export function addTeam(game, sourceId = null) {
  if (game.teams.length >= config.teamLimit) return null;
  const source = sourceId === null ? null : teamById(game, sourceId);
  if (sourceId !== null && !source) return null;
  const numbers = new Set(game.teams.map((team) => team.number));
  let number = 1;
  while (numbers.has(number)) number++;
  const name = source ? source.name.slice(0, teamNameLimit - 3) + 'の複製' : undefined;
  const team = newTeam(game.nextTeamId++, number, source?.members, name);
  game.teams.push(team);
  game.active ??= team.id;
  return team;
}
export function renameTeam(game, teamId, name) {
  const team = teamById(game, teamId);
  const trimmed = name.trim();
  if (!team || !trimmed || trimmed.length > teamNameLimit) return false;
  team.name = trimmed;
  return true;
}
export function deleteTeam(game, teamId) {
  const index = game.teams.findIndex((team) => team.id === teamId);
  if (index === -1) return false;
  game.teams.splice(index, 1);
  if (game.active === teamId) game.active = game.teams[0]?.id ?? null;
  return true;
}
export function listTeams(game, query = '') {
  const match = query.trim().normalize('NFKC').toLocaleLowerCase('ja');
  const teams = game.teams.filter((team) =>
    team.name.normalize('NFKC').toLocaleLowerCase('ja').includes(match),
  );
  const summaries = teams.map((team) => {
    const units = lineup(game, team.id);
    return {
      team,
      power: units.reduce((total, unit) => total + power(unit.stats), 0),
      level: units.length ? units.reduce((total, unit) => total + unit.level, 0) / units.length : 0,
    };
  });
  const order = {
    created: (a, b) => a.team.id - b.team.id,
    power: (a, b) => b.power - a.power,
    level: (a, b) => b.level - a.level,
    sortie: (a, b) => (b.team.lastSortie ?? 0) - (a.team.lastSortie ?? 0),
  }[game.teamSort];
  return summaries.sort((a, b) => (order?.(a, b) ?? 0) || a.team.number - b.team.number);
}
export function setSlot(game, slot, id, teamId = game.active) {
  const team = teamById(game, teamId)?.members;
  if (!team || !Number.isInteger(slot) || slot < 0 || slot >= 6 || (id && !Object.hasOwn(game.owned, id)))
    return false;
  const prev = id ? team.indexOf(id) : -1;
  if (prev >= 0 && prev !== slot) team[prev] = team[slot];
  team[slot] = id || null;
  return true;
}
export function autoTeam(game, teamId = game.active) {
  const entry = teamById(game, teamId);
  if (!entry) return;
  const frequency = new Map();
  for (const team of game.teams) {
    if (team.id === teamId) continue;
    for (const id of team.members.filter(Boolean)) frequency.set(id, (frequency.get(id) ?? 0) + 1);
  }
  const freq = (id) => Math.min(3, frequency.get(id) ?? 0);
  const candidates = Object.keys(game.owned)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 13);
  function rank(id) {
    return power(stats(id, game.owned[id])) - freq(id) * 35;
  }
  const occupied = new Set();
  const team = Array(6).fill(null);
  const preferred = [
    ['guard'],
    ['attack', 'guard'],
    ['attack', 'speed'],
    ['heal'],
    ['magic'],
    ['support', 'magic', 'speed'],
  ];
  for (let i = 0; i < 6; i++) {
    const free = candidates.filter((id) => !occupied.has(id));
    const id = free.find((id) => preferred[i].includes(byId[id].role)) ?? free[0];
    if (id) {
      team[i] = id;
      occupied.add(id);
    }
  }
  const score = () =>
    teamPower(game, teamId) +
    linksFor(team).length * 28 +
    team.reduce(
      (sum, id, i) => sum + (id && preferred[i].includes(byId[id].role) ? 23 : 0) - (id ? freq(id) * 20 : 0),
      0,
    );
  entry.members = team;
  let value = score();
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 6; i++) {
      for (const id of candidates) {
        const previous = team[i],
          from = team.indexOf(id);
        if (from === i) continue;
        team[i] = id;
        if (from >= 0) team[from] = previous;
        const candidate = score();
        if (candidate > value) value = candidate;
        else {
          team[i] = previous;
          if (from >= 0) team[from] = id;
        }
      }
    }
  }
}
export function comboStatus(game, teamId = game.active, members = teamById(game, teamId)?.members ?? []) {
  const activeMembers = members.filter(Boolean);
  const required = Math.ceil(activeMembers.length / 2);
  const used = new Set(game.combo.flatMap((entry) => entry.members));
  const unused = activeMembers.filter((id) => !used.has(id)).length;
  const repeated = game.combo.some((entry) => entry.team === teamId);
  const stages = required && unused >= required && !repeated ? game.combo.length : 0;
  return { stages, unused, required, repeated };
}
export const comboFor = (game, teamId = game.active) => comboStatus(game, teamId).stages;
export function recordSortie(game, teamId, won, members = teamById(game, teamId)?.members ?? []) {
  if (!won) {
    game.combo = [];
    return;
  }
  const participants = members.filter(Boolean);
  if (!participants.length) return;
  const entry = { team: teamId, members: participants };
  if (comboStatus(game, teamId, participants).stages) {
    game.combo.push(entry);
    game.combo = game.combo.slice(-config.battle.comboLimit);
  } else game.combo = [entry];
}
export function recruit(game, id) {
  if (!byId[id]) return false;
  if (game.owned[id]) {
    game.items.essence++;
    return false;
  }
  game.owned[id] = newMember();
  return true;
}
export function summon(game, random = Math.random) {
  if (game.items.shard < config.costs.summon) return null;
  const pool = monsters.filter((m) => m.floor <= game.nextFloor + 1 && m.rarity < 5);
  const weights = pool.map((m) => (6 - m.rarity) * (game.owned[m.id] ? 1 : 3));
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  const index = weights.findIndex((weight) => (roll -= weight) < 0);
  game.items.shard -= config.costs.summon;
  const { id } = pool[Math.max(0, index)];
  return { id, joined: recruit(game, id) };
}
export const exchangeCost = (id) => byId[id].rarity * 8 + 4;
export function exchange(game, id, useTicket = false) {
  if (!byId[id] || game.owned[id] || (!useTicket && byId[id].floor > game.nextFloor + 1)) return false;
  if (useTicket) {
    if (!game.items.monsterTicket) return false;
    game.items.monsterTicket--;
  } else {
    const cost = exchangeCost(id);
    if (game.points < cost) return false;
    game.points -= cost;
  }
  return recruit(game, id);
}
export const addGear = (game, id) => {
  game.gear[id] = (game.gear[id] || 0) + 1;
};
export function equippedCount(game, id, except) {
  return Object.entries(game.owned).filter(
    ([owner, member]) => owner !== except && Object.values(member.gear).includes(id),
  ).length;
}
export function equip(game, id, slot, gid) {
  if (!game.owned[id] || !(slot in slots)) return false;
  if (!gid) {
    delete game.owned[id].gear[slot];
    return true;
  }
  if (gearById[gid]?.slot !== slot || equippedCount(game, gid, id) >= (game.gear[gid] || 0)) return false;
  game.owned[id].gear[slot] = gid;
  return true;
}
function equipScore(id, item) {
  const { hp = 0, atk = 0, def = 0, mag = 0, res = 0, spd = 0, crit = 0 } = item.stats;
  const role = byId[id].role;
  return (
    hp * 0.6 +
    def * 1.4 +
    res * 1.3 +
    atk * (role === 'attack' || role === 'speed' ? 3 : 0.9) +
    mag * (role === 'magic' || role === 'heal' || role === 'support' ? 3 : 0.9) +
    spd * 1.3 +
    crit * 1.5
  );
}
export function autoGear(game, id) {
  for (const slot of Object.keys(slots)) {
    const best = gear
      .filter((item) => item.slot === slot && (game.gear[item.id] || 0) > equippedCount(game, item.id, id))
      .sort((a, b) => equipScore(id, b) - equipScore(id, a))[0];
    if (best) equip(game, id, slot, best.id);
  }
}
export function salvage(game, ids) {
  let count = 0;
  for (const id of new Set(ids)) {
    if (!gearById[id]) continue;
    const unused = Math.max(0, (game.gear[id] || 0) - equippedCount(game, id));
    count += unused;
    game.gold += unused * (5 + gearById[id].rarity * 5);
    if (unused) {
      game.gear[id] -= unused;
      if (!game.gear[id]) delete game.gear[id];
    }
  }
  return count;
}
export function upgradeList(game, id) {
  const m = game.owned[id],
    { costs } = config;
  return {
    level: {
      name: '星砂で育成',
      available:
        m.level < config.maxLevel && game.gold >= costs.level.gold && game.items.ore >= costs.level.ore,
      detail: `${costs.level.gold} G・星砂 ${costs.level.ore}個`,
    },
    evolve: {
      name: '進化',
      available:
        !m.evolved &&
        m.level >= costs.evolve.level &&
        game.points >= costs.evolve.points &&
        game.items.evolution > 0,
      detail: m.evolved ? '進化済み' : `Lv.${costs.evolve.level}・${costs.evolve.points} TP・進化の結晶 1個`,
    },
    awaken: {
      name: '覚醒',
      available:
        m.evolved &&
        m.level >= costs.awaken.level &&
        m.awakened < 3 &&
        game.items.awakening > 0 &&
        game.items.essence > 0,
      detail:
        m.awakened >= 3 ? '覚醒上限' : `進化済み・Lv.${costs.awaken.level}・覚醒の結晶 1個・マモノの魂 1個`,
    },
    skill: {
      name: 'スキル強化',
      available: m.skill < 4 && game.points >= costs.skill.points && game.items.essence > 0,
      detail: m.skill >= 4 ? 'スキル上限' : `${costs.skill.points} TP・マモノの魂 1個`,
    },
  };
}
export function previewUpgrade(member, type) {
  const next = { ...member };
  if (type === 'level') grantXp(next, config.costs.level.xp);
  if (type === 'evolve') next.evolved = true;
  if (type === 'awaken') next.awakened = Math.min(3, next.awakened + 1);
  if (type === 'skill') next.skill = Math.min(4, next.skill + 1);
  return next;
}
export function upgrade(game, id, type) {
  if (!game.owned[id] || !upgradeList(game, id)[type]?.available) return false;
  const { costs } = config;
  if (type === 'level') {
    game.gold -= costs.level.gold;
    game.items.ore -= costs.level.ore;
  }
  if (type === 'evolve') {
    game.points -= costs.evolve.points;
    game.items.evolution--;
  }
  if (type === 'awaken') {
    game.items.awakening--;
    game.items.essence--;
  }
  if (type === 'skill') {
    game.points -= costs.skill.points;
    game.items.essence--;
  }
  game.owned[id] = previewUpgrade(game.owned[id], type);
  return true;
}
export function rewardsForBattle(
  game,
  floor,
  result,
  teamId,
  random = Math.random,
  participants = teamById(game, teamId)?.members ?? [],
) {
  game.battles++;
  const xp = result.won ? 10 + Math.floor(floor.number * 0.6) : 3;
  const gold = result.won
    ? Math.round((12 + floor.number * 3) * (1 + result.combo * config.battle.comboLoot))
    : 0;
  game.gold += gold;
  const levels = participants.filter((id) => id && grantXp(game.owned[id], xp));
  const reward = { xp, gold, levels, gear: null, materials: {}, joins: [], duplicates: 0 };
  recordSortie(game, teamId, result.won, participants);
  if (!result.won) return reward;
  game.wins++;
  const first = game.nextFloor === floor.number;
  if (first) game.nextFloor++;
  function material(id, amount) {
    game.items[id] += amount;
    reward.materials[id] = amount;
  }
  material('shard', first ? 2 + Number(floor.boss) : 1);
  if (first || random() < 0.22) material('ore', first && floor.boss ? 2 : 1);
  if (first || random() < 0.34) {
    const choices = gear.filter(
      (item) => item.rarity <= 1 + Number(floor.number >= 5) + Number(floor.number >= 15),
    );
    reward.gear = choices[Math.floor(random() * choices.length)].id;
    addGear(game, reward.gear);
  }
  function join(id) {
    if (recruit(game, id)) reward.joins.push(id);
    else reward.duplicates++;
  }
  if (first && floor.recruit) join(floor.recruit);
  if (random() < 0.34) join(floor.enemies[Math.floor(random() * floor.enemies.length)]);
  if (reward.duplicates) reward.materials.essence = reward.duplicates;
  return reward;
}
export const canEnter = (game, number) =>
  Number.isInteger(number) &&
  number >= 1 &&
  number <= game.nextFloor &&
  !!floors[number - 1] &&
  game.credits >= floors[number - 1].requirement;
