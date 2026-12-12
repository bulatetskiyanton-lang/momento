// Бот-тестер: играет как человек, после каждого шага проверяет экран и делает снимок.
// Всё, что он нашёл, попадает в qa-out/runs/*.json, оттуда собирается отчёт /qa.
const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');

const OUT = path.join(__dirname, '..', 'qa-out');
const slug = s => s.toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40);

class Bot {
  constructor(page, testInfo, title) {
    this.page = page;
    this.info = testInfo;
    this.title = title;
    this.project = testInfo.project.name;
    this.log = [];
    this.errors = [];
    this.warns = [];
    this.n = 0;
    this.started = Date.now();
    this.dir = path.join(OUT, 'shots', this.project, slug(testInfo.title));
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    page.on('pageerror', e => this.errors.push('Ошибка в коде игры: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) this.errors.push('Ошибка в консоли: ' + m.text());
    });
    page.on('response', r => {
      const u = r.url().replace(/^https?:\/\/[^/]+/, '');
      if (r.status() < 400 || /favicon|\/clips\//.test(u) || (r.status() === 401 && /\/api\/admin\//.test(u))) return;
      // звук могут ещё не озвучить: это предупреждение, остальное ошибка
      (/\/audio\//.test(u) ? this.warns : this.errors).push(`Файл не найден (${r.status()}): ${decodeURIComponent(u)}`);
    });
  }

  // ---------- проверки экрана ----------
  async check(label) {
    const r = await this.page.evaluate(() => {
      const fr = document.getElementById('frame');
      const text = fr ? fr.innerText : document.body.innerText;
      const ru = !fr ? [] : Array.from(new Set(text.match(/[^\s«»"“”.,:;!?()]*[ыэъёЫЭЪЁ][^\s«»"“”.,:;!?()]*/g) || [])).slice(0, 6);
      const over = document.documentElement.scrollWidth > innerWidth + 1;
      const wb = document.getElementById('wb'), win = document.getElementById('win');
      const overWin = !!(wb && win && !win.hidden && wb.scrollWidth > wb.clientWidth + 2);
      const small = Array.from(document.querySelectorAll('#frame button, #frame input'))
        .filter(b => {
          const q = b.getBoundingClientRect();
          return q.width > 0 && q.height > 0 && q.bottom > 0 && q.top < innerHeight && getComputedStyle(b).visibility !== 'hidden' && (q.height < 30 || q.width < 30);
        })
        .map(b => (b.getAttribute('aria-label') || b.textContent || b.id || b.tagName).trim().slice(0, 30))
        .slice(0, 4);
      return { ru, over, overWin, small };
    });
    if (r.ru.length) this.errors.push(`${label}: на экране русские слова: ${r.ru.join(', ')}`);
    if (r.over || r.overWin) this.errors.push(`${label}: экран вылезает вбок (горизонтальная прокрутка)`);
    if (r.small.length) this.warns.push(`${label}: мелкие кнопки, по ним трудно попасть пальцем: ${r.small.join(' | ')}`);
  }

  async shot(label) {
    const file = String(++this.n).padStart(2, '0') + '.jpg';
    try {
      await this.page.screenshot({ path: path.join(this.dir, file), type: 'jpeg', quality: 55, scale: 'css', timeout: 8000 });
      return path.posix.join('shots', this.project, slug(this.info.title), file);
    } catch (e) { return null; }
  }

  // Один шаг тестера: действие → проверка экрана → снимок
  async step(label, fn) {
    const t = Date.now();
    try {
      await fn();
      await this.page.waitForTimeout(250);
      await this.check(label);
      const img = await this.shot(label);
      this.log.push({ label, ok: true, ms: Date.now() - t, img });
    } catch (e) {
      const img = await this.shot(label);
      const msg = (e && e.message ? e.message : String(e)).replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0].slice(0, 300);
      this.log.push({ label, ok: false, ms: Date.now() - t, img, err: msg });
      throw new Error(`Шаг «${label}» сломался: ${msg}`);
    }
  }

  note(label) { this.log.push({ label, ok: true, info: true }); }

  // ---------- действия ----------
  stepId() { return this.page.evaluate(() => (document.getElementById('goal').dataset.step || '')); }

  async waitStepNot(id, timeout = 25000) {
    await expect.poll(() => this.stepId(), { timeout, message: `шаг «${id}» не засчитался` }).not.toBe(id);
  }

  async goHome() {
    for (let i = 0; i < 8; i++) {
      const open = await this.page.evaluate(() => !document.getElementById('win').hidden);
      if (!open) return;
      await this.page.locator('#wback').click();
      await this.page.waitForTimeout(150);
    }
  }

  icon(label) { return this.page.locator(`#home button.ic[aria-label="${label}"]`); }

  async app(label) {
    await this.goHome();
    await this.icon(label).click();
    await expect(this.page.locator('#win')).toBeVisible();
  }

  inWin(text) { return this.page.locator('#wb').getByText(text, { exact: false }).first(); }
  async tap(text) { await this.inWin(text).click(); }

  // Нажимаем «Підказка», пока не подсветится иконка. Проверяем, что подсказка ведёт туда, куда надо.
  async hintTo(expectApp) {
    await this.goHome();
    const hb = this.page.locator('#hintB');
    for (let i = 0; i < 3; i++) {
      const hl = await this.page.evaluate(() => { const e = document.querySelector('#home .ic.hl'); return e ? e.getAttribute('aria-label') : ''; });
      if (hl) {
        if (hl !== expectApp) this.errors.push(`Шаг «${await this.stepId()}»: подсказка ведёт в «${hl}», а нужно в «${expectApp}»`);
        return;
      }
      await hb.click();
      await this.page.waitForTimeout(200);
    }
    const g = await this.page.evaluate(() => document.getElementById('goalT').textContent);
    this.errors.push(`Шаг «${await this.stepId()}»: подсказка так и не подсветила «${expectApp}» (на экране: «${g}»)`);
  }

  // Вспышка памяти: ведём пальцем по кадру, как человек. Если не вышло, жмём запасную кнопку и пишем предупреждение.
  async dragFlash() {
    const p = this.page;
    await expect(p.locator('#flash')).toBeVisible({ timeout: 10000 });
    const box = await p.locator('#cv').boundingBox();
    const y = box.y + box.height / 2;
    for (let k = 0; k < 3; k++) {
      if (await p.locator('#flashOk').isVisible()) break;
      await p.mouse.move(box.x + 8, y);
      await p.mouse.down();
      for (let s = 1; s <= 12; s++) await p.mouse.move(box.x + 8 + (box.width - 16) * s / 12, y);
      await p.mouse.up();
      await p.waitForTimeout(300);
    }
    if (!(await p.locator('#flashOk').isVisible())) {
      this.warns.push('Вспышка не проявилась пальцем, пришлось нажать «Проявити без пальця»');
      await p.locator('#flashSkip').click();
    }
    await expect(p.locator('#flashOk')).toBeVisible({ timeout: 6000 });
    await p.waitForTimeout(400);
  }

  // ---------- итог ----------
  save(status, error) {
    fs.mkdirSync(path.join(OUT, 'runs'), { recursive: true });
    const rec = {
      project: this.project, title: this.title, test: this.info.title, status,
      ms: Date.now() - this.started, error: error || null,
      errors: Array.from(new Set(this.errors)), warns: Array.from(new Set(this.warns)), log: this.log,
      retry: this.info.retry,
    };
    fs.writeFileSync(path.join(OUT, 'runs', `${this.project}__${slug(this.info.title)}.json`), JSON.stringify(rec, null, 1));
  }
}

// Обёртка для теста: создаёт бота, а в конце сохраняет протокол и валит тест, если были ошибки.
function play(test, title, body) {
  test(title, async ({ page }, testInfo) => {
    const bot = new Bot(page, testInfo, title);
    let err = null;
    try { await body(bot, page); } catch (e) { err = e.message.replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0]; }
    const status = err ? 'failed' : (bot.errors.length ? 'problems' : 'passed');
    bot.save(status, err);
    if (err) throw new Error(err);
    expect(bot.errors, 'Бот нашёл проблемы:\n' + bot.errors.join('\n')).toEqual([]);
  });
}

module.exports = { Bot, play, OUT };
