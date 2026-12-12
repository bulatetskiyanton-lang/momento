// Кабинет тестов: игра шлёт шаги на сервер, прогресс переходит на другое устройство,
// отзыв голосом и текстом доходит до автора, /admin всё показывает.
const { test, expect } = require('@playwright/test');
const { play } = require('./bot');

const PASS = 'bot-pass-123';

async function startAndP1(b, p, tag) {
  await b.step(`Открыл ссылку тестера ?t=${tag}`, async () => { await p.goto('/?t=' + tag); await expect(p.locator('#startBtn')).toBeVisible(); });
  await b.step('Начал игру, открыл чат с Соней', async () => {
    await p.locator('#startBtn').click(); await p.locator('#bagBtn').click();
    await b.app('Повідомлення');
    await p.locator('#wb .row', { hasText: 'Соня' }).first().click();
    await b.goHome();
    await expect.poll(() => b.stepId()).toBe('p2');
  });
}

async function adminLogin(b, p) {
  await b.step('Открыл /admin, ввёл пароль', async () => {
    await p.goto('/admin/');
    await expect(p.locator('#lbtn')).toBeVisible();
    await p.waitForTimeout(500);
    await p.locator('#pw').fill(PASS);
    await p.locator('#lbtn').click();
    await expect(p.locator('#app')).toBeVisible();
  });
}

play(test, 'Кабинет: шаги, перенос на другое устройство, отзывы, /admin', async (b, p) => {
  const tag = 'test_' + b.project.replace(/\W/g, '');
  await startAndP1(b, p, tag);
  const sid = await p.evaluate(() => localStorage.getItem('pomni_sid'));

  await b.step('Подождал, пока прогресс уйдёт на сервер', async () => {
    await expect.poll(async () => (await (await p.request.get('/api/load?s=' + sid)).json()).ok, { timeout: 20000 }).toBe(true);
  });

  // второе устройство: новый браузер без сохранений, открывает ссылку с ?s=
  const ctx2 = await p.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx2.newPage();
  await b.step('Второе устройство: открыл ссылку с прогрессом', async () => {
    await p2.goto(`/?s=${sid}&t=${tag}#2`);
    await expect(p2).toHaveURL(new RegExp(`\\?t=${tag}$`), { timeout: 15000 });
    await expect(p2.locator('#contBtn')).toBeVisible();
  });
  await b.step('Второе устройство: «Продовжити» — тот же шаг', async () => {
    await p2.locator('#contBtn').click();
    await expect.poll(() => p2.evaluate(() => document.getElementById('goal').dataset.step)).toBe('p2');
    expect(await p2.evaluate(() => localStorage.getItem('pomni_sid'))).toBe(sid);
  });
  await ctx2.close();

  // отзыв: показываем карточку конца главы 1 и отправляем текст (и голос, где есть фейковый микрофон)
  await b.step('Открыл форму отзыва', async () => {
    await p.evaluate(() => { document.querySelectorAll('#frame > section, .scr').forEach(x => x.hidden = true); document.getElementById('end1').hidden = false; });
    await expect(p.locator('#end1 .fbSend')).toBeVisible();
  });
  if (b.project === 'android') {
    await b.step('Записал голосовой отзыв (2 секунды)', async () => {
      await p.locator('#end1 .recB').click();
      await expect(p.locator('#end1 .recS')).toContainText('Запис', { timeout: 5000 });
      await p.waitForTimeout(2300);
      await p.locator('#end1 .recB').click();
      await expect(p.locator('#end1 .recS')).toContainText('Голосове в автора', { timeout: 15000 });
    });
  }
  await b.step('Пустой текст: просит написать', async () => {
    await p.locator('#end1 .fbSend').click();
    await expect(p.locator('#end1 .fbOk')).toBeVisible();
  });
  await b.step('Отправил текстовый отзыв', async () => {
    await p.locator('#end1 .fbT').fill('Бот: на ноутбуке всё влезло ' + tag);
    await p.locator('#end1 .fbSend').click();
    await expect(p.locator('#end1 .fbOk')).toContainText('Надіслано');
  });

  await adminLogin(b, p);
  await b.step('В кабинете есть тестер, шаг и отзыв', async () => {
    await p.locator('#hideBots').uncheck();
    await expect(p.locator('#ppl')).toContainText(tag);
    await expect(p.locator('#funnel')).toContainText('Сообщение Сони');
    await expect(p.locator('#fb')).toContainText('на ноутбуке всё влезло ' + tag);
  });
  await b.step('Открыл путь тестера по минутам', async () => {
    const card = p.locator('#ppl .card', { hasText: tag }).first();
    await card.locator('[data-path]').click();
    await expect(card.locator('.tl')).toContainText('начал игру');
  });
  if (b.project === 'android') {
    await b.step('Голосовое слушается в кабинете', async () => {
      const card = p.locator('#fb .card', { hasText: tag }).filter({ has: p.locator('[data-voice]') }).first();
      await card.locator('[data-voice]').click();
      const au = p.locator('#fb audio').first();
      await expect(au).toBeVisible();
      const dur = await au.evaluate(a => new Promise(r => { if (a.readyState >= 1) r(a.duration); else a.onloadedmetadata = () => r(a.duration); setTimeout(() => r(-1), 5000); }));
      expect(dur === Infinity || dur > 1).toBe(true);
    });
  }
});

play(test, 'Кабинет: неверный пароль не пускает', async (b, p) => {
  await p.request.post('/api/admin/claim', { data: { pass: PASS } });
  await b.step('Неверный пароль', async () => {
    await p.goto('/admin/');
    await p.waitForTimeout(500);
    await p.locator('#pw').fill('wrong-password');
    await p.locator('#lbtn').click();
    await expect(p.locator('#lerr')).toContainText('Неверный');
    await expect(p.locator('#app')).toBeHidden();
  });
  await b.step('Данные без пароля не отдаются', async () => {
    const r = await p.request.get('/api/admin/data');
    expect(r.status()).toBe(401);
  });
});
