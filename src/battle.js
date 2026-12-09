import { config } from './data/config.js';
import { byId } from './data/monsters.js';
import { stats, newMember, seeded, lineup, comboFor } from './game.js';

const advantages = { fire: 'wood', wood: 'water', water: 'fire', light: 'dark', dark: 'light' };
export const affinity = (attack, defense) =>
  advantages[attack] === defense ? 1.27 : advantages[defense] === attack ? 0.79 : 1;
export const damage = (attack, defense, multiplier = 1) =>
  Math.max(1, Math.round(attack * (100 / (100 + defense * 2.25)) * multiplier));
export const effects = { guard: '守り', haste: '加速', weaken: '弱体', sleep: '眠り', burn: 'やけど' };
export const skillHelp = {
  strike: '前衛に強い一撃',
  magic: '魔法で相手の前衛を攻撃',
  pierce: '後衛を狙う一撃',
  heal: '最も傷ついた仲間を回復',
  guard: '味方全体に守りを付与',
  haste: '味方全体を加速',
  weaken: '相手の攻撃と防御を低下',
  sleep: '相手の次の行動を止める',
  burn: 'ターンごとに追加ダメージ',
};
const alive = (units) => units.filter((u) => u.hp > 0);
const snapshot = (units) =>
  units.map((u) => ({ key: u.key, hp: u.hp, max: u.stats.hp, effects: Object.keys(u.effects) }));

