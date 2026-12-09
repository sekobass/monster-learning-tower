import { sprite } from './art.js';
import { config, statLabels } from './data/config.js';
import { effects, battleDelay } from './battle.js';

const unitName = (unit) => (unit.evolved ? unit.evolutionName : unit.name);
const hpText = (unit) => `${unit.hp} / ${unit.max}`;
const linkLabels = { ...statLabels, heal: '回復力', proc: 'スキル発動率' };
function linkEffect(stat) {
  if (stat === 'crit') return `+${config.link.crit}ポイント`;
  if (stat === 'proc') return `+${Math.round(config.link.proc * 100)}ポイント`;
  const rate = stat === 'heal' ? config.link.heal : config.link.statMultiplier - 1;
  return `+${Math.round(rate * 100)}%`;
}
const field = (number) => (number <= 4 ? 'meadow' : number <= 8 ? 'forest' : number <= 10 ? 'cave' : 'tower');

export function arenaMarkup(battle, teamName) {
  const { result, allies, enemies, floor } = battle;
  const initial = new Map(result.initial.map((unit) => [unit.key, unit]));
  function army(units, side) {
    const title = side === 0 ? teamName : '魔塔の敵';
    return `<div class="army ${side === 0 ? 'ally' : 'enemy'}">
      <h2>${title}</h2>
      <div class="arena-lanes">
        ${[0, 1]
          .map(
            (row) => `<div class="arena-lane ${row ? 'rear' : 'front'}">
          <span class="arena-lane-name">${row ? '後衛' : '前衛'}</span>
          ${[0, 1, 2]
            .map((i) => {
              const slot = row * 3 + i;
              const unit = units.find((entry) => entry.slot === slot);
              if (!unit) return '<div class="arena-gap" aria-hidden="true"></div>';
              const key = side + '-' + slot;
              const name = unitName(unit);
              const start = initial.get(key);
              return `<article class="combatant${unit.boss ? ' is-boss' : ''}" data-unit="${key}" aria-label="${name}">
              <div class="combat-art"><span class="ground-shadow"></span><span class="combat-body"><span class="combat-idle">${sprite(unit.id, unit.evolved)}</span></span></div>
              <div class="combat-info">
                <strong>${name}</strong>
                <div class="unit-meter"><span class="combat-level">Lv.${unit.level}</span><span class="hp" role="meter" aria-label="${name}のHP" aria-valuemin="0" aria-valuemax="${start.max}" aria-valuenow="${start.hp}"><i></i></span></div>
                <div class="unit-readout"><span class="hp-label">${hpText(start)}</span><span class="statuses"></span></div>
              </div>
            </article>`;
            })
            .join('')}
        </div>`,
          )
          .join('')}
      </div>
    </div>`;
  }
  const boss = enemies.find((unit) => unit.boss);
  return `<section class="arena battle-field biome-${field(floor.number)} ${boss ? 'boss-field' : ''}" aria-label="戦場">
    <div class="field-light"></div>
    ${
      boss
        ? `<div class="boss-hud"><div><span>魔塔のボス</span><b>${unitName(boss)}</b><span class="boss-hp-label">${hpText(initial.get('1-' + boss.slot))}</span></div>
      <div class="boss-meter" role="meter" aria-label="ボスのHP" aria-valuemin="0" aria-valuemax="${initial.get('1-' + boss.slot).max}" aria-valuenow="${initial.get('1-' + boss.slot).hp}"><i></i></div>
    </div>`
        : ''
    }
    <div class="arena-stage">${army(allies, 0)}<span class="arena-divider" aria-hidden="true">✧</span>${army(enemies, 1)}</div>
    <div class="field-effects" aria-hidden="true"></div>
    <div class="field-announcement" hidden><small></small><strong></strong><span class="field-announcement-detail"></span></div>
    <div class="action-rail"><div id="battle-action">戦闘開始</div><span class="action-match"></span></div>
  </section>
  <details class="battle-log"><summary>戦闘ログ</summary><ol aria-label="直近の戦闘ログ"></ol></details>`;
}

