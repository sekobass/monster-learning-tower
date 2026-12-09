const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run() {
  const { questions } = await import('../src/data/questions.js');
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--disable-dev-shm-usage'],
  });
  const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
  try {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 740 },
    ]) {
      const page = await browser.newPage({ viewport, acceptDownloads: true });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('dialog', (dialog) => dialog.accept());
      const nav = (name) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
      const button = (name, exact = true) => page.getByRole('button', { name, exact });
      const noOverflow = async (name) => {
        const [width, available] = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
        ]);
        assert.ok(width <= available, `${viewport.width}px ${name}: ${width} > ${available}`);
      };
      await page.goto(base);
      await button('次へ').click();
      await button('次へ').click();
      await button('冒険をはじめる').click();
      await noOverflow('tower');
      await nav('ホーム');
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: `/tmp/mamono-home-${viewport.width}.png`, fullPage: true });
      await noOverflow('home');
      await button('冒険へ出発').click();
      await button('出撃チームを選ぶ').click();
      await page.locator('.team-summary').first().click();
      await button('このチームで出撃').click();
      await button('一時停止').click();
      await button('4倍').click();
      const arena = page.locator('.arena');
      assert.ok(await arena.isVisible());
      await noOverflow('battle');
      const before = await page.locator('.hp-label').allTextContents();
      await page.waitForTimeout(550);
      assert.deepEqual(await page.locator('.hp-label').allTextContents(), before);
      await button('再開').click();
      await page.getByRole('heading', { name: '勝利！', exact: true }).waitFor();
      assert.ok(await page.getByText('新しい仲間が加入！', { exact: true }).isVisible());
      await nav('編成');
      if (!(await page.locator('.formation-slot').count()))
        await page.locator('.team-summary').first().click();
      assert.equal(await page.locator('.formation-slot').count(), 6);
      await button('自動編成').click();
      await noOverflow('teams');
      await nav('仲間');
      await page.locator('.creature-card').first().click();
      await button('自動最適装備').click();
      await noOverflow('friends');
      await button('召喚・交換').click();
      await button('かけら 4 個で召喚').click();
      const recruit = page.getByRole('dialog');
      assert.ok(await recruit.isVisible());
      await recruit.getByRole('button', { name: '閉じる' }).click();
      await noOverflow('shop');
      await nav('修行');
      await button('国語修行').click();
      await button('ヒントを見る').click();
      await button('次のヒント').click();
      const title = await page.locator('.passage h2').textContent();
      const prompt = await page.locator('.question > h2').textContent();
      const match = questions.find((q) => q.title === title && q.text === prompt);
      assert.ok(match);
      const answers = page.locator('.answer');
      const answerIndex = await answers.evaluateAll(
        (buttons, correct) => buttons.findIndex((button) => button.lastChild?.textContent.trim() === correct),
        match.answer,
      );
      assert.ok(answerIndex >= 0);
      await answers.nth(answerIndex).click();
      assert.ok(await page.getByRole('heading', { name: '正解！' }).isVisible());
      await noOverflow('training');
      await button('修行を終える').click();
      assert.ok(await page.getByText('1問正解 · 1問分の修行報酬を獲得').isVisible());
      await nav('図鑑');
      assert.equal(await page.locator('.dex-card').count(), 30);
      await page.locator('.dex-card summary').first().click();
      await noOverflow('dex');
      await nav('その他');
      await button('保護者向け · 学習履歴').click();
      await noOverflow('parent');
      const [csv] = await Promise.all([page.waitForEvent('download'), button('CSVを書き出す').click()]);
      assert.equal(csv.suggestedFilename(), 'mamono-learning.csv');
      await page.reload();
      assert.match(await page.locator('.wallet-tp').textContent(), /3/);
      if (viewport.width === 1440) {
        await nav('その他');
        const [json] = await Promise.all([page.waitForEvent('download'), button('セーブを書き出す').click()]);
        const path = await json.path();
        assert.equal(json.suggestedFilename(), 'mamono-save.json');
        await button('データをリセット').click();
        assert.match(await page.locator('.wallet-tp').textContent(), /0/);
        await nav('その他');
        await page.locator('#save-file').setInputFiles(path);
        await page.getByText('セーブを読み込みました。').waitFor();
        assert.match(await page.locator('.wallet-tp').textContent(), /3/);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${viewport.width}×${viewport.height}: PASS`);
    }
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
