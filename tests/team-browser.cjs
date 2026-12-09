const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const viewports = [
  { width: 1024, height: 600 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
  { width: 320, height: 740 },
  { width: 1024, height: 576, scale: 1.25 },
  { width: 853, height: 480, scale: 1.5 },
];

async function run() {
  const g = await import('../src/game.js');
  const { questions } = await import('../src/data/questions.js');
  const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--disable-dev-shm-usage'],
  });
  try {
    for (const viewport of viewports) {
      const { width, height, scale } = viewport;
      if (process.env.TEST_WIDTH && width !== Number(process.env.TEST_WIDTH)) continue;
      const scenario = (width === 1280 && height === 720) || width <= 390;
      const state = g.newGame();
      state.tutorial = true;
      state.speed = 4;
      for (const id of ['bird', 'mushroom', 'squirrel']) g.recruit(state, id);
      g.autoTeam(state);
      for (let i = 1; i < 50; i++) {
        const copy = g.addTeam(state, 1);
        g.renameTeam(state, copy.id, `第${i + 1}探検隊`);
      }
      // The alternate team is deliberately small. Its slot layout must drive the battle.
      const alternate = state.teams[24];
      alternate.members = ['seed', null, null, null, null, null];
      state.owned.seed.level = 8;
      state.owned.seed.xp = g.nextXp(8) - 25;
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale ?? 1 });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('dialog', (dialog) => dialog.accept());
      await page.addInitScript(
        ({ key, value }) => {
          if (!localStorage.getItem(key)) localStorage.setItem(key, value);
        },
        { key: g.saveKey, value: JSON.stringify(state) },
      );
      await page.goto(base);
      const nav = async (name) =>
        page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
      const btn = (name) => page.getByRole('button', { name, exact: true });
      const row = (id) => page.locator(`[data-team-row="${id}"]`);
      const summary = (id) => row(id).locator('.team-summary');
      const overflow = async (view) => {
        const bounds = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        assert.ok(bounds[0] <= bounds[1], `${width}×${height} ${view} overflow: ${bounds}`);
      };
      const inViewport = async (locator, description) => {
        const box = await locator.boundingBox();
        const bottom = width <= 680 ? (await page.locator('.sidebar').boundingBox()).y : height;
        assert.ok(
          box && box.y >= 0 && box.y + box.height <= bottom,
          `${width}×${height} ${description}: ${JSON.stringify(box)}`,
        );
      };
      await inViewport(btn('冒険へ出発'), 'home adventure');
      await inViewport(btn('修行をはじめる'), 'home training');
      await overflow('home');
      const ms = await page.evaluate(async () => {
        const start = performance.now();
        document.querySelector('nav [data-value="teams"]').click();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return Math.round(performance.now() - start);
      });
      assert.ok(ms < 1000, `50-team list took ${ms} ms`);
      assert.equal(await page.locator('.team-summary').count(), 50);
      assert.equal(await page.locator('.team-summary[aria-expanded="true"]').count(), 0);
      assert.ok(await btn('＋ 新規作成').isDisabled());
      assert.match(await summary(1).textContent(), /平均Lv.*戦力.*Lv\.8/s);
      await overflow('teams');
      if (width === 1280 && height === 720) {
        const aboveFold = await page
          .locator('.team-summary')
          .evaluateAll(
            (rows) => rows.filter((row) => row.getBoundingClientRect().bottom <= innerHeight).length,
          );
        assert.ok(aboveFold >= 5, `only ${aboveFold} teams above the fold`);
        console.log(`1280×720: ${aboveFold} collapsed team rows visible`);
      }
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: `/tmp/mamono-teams-${width}x${height}.png` });
      await summary(1).click();
      assert.equal(await row(1).locator('.formation-slot').count(), 6);
      await summary(2).scrollIntoViewIfNeeded();
      const previousTop = (await summary(2).boundingBox()).y;
      await summary(2).click();
      const nextTop = (await summary(2).boundingBox()).y;
      assert.ok(Math.abs(nextTop - previousTop) < 3 || (await page.evaluate(() => window.scrollY)) === 0);
      assert.equal(await summary(1).getAttribute('aria-expanded'), 'false');
      await summary(2).click();
      assert.equal(await summary(2).getAttribute('aria-expanded'), 'false');
      await page.getByRole('searchbox', { name: 'チーム名を検索' }).fill('第２５探検隊');
      assert.equal(await page.locator('.team-summary').count(), 1);
      await summary(25).click();
      await btn('編成変更').click();
      assert.equal(await page.getByLabel('前衛 1', { exact: true }).inputValue(), 'seed');
      await btn('編成変更を完了').click();
      await page.getByRole('searchbox', { name: 'チーム名を検索' }).fill('');
      await summary(25).scrollIntoViewIfNeeded();
      await btn('修行へ').scrollIntoViewIfNeeded();
      const scrollBeforeTraining = await page.evaluate(() => window.scrollY);
      await btn('修行へ').click();
      if (scenario) {
        assert.equal(await page.getByLabel('修行対象の仲間').locator('option').count(), 1);
        await btn('国語修行').click();
        const text = await page.locator('.question > h2').textContent();
        const title = await page.locator('.passage h2').textContent();
        const correct = questions.find((q) => q.title === title && q.text === text).answer;
        const answers = page.locator('.answer');
        const index = await answers.evaluateAll(
          (buttons, answer) => buttons.findIndex((button) => button.lastChild.textContent.trim() === answer),
          correct,
        );
        assert.ok(index >= 0);
        await answers.nth(index).click();
        await btn('修行を終える').click();
        assert.match(await page.locator('.team-training-delta').textContent(), /総合戦力.*→.*\+\d+/s);
      }
      await btn('チーム一覧へ戻る').click();
      assert.equal(await summary(25).getAttribute('aria-expanded'), 'true');
      assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBeforeTraining) < 4);
      if (scenario) {
        assert.match(await summary(1).textContent(), /Lv\.9/);
        assert.match(await summary(25).textContent(), /Lv\.9/);
      }
      await nav('冒険');
      await btn('出撃チームを選ぶ').click();
      assert.match(await page.locator('h1').textContent(), /出撃チーム/);
      assert.match(await page.locator('.page-head p').textContent(), /1階/);
      await btn('このチームで出撃').click();
      assert.equal(await page.locator('.army.ally .combatant').count(), 1);
      assert.match(await page.locator('.army.ally h2').textContent(), /第25探検隊/);
      await inViewport(btn('一時停止'), 'battle controls');
      await inViewport(page.locator('.arena'), 'arena');
      await overflow('battle');
      if (scenario) {
        await btn('別チームで出撃').waitFor();
        if (width === 1280) {
          await btn('同じチームで再出撃').click();
          assert.equal(await page.locator('.army.ally .combatant').count(), 1);
          await btn('別チームで出撃').waitFor();
        }
        await btn('別チームで出撃').click();
        assert.equal(await summary(25).getAttribute('aria-expanded'), 'true');
        assert.match(
          await row(25)
            .getByText(/^最終出撃 /)
            .textContent(),
          /最終出撃/,
        );
        await page.getByLabel('チームの並べ替え').selectOption('sortie');
        assert.equal(await page.locator('.team-summary').first().getAttribute('data-value'), '25');
        await page.reload();
        await nav('編成');
        assert.equal(await page.getByLabel('チームの並べ替え').inputValue(), 'sortie');
        await summary(25).click();
        await btn('削除').click();
        assert.equal(await page.locator('.team-summary').count(), 49);
        await btn('＋ 新規作成').click();
        assert.equal(await page.locator('.team-summary').count(), 50);
        assert.match(await row(51).textContent(), /空のチームは出撃できません/);
        assert.ok(await btn('階層を選んで出撃').isDisabled());
        await btn('名称変更').click();
        await page.getByLabel('チーム名称').fill('試しの隊');
        await btn('保存').click();
        assert.match(await summary(51).textContent(), /試しの隊/);
        await btn('削除').click();
        await summary(1).click();
        await btn('複製').click();
        assert.match(await summary(52).textContent(), /チーム 1の複製/);
      }
      // A short, known question and a full 6v6 arena exercise the vertical layout.
      const compactState = g.newGame();
      compactState.tutorial = true;
      compactState.nextFloor = 20;
      compactState.credits = 12;
      compactState.speed = 1;
      for (const id of ['bird', 'mushroom', 'squirrel']) g.recruit(compactState, id);
      g.autoTeam(compactState);
      await page.evaluate(
        ({ key, value }) => {
          localStorage.setItem(key, value);
        },
        { key: g.saveKey, value: JSON.stringify(compactState) },
      );
      await page.reload();
      await nav('修行');
      await page.evaluate(() => {
        Math.random = () => 0.99;
      });
      await btn('漢字・語彙修行').click();
      await inViewport(page.locator('.answer').last(), 'last short-question answer');
      await inViewport(btn('ヒントを見る'), 'hint button');
      await overflow('question');
      await nav('冒険');
      await btn('出撃チームを選ぶ').click();
      await summary(1).click();
      await btn('このチームで出撃').click();
      assert.equal(await page.locator('.combatant').count(), 12);
      await inViewport(page.locator('.arena'), '6v6 arena');
      await inViewport(btn('一時停止'), '6v6 controls');
      await overflow('6v6');
      assert.deepEqual(errors, []);
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: `/tmp/mamono-arena-${width}x${height}.png` });
      console.log(`${width}×${height}${scale ? ' / ' + scale + '×' : ''}: PASS · 50-team render ${ms} ms`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