const effectColors = {
  fire: '#ff9854',
  water: '#78dcff',
  wood: '#bbef83',
  light: '#ffecab',
  dark: '#c3a1fb',
  neutral: '#c6e6ff',
  thunder: '#ffe37f',
  heal: '#a7ffbf',
  guard: '#a0e1ff',
  haste: '#ffe3a1',
};
const effectArt = {
  fire: '<path d="M33 5q3 15-9 24 3-9-4-12 0 12-6 18-11 17 5 26 16 7 27-9 10-15-2-27 1 11-6 13 4-18-5-33Z" fill="currentColor"/><path d="M32 35q3 9-4 14-7 7 3 11 9 0 10-7 1-7-9-18Z" fill="#fff5be"/>',
  water:
    '<path d="M57 35Q27 5 7 35q9-8 21-3-9 0-13 13 18-11 31-3 9 4 11-7Z" fill="currentColor"/><path d="M9 39q17-17 32-3 9 8 17-3M31 12l-3 11m22 27 6 5" fill="none" stroke="#effdff" stroke-width="3" stroke-linecap="round"/>',
  wood: '<path d="M8 46q0-22 25-22-3 23-25 22Zm21-23Q35 6 56 9q-1 19-27 14Zm1 33q11-20 31-13-4 19-31 13Z" fill="currentColor"/><path d="m4 51 45-36M26 58l27-11" fill="none" stroke="#efffdc" stroke-width="2"/>',
  light:
    '<path d="m32 4 5 21 23 7-23 6-5 22-6-22L4 32l22-6Z" fill="currentColor"/><path d="m13 13 19 13 19-13-13 19 13 19-19-13-19 13 13-19Z" fill="#fffdf0"/>',
  dark: '<path d="M58 24C41 6 12 9 5 31s19 34 36 26c-12-2-25-13-16-24 9-10 25 2 27 7 10-3 10-11 6-16Z" fill="currentColor"/><circle cx="41" cy="29" r="7" fill="#251937"/>',
  neutral:
    '<path d="M3 49Q41 35 57 5 52 43 17 58Zm16 4Q49 41 60 22 55 52 25 60Z" fill="currentColor"/><path d="M7 48Q43 36 57 5" fill="none" stroke="#fff" stroke-width="3"/>',
  thunder:
    '<path d="M35 3 11 35h18L19 62 54 24H36L47 3Z" fill="currentColor"/><path d="M10 11 6 23l7-4M53 39l6-7-3 16" fill="none" stroke="#fff6c1" stroke-width="2"/>',
  heal: '<path d="M26 12h12v14h14v12H38v14H26V38H12V26h14Z" fill="currentColor"/><circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" stroke-width="2"/>',
  guard:
    '<path d="M32 4 55 13v18Q53 49 32 60 11 49 9 31V13Z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="3"/><path d="m20 31 8 8 17-16" fill="none" stroke="#fff" stroke-width="4"/>',
  haste:
    '<path d="M10 39Q11 20 33 14l-6 11q18-5 28-11-7 24-33 25l8 8-20-1Z" fill="currentColor"/><path d="M9 51h24m-17 7h12" stroke="#fff8dd" stroke-width="3"/>',
};
const svg = (key) => `<svg viewBox="0 0 64 64" aria-hidden="true">${effectArt[key]}</svg>`;

export function eventFeedback(event) {
  const { amount, kind, guarded, critical, matchup } = event;
  if (kind === 'miss') return { value: 'MISS', tags: [], tone: 'resist' };
  if (kind === 'heal') return { value: '+' + amount, tags: [], tone: 'heal' };
  const tags = [];
  if (critical) tags.push('クリティカル');
  if (matchup > 1) tags.push('弱点');
  if (matchup < 1) tags.push('耐性');
  if (guarded) tags.push('GUARD');
  if (kind === 'buff' && event.technique === 'guard') return { value: 'GUARD', tags, tone: 'guard' };
  return {
    value: amount ? '−' + amount : '',
    tags,
    tone: critical
      ? 'critical'
      : matchup > 1
        ? 'weak'
        : matchup < 1
          ? 'resist'
          : guarded
            ? 'guard'
            : 'normal',
  };
}

