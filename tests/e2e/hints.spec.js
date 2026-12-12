// Подсказки: первые 2 минуты за руку, дальше вопрос главы, после 75 секунд простоя подсказка сама.
// Время ускоряем через «часы» Playwright, чтобы не ждать по-настоящему.
const { test, expect } = require('@playwright/test');
const { play } = require('./bot');

const goal = p => p.evaluate(() => ({
  label: document.querySelector('#goal b').textContent.trim(),
  text: document.getElementById('goalT').textContent,
  btn: document.getElementById('hintB').textContent,
  pulse: document.getElementById('hintB').classList.contains('pulse'),
  hl: (document.querySelector('#home .ic.hl') || { ariaLabel: '' }).getAttribute ? (document.querySelector('#home .ic.hl') ? document.querySelector('#home .ic.hl').getAttribute('aria-label') : '') : '',
}));

play(test, 'Подсказки: 2 минуты за руку, потом вопрос главы', async (b, p) => {
  await p.clock.install();
  await b.step('Начал игру', async () => {
    await p.goto('/'); await p.locator('#startBtn').click(); await p.locator('#bagBtn').click();
    await expect(p.locator('#home')).toBeVisible();
  });
  await b.step('Первые секунды: виден конкретный шаг', async () => {
    const g = await goal(p);
    expect(g.label).toBe('Що далі:');
    expect(g.text).toContain('написав');
  });
  await b.step('Простой 80 секунд: подсказка сама, кнопка мигает', async () => {
    await p.clock.runFor(80_000);
    const g = await goal(p);
    expect(g.pulse).toBe(true);
    expect(g.label).toBe('Що далі:');
  });
  await b.step('Через 2 минуты, новый шаг: только вопрос главы', async () => {
    await p.clock.runFor(45_000);
    await b.app('Повідомлення');
    await p.locator('#wb .row', { hasText: 'Соня' }).first().click();
    await b.goHome();
    await p.clock.runFor(500);
    const g = await goal(p);
    expect(g.label).toBe('Питання розділу:');
    expect(g.text).toContain('Хто я?');
    expect(g.pulse).toBe(false);
  });
  await b.step('Подсказка 1: куда смотреть', async () => {
    await p.locator('#hintB').click();
    const g = await goal(p);
    expect(g.label).toBe('Що далі:');
    expect(g.hl).toBe('');
  });
  await b.step('Подсказка 2: подсвечено приложение «Кліпи»', async () => {
    await p.locator('#hintB').click();
    const g = await goal(p);
    expect(g.hl).toBe('Кліпи');
  });
});
