const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const output = process.env.ARENA_ARTIFACTS;
const roster = ['seed', 'flame', 'tiger', 'axolotl', 'ghost', 'horse'];
const sizes = [
  [1024, 600],
  [1280, 720],
  [1366, 768],
  [1280, 800],
  [1440, 900],
  [390, 844],
  [320, 740],
];

async function run() {
  const g = await import('../src/game.js');
  const { battleFor } = await import('../src/battle.js');
  const { floors } = await import('../src/data/tower.js');
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--disable-dev-shm-usage'],
  });
  if (output) await mkdir(output, { recursive: true });

  function fixture(floor, { level = 11, speed = 1, motion = true, solo = false } = {}) {
    const state = g.newGame();
    Object.assign(state, { tutorial: true, nextFloor: floor, credits: 15, speed, motion });
    for (const id of roster) {
      if (!state.owned[id]) g.recruit(state, id);
      state.owned[id].level = level;
      state.owned[id].xp = g.nextXp(level) - 1;
    }
    state.teams[0].members = solo ? ['seed', null, null, null, null, null] : [...roster];
    return state;
  }
  async function pageFor(width, height, state, seed = 81) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(
      ({ data, saveKey, seed }) => {
        if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, JSON.stringify(data));
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (buffer) => {
          if (!(buffer instanceof Uint32Array) || buffer.length !== 1) return random(buffer);
          buffer[0] = seed;
          return buffer;
        };
      },
      { data: state, saveKey: g.saveKey, seed },
    );
    await page.goto(base);
    return { page, errors };
  }
  const btn = (page, name) => page.getByRole('button', { name, exact: true });
  async function navigate(page, name) {
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  }
  async function start(page) {
    await navigate(page, '冒険');
    await btn(page, '出撃チームを選ぶ').click();
    await page.locator('.team-summary').first().click();
    await btn(page, 'このチームで出撃').click();
  }
  async function saveShot(page, name) {
    if (output) await page.screenshot({ path: path.join(output, name + '.png'), timeout: 5000 });
  }
  async function verifyFit(page, width, height) {
    const arena = await page.locator('.arena').boundingBox();
    const controls = await page.locator('.battle-controls').boundingBox();
    const nav = await page.locator('.sidebar').boundingBox();
    const lower = width <= 680 ? nav.y : height;
    assert.ok(
      arena && arena.y >= 0 && arena.y + arena.height < lower,
      JSON.stringify({ arena, width, height, lower }),
    );
    assert.ok(controls.y >= 0 && controls.y + controls.height < lower);
    const [scrollWidth, viewport] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      innerWidth,
    ]);
    assert.ok(scrollWidth <= viewport, `${width}×${height}: horizontal overflow ${scrollWidth}`);
  }
  async function startRecording(page, name) {
    if (!output || !process.env.ARENA_VIDEO) return async () => {};
    const client = await page.context().newCDPSession(page);
    const frames = [];
    client.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      frames.push({ data, time: metadata.timestamp });
      void client.send('Page.screencastFrameAck', { sessionId });
    });
    await client.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 78,
      maxWidth: 960,
      everyNthFrame: 2,
    });
    return async () => {
      await client.send('Page.stopScreencast');
      const dir = path.join(output, 'recording-' + name);
      await mkdir(dir, { recursive: true });
      const ordered = [];
      for (const [i, frame] of frames.entries()) {
        const file = String(i).padStart(4, '0') + '.jpg';
        await writeFile(path.join(dir, file), Buffer.from(frame.data, 'base64'));
        const duration = Math.max(
          1 / 60,
          Math.min(0.4, (frames[i + 1]?.time ?? frame.time + 0.07) - frame.time),
        );
        ordered.push(`file '${file}'\nduration ${duration.toFixed(4)}`);
      }
      if (frames.length) ordered.push(`file '${String(frames.length - 1).padStart(4, '0')}.jpg'`);
      await writeFile(path.join(dir, 'frames.txt'), ordered.join('\n') + '\n');
    };
  }

  try {
    for (const [width, height] of sizes) {
      const { page, errors } = await pageFor(width, height, fixture(20));
      await start(page);
      assert.equal(await page.locator('.combatant').count(), 12);
      assert.equal(await page.locator('.arena-lane.front .combatant').count(), 6);
      assert.equal(await page.locator('.arena-lane.rear .combatant').count(), 6);
      assert.match(await page.locator('.boss-hud').textContent(), /テンキュウ/);
      await verifyFit(page, width, height);
      if (output && (width === 390 || (width === 1280 && height === 720))) {
        await page.locator('.effect-value').first().waitFor();
        await saveShot(page, width === 390 ? '07-mobile-390x844' : '06-laptop-1280x720');
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${width}×${height}: 6v6 field and controls fit`);
    }

    const normalState = fixture(8, { level: 3 });
    const other = g.addTeam(normalState);
    g.recruit(normalState, 'cat');
    g.setSlot(normalState, 0, 'cat', other.id);
    g.recordSortie(normalState, other.id, true);
    const normal = await pageFor(1440, 900, normalState);
    const page = normal.page;
    const stopNormal = await startRecording(page, 'normal');
    await start(page);
    assert.ok(await page.locator('.biome-forest').count());
    await page.locator('.field-announcement[data-tone="links"]').filter({ visible: true }).waitFor();
    assert.ok(await page.locator('.effect-beam').count());
    await page.locator('.field-announcement[data-tone="combo"]').filter({ visible: true }).waitFor();
    await page.waitForFunction(
      () => document.querySelector('.effect-value .normal') || document.querySelector('.effect-value.normal'),
    );
    await saveShot(page, '01-normal-battle');
    const eventTarget = await page
      .locator('.effect-value')
      .first()
      .getAttribute('data-target')
      .catch(() => null);
    assert.ok(eventTarget);
    await btn(page, '一時停止').click();
    const paused = await page.locator('.hp-label').allTextContents();
    await page.waitForTimeout(400);
    assert.deepEqual(await page.locator('.hp-label').allTextContents(), paused);
    await btn(page, '2倍').click();
    assert.equal(await btn(page, '2倍').getAttribute('aria-pressed'), 'true');
    await btn(page, '再開').click();
    await page.waitForTimeout(2300);
    await stopNormal();
    await page.locator('.battle-log summary').click();
    assert.ok(await page.locator('.battle-log li').count());
    await page.locator('.battle-log summary').click();
    await btn(page, '4倍').click();
    await page.locator('.result-panel').waitFor();
    assert.equal(await page.locator('.field-effects').count(), 0);
    assert.deepEqual(normal.errors, []);
    await page.close();

    // The browser renders a preserved battle with all damage/heal values checked by the Node suite.
    const bossState = fixture(20);
    const expected = battleFor(bossState, floors[19], 81);
    const boss = await pageFor(1440, 900, bossState);
    const stopBoss = await startRecording(boss.page, 'boss');
    await start(boss.page);
    await boss.page.locator('.field-announcement[data-tone="boss"]').filter({ visible: true }).waitFor();
    if (output) await boss.page.waitForTimeout(560);
    await saveShot(boss.page, '03-boss-entrance');
    await boss.page.waitForFunction(() => document.querySelector('.effect-value'), undefined, {
      timeout: 7000,
    });
    await boss.page.waitForTimeout(3800);
    await stopBoss();
    await btn(boss.page, '2倍').click();
    await boss.page.waitForFunction(() => {
      const banner = document.querySelector('.field-announcement');
      const burst = document.querySelector('.effect-burst.powerful');
      if (!banner || banner.hidden || banner.querySelector('small').textContent !== '必殺技' || !burst)
        return false;
      document.querySelector('[data-act="pause"]').click();
      return true;
    });
    assert.ok(await btn(boss.page, '再開').isVisible());
    await saveShot(boss.page, '02-ultimate');
    await btn(boss.page, '4倍').click();
    await btn(boss.page, '再開').click();
    await boss.page.locator('.result-panel').waitFor();
    assert.equal(await boss.page.locator('h1').textContent(), expected.won ? '勝利！' : '敗北');
    assert.deepEqual(boss.errors, []);
    await boss.page.close();

    const winning = await pageFor(1440, 900, fixture(5, { level: 17, speed: 4 }));
    await start(winning.page);
    await winning.page.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (document.querySelector('.field-announcement[data-tone="boss-defeat"]:not([hidden])')) {
          window.sawBossDefeat = true;
          observer.disconnect();
        }
      });
      observer.observe(document.querySelector('.field-announcement'), { attributes: true });
    });
    await winning.page.locator('.result-panel.victory').waitFor();
    assert.ok(await winning.page.evaluate(() => window.sawBossDefeat));
    assert.ok(await winning.page.locator('.victory-parade .sprite').count());
    assert.ok(await winning.page.getByText('新しい仲間が加入！', { exact: true }).isVisible());
    assert.ok(await winning.page.getByText('レベルアップ！', { exact: true }).isVisible());
    await winning.page.waitForTimeout(650);
    await saveShot(winning.page, '04-victory-rewards');
    assert.deepEqual(winning.errors, []);
    await winning.page.close();

    const losing = await pageFor(390, 844, fixture(20, { level: 1, speed: 4, motion: false, solo: true }));
    await start(losing.page);
    assert.ok(await losing.page.locator('.simple-effects').count());
    await losing.page.locator('.effect-value').first().waitFor();
    assert.equal(await losing.page.locator('.effect-burst').count(), 0);
    await losing.page.locator('.result-panel.defeat').waitFor();
    assert.ok(await btn(losing.page, '修行で強くなる').isVisible());
    assert.deepEqual(losing.errors, []);
    await losing.page.close();

    const growingState = fixture(5, { level: 7 });
    Object.assign(growingState, { points: 30 });
    Object.assign(growingState.items, { evolution: 1, awakening: 1, essence: 1 });
    const growth = await pageFor(1440, 900, growingState);
    await navigate(growth.page, '仲間');
    await growth.page.locator('[data-act="member"][data-value="seed"]').click();
    await btn(growth.page, '進化').click();
    let reveal = growth.page.getByRole('dialog');
    assert.match(await reveal.textContent(), /進化した！.*ポルン・輝.*進化スキル.*総合戦力/s);
    await growth.page.waitForTimeout(1200);
    await saveShot(growth.page, '05-evolution');
    await btn(growth.page, '確認する').click();
    await btn(growth.page, '覚醒').click();
    reveal = growth.page.getByRole('dialog');
    assert.match(await reveal.textContent(), /覚醒した！.*覚醒段階.*0 → 1/s);
    assert.deepEqual(growth.errors, []);
    await growth.page.close();
    console.log(
      'Battle motion, 1×/2×/4×, pause, links, combo, boss, victory/defeat, evolution and awakening: PASS',
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