export function eventEffect(event) {
  if (event.kind === 'heal') return 'heal';
  if (event.kind === 'buff') return event.technique === 'guard' ? 'guard' : 'haste';
  return event.thunder ? 'thunder' : (event.element ?? 'neutral');
}

export function battleCues(battle) {
  const { allies, enemies, result, links } = battle;
  const cues = [];
  const boss = enemies.find((unit) => unit.boss);
  if (boss)
    cues.push({
      type: 'boss',
      duration: 1350,
      title: unitName(boss) + ' 出現！',
      eyebrow: 'ボス戦',
      key: '1-' + boss.slot,
    });
  if (links.length) {
    cues.push({
      type: 'links',
      duration: 1400,
      title: 'チームリンク',
      eyebrow: '編成ボーナス',
      links,
      notes: links.map(({ from, to, stat }) => {
        const name = (slot) => unitName(allies.find((unit) => unit.slot === slot));
        return `${name(from)} ↔ ${name(to)} · ${linkLabels[stat]} ${linkEffect(stat)}`;
      }),
    });
  }
  if (result.combo) {
    cues.push({
      type: 'combo',
      duration: 1000,
      title: `出撃コンボ ×${result.combo}`,
      eyebrow: '前のチームからの支援',
      detail: `攻撃・魔法 +${Math.round(result.combo * (config.battle.comboAttack + (result.boss ? config.battle.bossSupport : 0)) * 100)}% · 防御 +${Math.round(result.combo * config.battle.comboDefense * 100)}% · G +${Math.round(result.combo * config.battle.comboLoot * 100)}%`,
    });
  }
  const duration = battleDelay(1, result);
  cues.push(...result.events.map((event) => ({ type: 'event', event, duration })));
  if (boss && result.final.some((unit) => unit.key === '1-' + boss.slot && unit.hp === 0))
    cues.push({
      type: 'boss-defeat',
      title: 'ボス撃破！',
      eyebrow: battle.floor.number + '階',
      duration: 900,
    });
  return cues;
}