export function enemiesFor(floor) {
  return floor.enemies.map((id, i) => {
    const slot = floor.slots[i],
      boss = floor.boss && i === 0;
    const member = { ...newMember(), level: floor.level + (boss ? 1 : 0), evolved: boss };
    const s = stats(id, member);
    for (const key of ['hp', 'atk', 'mag', 'def', 'res'])
      s[key] = Math.round(s[key] * floor.scale * (boss ? 1.13 : 1));
    return {
      ...byId[id],
      slot,
      level: member.level,
      boss,
      evolved: boss,
      skillLevel: 1,
      stats: { ...s, heal: 1, proc: 0 },
    };
  });
}
export function simulateBattle(allies, enemies, { seed = 1, combo = 0, boss = false } = {}) {
  const random = seeded(seed),
    { battle } = config;
  const toUnit = (u, side) => {
    const stats = { ...u.stats };
    if (side === 0 && combo) {
      const boost = combo * (battle.comboAttack + (boss ? battle.bossSupport : 0));
      for (const key of ['atk', 'mag']) stats[key] = Math.round(stats[key] * (1 + boost));
      for (const key of ['def', 'res'])
        stats[key] = Math.round(stats[key] * (1 + combo * battle.comboDefense));
    }
    return {
      ...u,
      side,
      stats,
      key: `${side}-${u.slot}`,
      hp: stats.hp,
      effects: {},
      damage: 0,
      healing: 0,
      actions: 0,
    };
  };
  const teams = [allies.map((u) => toUnit(u, 0)), enemies.map((u) => toUnit(u, 1))],
    units = teams.flat();
  const initial = snapshot(units),
    events = [];
  function act(actor, target, amount, kind, label, visual = {}) {
    events.push({
      actor: actor.key,
      target: target.key,
      amount,
      kind,
      label,
      critical: false,
      element: actor.element,
      ...visual,
      state: snapshot(units),
    });
  }
  function hit(actor, target, amount, kind, label, visual) {
    const dealt = Math.min(target.hp, amount);
    target.hp -= dealt;
    actor.damage += dealt;
    act(actor, target, dealt, kind, label, visual);
  }
  function applyStatus(target, status, turns, source) {
    target.effects[status] = { turns, source };
  }
  for (let round = 0; round < battle.rounds && teams.every((team) => alive(team).length); round++) {
    const order = alive(units).sort(
      (a, b) =>
        b.stats.spd * (b.effects.haste ? 1.35 : 1) - a.stats.spd * (a.effects.haste ? 1.35 : 1) ||
        a.slot - b.slot,
    );
    for (const actor of order) {
      if (!actor.hp || !teams.every((team) => alive(team).length)) continue;
      const slept = !!actor.effects.sleep;
      if (actor.effects.burn) {
        const source = actor.effects.burn.source;
        hit(source, actor, Math.max(1, Math.round(actor.stats.hp * 0.075)), 'status', 'やけど', {
          element: 'fire',
          technique: 'burn',
        });
      }
      if (!actor.hp) continue;
      actor.actions++;
      const foes = alive(teams[1 - actor.side]),
        friends = alive(teams[actor.side]);
      if (slept) {
        act(actor, actor, 0, 'status', '眠りでおやすみ');
      } else {
        const ultimate = actor.actions % 4 === 0;
        const special = ultimate || actor.actions === 2 || random() < 0.25 + actor.stats.proc;
        const technique = special ? actor.effect : actor.role === 'magic' ? 'magic' : 'strike';
        const label = ultimate
          ? `必殺技・${actor.evolved ? actor.evolutionSkill : actor.skill}`
          : special
            ? actor.evolved
              ? actor.evolutionSkill
              : actor.skill
            : technique === 'magic'
              ? '魔法攻撃'
              : '通常攻撃';
        const front = foes.filter((u) => u.slot < 3),
          rear = foes.filter((u) => u.slot >= 3);
        const group = technique === 'pierce' && rear.length ? rear : front.length ? front : foes;
        const target = group[Math.floor(random() * group.length)];
        const wounded = [...friends].sort((a, b) => a.hp / a.stats.hp - b.hp / b.stats.hp)[0];
        const strength =
          (ultimate ? 1.67 : special ? 1.23 : 1) *
          (special ? 1 + (actor.skillLevel - 1) * 0.11 + (actor.evolved ? 0.09 : 0) : 1);
        if (technique === 'heal' && wounded.hp < wounded.stats.hp) {
          const healed = Math.min(
            wounded.stats.hp - wounded.hp,
            Math.round(actor.stats.mag * 1.1 * actor.stats.heal * strength),
          );
          wounded.hp += healed;
          actor.healing += healed;
          act(actor, wounded, healed, 'heal', label, { technique, ultimate });
        } else if (technique === 'guard' || technique === 'haste') {
          for (const friend of friends) applyStatus(friend, technique, ultimate ? 3 : 2, actor);
          act(actor, actor, 0, 'buff', label, {
            technique,
            ultimate,
            recipients: friends.map((friend) => friend.key),
          });
        } else {
          const magical = ['magic', 'burn', 'sleep', 'weaken', 'heal'].includes(technique);
          const attack = actor.stats[magical ? 'mag' : 'atk'] * (actor.effects.weaken ? 0.76 : 1);
          const guarded = Boolean(target.effects.guard);
          const matchup = affinity(actor.element, target.element);
          const defense =
            target.stats[magical ? 'res' : 'def'] * (guarded ? 1.36 : 1) * (target.effects.weaken ? 0.82 : 1);
          const critical = random() < actor.stats.crit / 100;
          if (special && effects[technique] && (ultimate || random() < 0.7))
            applyStatus(target, technique, technique === 'sleep' ? 1 : 2, actor);
          const positioning = actor.slot >= 3 && !magical && technique !== 'pierce' ? 0.88 : 1;
          hit(
            actor,
            target,
            damage(
              attack,
              defense,
              strength * matchup * (critical ? 1.55 : 1) * positioning * (0.94 + random() * 0.12),
            ),
            ultimate ? 'ultimate' : 'hit',
            label,
            {
              critical,
              ultimate,
              technique,
              matchup,
              guarded,
              ranged: magical || technique === 'pierce' || actor.slot >= 3,
              thunder: special && actor.id === 'tiger',
            },
          );
        }
      }
      for (const [status, effect] of Object.entries(actor.effects))
        if (--effect.turns <= 0) delete actor.effects[status];
    }
  }
  const won = alive(teams[0]).length > 0 && alive(teams[1]).length === 0;
  return {
    won,
    combo,
    boss,
    initial,
    events,
    final: snapshot(units),
    timedOut: teams.every((team) => alive(team).length),
    summary: teams[0].map(({ id, damage, healing }) => ({ id, damage, healing })),
  };
}
export const battleFor = (game, floor, seed, teamId = game.active) =>
  simulateBattle(lineup(game, teamId), enemiesFor(floor), {
    seed,
    combo: comboFor(game, teamId),
    boss: floor.boss,
  });
export function battleDelay(speed, result) {
  const steps = result.events.length + 1;
  const minimum = result.boss ? 20000 : 15000,
    maximum = result.boss ? 38000 : 28000;
  const total = Math.max(minimum, Math.min(maximum, steps * config.battle.step));
  return total / steps / speed;
}