export function playArena(root, battle, { speed, motion, shake, onFinish }) {
  const arena = root.querySelector('.battle-field');
  const fx = arena.querySelector('.field-effects');
  const rail = arena.querySelector('#battle-action');
  const match = arena.querySelector('.action-match');
  const announcement = arena.querySelector('.field-announcement');
  const log = root.querySelector('.battle-log ol');
  const boss = arena.querySelector('.is-boss');
  const bossMeter = arena.querySelector('.boss-meter');
  const bossLabel = arena.querySelector('.boss-hp-label');
  const reduce = !motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  arena.style.setProperty('--play-rate', speed);
  arena.classList.toggle('simple-effects', reduce);
  const units = [...battle.allies, ...battle.enemies].map((unit, i) => {
    const key = (i < battle.allies.length ? '0-' : '1-') + unit.slot;
    const node = arena.querySelector(`[data-unit="${key}"]`);
    return [
      key,
      {
        key,
        name: unitName(unit),
        node,
        body: node.querySelector('.combat-body'),
        hp: node.querySelector('.hp'),
        hpLabel: node.querySelector('.hp-label'),
        statuses: node.querySelector('.statuses'),
      },
    ];
  });
  const byKey = new Map(units);
  const hpState = new Map(battle.result.initial.map((unit) => [unit.key, unit.hp]));
  const cues = battleCues(battle);
  const animations = new Set();
  let frame = 0,
    lastTime = null,
    paused = false,
    stopped = false,
    index = 0,
    elapsed = 0,
    impacted = false;

  function animate(node, keyframes, duration, options = {}) {
    if (reduce || duration < 1) return;
    const animation = node.animate(keyframes, { duration, fill: 'both', easing: 'ease-out', ...options });
    animation.playbackRate = speed;
    animations.add(animation);
  }
  function cleanup() {
    for (const animation of animations) animation.cancel();
    animations.clear();
    fx.replaceChildren();
    announcement.hidden = true;
    for (const [, unit] of units) unit.node.classList.remove('acting', 'targeted');
  }
  function appendLog(text) {
    const entry = document.createElement('li');
    entry.textContent = text;
    log.prepend(entry);
    if (log.childElementCount > 16) log.lastElementChild.remove();
  }
  function banner(eyebrow, title, tone, detail = '') {
    announcement.querySelector('small').textContent = eyebrow;
    announcement.querySelector('strong').textContent = title;
    announcement.querySelector('.field-announcement-detail').textContent = detail;
    announcement.dataset.tone = tone;
    announcement.hidden = false;
  }
  function point(unit) {
    const bounds = unit.body.getBoundingClientRect(),
      field = arena.getBoundingClientRect();
    return {
      x: bounds.left + bounds.width * 0.5 - field.left,
      y: bounds.top + bounds.height * 0.5 - field.top,
    };
  }
  function effect(className, position, color, content = '') {
    const node = document.createElement('span');
    node.className = className;
    node.style.setProperty('--effect', color);
    node.style.left = position.x + 'px';
    node.style.top = position.y + 'px';
    node.innerHTML = content;
    fx.append(node);
    return node;
  }
  function beam(from, to, color, duration) {
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const line = effect('effect-beam', from, color);
    line.style.width = Math.hypot(dx, dy) + 'px';
    line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    animate(
      line,
      [{ opacity: 0.05 }, { opacity: 1, offset: 0.25 }, { opacity: 0.85, offset: 0.8 }, { opacity: 0 }],
      duration,
    );
  }
  function startCue(cue) {
    if (cue.type === 'event') {
      const { event, duration } = cue;
      const actor = byKey.get(event.actor),
        target = byKey.get(event.target);
      actor.node.classList.add('acting');
      target.node.classList.add('targeted');
      rail.textContent = actor.name + ' · ' + event.label;
      match.textContent = '';
      if (event.ultimate)
        banner('必殺技', event.label.replace(/^必殺技・/, ''), actor.node === boss ? 'boss' : 'ultimate');
      if (reduce || actor === target || event.kind === 'status') return;
      const from = point(actor),
        to = point(target);
      const dx = to.x - from.x,
        dy = to.y - from.y;
      const direction = Math.sign(dx) || 1;
      const contact = Math.max(12, Math.min(40, target.body.offsetWidth * 0.32));
      const stride = event.ranged || event.kind === 'heal' ? 12 * direction : dx - direction * contact;
      const height = event.ranged || event.kind === 'heal' ? -5 : dy - 9;
      animate(
        actor.body,
        [
          { transform: 'translate(0,0)' },
          { transform: `translate(${-7 * direction}px,4px) scale(.92)`, offset: 0.15 },
          { transform: `translate(${stride}px,${height}px) scale(1.1)`, offset: 0.42 },
          { transform: 'translate(0,0)' },
        ],
        duration * 0.91,
      );
      if (event.ranged || event.kind === 'heal') {
        const key = eventEffect(event);
        const bolt = effect('effect-projectile', from, effectColors[key], svg(key));
        const angle = Math.atan2(dy, dx);
        animate(
          bolt,
          [
            { opacity: 0, transform: `translate(-50%,-50%) rotate(${angle}rad) scale(.38)` },
            { opacity: 1, offset: 0.19 },
            {
              opacity: 1,
              transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(${angle}rad) scale(1.15)`,
            },
          ],
          duration * 0.34,
          { delay: duration * 0.08 },
        );
      }
      return;
    }
    const linkDetail = cue.links
      ? [...new Set(cue.links.map(({ stat }) => linkLabels[stat] + ' ' + linkEffect(stat)))].join(' · ')
      : '';
    banner(cue.eyebrow, cue.title, cue.type, linkDetail || cue.detail);
    rail.textContent = cue.notes ? cue.notes.join(' ／ ') : cue.title;
    match.textContent = '';
    for (const note of cue.notes ?? [cue.title]) appendLog(note);
    if (cue.type === 'links') {
      for (const { from, to } of cue.links) {
        const a = byKey.get('0-' + from),
          b = byKey.get('0-' + to);
        if (reduce) continue;
        beam(point(a), point(b), '#aaffdc', cue.duration);
        for (const unit of [a, b]) unit.node.classList.add('acting');
      }
    } else if (cue.type === 'combo') {
      for (const [, unit] of units.filter(([key]) => key.startsWith('0-'))) {
        const ring = effect('effect-ring', point(unit), '#ffdf85');
        animate(
          ring,
          [
            { opacity: 0.7, scale: 0.55 },
            { opacity: 0, scale: 1.65 },
          ],
          cue.duration,
        );
      }
    } else if (cue.type === 'boss') {
      const unit = byKey.get(cue.key);
      animate(
        unit.body,
        [
          { opacity: 0.12, transform: 'translateY(-20%) scale(.82)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' },
        ],
        cue.duration * 0.78,
      );
      if (shake)
        animate(
          arena,
          [{ translate: '0 0' }, { translate: '-3px 0' }, { translate: '3px 0' }, { translate: '0 0' }],
          250,
        );
    }
  }

  function impact({ event, duration }) {
    const actor = byKey.get(event.actor),
      target = byKey.get(event.target);
    const feedback = eventFeedback(event);
    match.textContent = feedback.tags.join(' · ');
    const key = eventEffect(event);
    const color = effectColors[key];
    const time = duration * 0.56;
    const impactedUnits = event.recipients ? event.recipients.map((key) => byKey.get(key)) : [target];
    const at = point(target);
    if (feedback.value) {
      const float = effect('effect-value ' + feedback.tone, at, color);
      float.dataset.amount = event.amount;
      float.dataset.target = event.target;
      const value = document.createElement('b');
      value.textContent = feedback.value;
      float.append(value);
      if (feedback.tags.length) {
        const tags = document.createElement('small');
        tags.textContent = feedback.tags.join(' · ');
        float.prepend(tags);
      }
      animate(
        float,
        [
          { transform: 'translate(-50%, 7px) scale(.87)', opacity: 1 },
          { transform: 'translate(-50%, -10px) scale(1.12)', opacity: 1, offset: 0.32 },
          { transform: 'translate(-50%, -29px) scale(1)', opacity: 0.88, offset: 0.8 },
          { transform: 'translate(-50%, -36px) scale(1)', opacity: 0 },
        ],
        time,
      );
    }
    if (!reduce) {
      const power = event.ultimate || event.critical;
      if (power && event.ultimate) {
        const wave = effect('ultimate-wave', at, color);
        animate(
          wave,
          [
            { opacity: 0.75, scale: 0.2 },
            { opacity: 0, scale: 2.8 },
          ],
          time,
        );
      }
      if (event.ultimate && actor.node === boss && shake)
        animate(
          arena,
          [
            { translate: '0 0' },
            { translate: '-5px 2px' },
            { translate: '5px -1px' },
            { translate: '-2px 0' },
            { translate: '0 0' },
          ],
          Math.min(time, 280),
        );
      for (const unit of impactedUnits) {
        if (event.kind === 'status' && !event.amount) continue;
        const loc = point(unit);
        const slash = !event.ranged && (event.kind === 'hit' || event.kind === 'ultimate');
        const burst = effect(
          'effect-burst' + (power ? ' powerful' : ''),
          loc,
          color,
          svg(slash && !event.ultimate && !event.thunder ? 'neutral' : key),
        );
        animate(
          burst,
          [
            { opacity: 0.92, scale: 0.48 },
            { opacity: 0.87, scale: 1.05, offset: 0.35 },
            { opacity: 0, scale: 1.4 },
          ],
          time,
        );
        const ring = effect('effect-ring', loc, color);
        animate(
          ring,
          [
            { opacity: 0.8, scale: 0.55 },
            { opacity: 0, scale: power ? 2.2 : 1.45 },
          ],
          time,
        );
        if (event.amount && event.kind !== 'heal' && hpState.get(unit.key) > 0) {
          const direction = unit.key.startsWith('0-') ? -1 : 1;
          if (unit !== actor)
            animate(
              unit.body,
              [
                { transform: 'translateX(0)', filter: 'brightness(1.35)' },
                {
                  transform: `translateX(${direction * (power ? 15 : 8)}px) rotate(${direction * 6}deg)`,
                  offset: 0.25,
                },
                { transform: 'translateX(0)', filter: 'brightness(1)' },
              ],
              time * 0.85,
            );
        }
        if ((event.ranged || power || event.kind === 'heal') && impactedUnits.length === 1) {
          const count = power ? 8 : 4;
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            const particle = effect('effect-particle', loc, color);
            const radius = power ? 62 : 34;
            animate(
              particle,
              [
                { opacity: 1 },
                {
                  opacity: 0,
                  transform: `translate(${Math.cos(angle) * radius}px,${Math.sin(angle) * radius}px) rotate(75deg) scale(.32)`,
                },
              ],
              time,
            );
          }
        }
      }
    }

    for (const entry of event.state) {
      const unit = byKey.get(entry.key);
      const previous = hpState.get(entry.key);
      if (entry.hp !== previous) {
        const previousWidth = (previous / entry.max) * 100 + '%';
        const width = (entry.hp / entry.max) * 100 + '%';
        const bar = unit.hp.firstElementChild;
        bar.style.width = width;
        animate(bar, [{ width: previousWidth }, { width }], Math.min(time * 0.75, 240));
        unit.hp.setAttribute('aria-valuenow', entry.hp);
        unit.hpLabel.textContent = hpText(entry);
        if (entry.hp === 0) {
          unit.node.classList.add('down');
          animate(
            unit.body,
            [
              { opacity: 1, transform: 'scale(1)' },
              { opacity: 0.65, transform: 'scale(.88) rotate(10deg)', offset: 0.3 },
              { opacity: 0, transform: 'translateY(-16px) scale(.5)' },
            ],
            time,
          );
        }
        if (unit.node === boss) {
          const bar = bossMeter.firstElementChild;
          bar.style.width = width;
          animate(bar, [{ width: previousWidth }, { width }], Math.min(time * 0.75, 240));
          bossMeter.setAttribute('aria-valuenow', entry.hp);
          bossLabel.textContent = hpText(entry);
        }
      }
      hpState.set(entry.key, entry.hp);
      unit.node.classList.toggle('guarding', entry.hp > 0 && entry.effects.includes('guard'));
      unit.statuses.textContent = entry.hp
        ? entry.effects.map((effect) => effects[effect]).join('・')
        : '撃破';
    }
    appendLog(
      [
        actor.name + ' · ' + event.label,
        feedback.value && target.name + ' ' + feedback.value,
        ...feedback.tags,
      ]
        .filter(Boolean)
        .join(' ／ '),
    );
  }

  function stop() {
    stopped = true;
    cancelAnimationFrame(frame);
    cleanup();
    arena.classList.add('simple-effects');
  }
  function tick(now) {
    if (stopped || paused) return;
    elapsed += lastTime === null ? 0 : Math.min(now - lastTime, 64) * speed;
    lastTime = now;
    let cue = cues[index];
    if (cue.type === 'event' && !impacted && elapsed >= cue.duration * 0.42) {
      impacted = true;
      impact(cue);
    }
    if (elapsed >= cue.duration) {
      cleanup();
      index++;
      if (index === cues.length) {
        stop();
        onFinish();
        return;
      }
      elapsed = 0;
      impacted = false;
      cue = cues[index];
      startCue(cue);
    }
    frame = requestAnimationFrame(tick);
  }
  if (cues.length === 0) {
    frame = requestAnimationFrame(() => {
      stop();
      onFinish();
    });
  } else {
    startCue(cues[0]);
    frame = requestAnimationFrame(tick);
  }
  return {
    setSpeed(value) {
      speed = value;
      arena.style.setProperty('--play-rate', speed);
      for (const animation of animations) animation.updatePlaybackRate(value);
    },
    setPaused(value) {
      if (stopped || paused === value) return;
      paused = value;
      arena.classList.toggle('is-paused', value);
      if (value) cancelAnimationFrame(frame);
      else {
        lastTime = null;
        frame = requestAnimationFrame(tick);
      }
      for (const animation of animations) {
        if (value) animation.pause();
        else animation.play();
      }
    },
  };
}
