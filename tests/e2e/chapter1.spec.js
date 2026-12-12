// Глава 1 целиком на телефоне: бот идёт по подсказкам и жмёт всё, как живой тестер.
const { test, expect } = require('@playwright/test');
const { play } = require('./bot');

// Что делать на каждом шаге игры. Ключ — id шага (data-step у строки «Що далі»).
// Новый шаг в игре → добавь сюда действие, иначе бот остановится и напишет, на каком шаге застрял.
const ACT = {
  p1: async (b, p) => {
    await b.hintTo('Повідомлення');
    await b.step('Открыл чат с Соней', async () => {
      await b.app('Повідомлення');
      await p.locator('#wb .row', { hasText: 'Соня' }).first().click();
      await expect(p.locator('#wb .msgs')).toBeVisible();
    });
    await b.step('Ответил Соне', async () => {
      await p.locator('#wb .choices button').first().click();
      await expect(p.locator('#wb .choices')).toHaveCount(0, { timeout: 5000 });
    });
  },
  p2: async (b, p) => {
    await b.hintTo('Кліпи');
    await b.step('Открыл «Кліпи», началась реклама', async () => {
      await b.goHome();
      await b.icon('Кліпи').click();
      await expect(p.locator('#ad')).toBeVisible();
    });
    await b.step('Досмотрел и закрыл рекламу', async () => {
      if (await p.locator('#adSkip').isVisible()) await p.locator('#adSkip').click();
      await p.locator('#adOk').click({ timeout: 30000 });
      await expect(p.locator('.feed')).toBeVisible();
    });
  },
  p3: async (b, p) => {
    await b.step('Пролистал ленту до мема', async () => {
      if (!(await p.locator('.feed').isVisible())) { await b.app('Кліпи'); }
      const n = await p.locator('.clip').count();
      for (let i = 1; i < n; i++) { await p.evaluate(i => { const f = document.querySelector('.feed'); f.scrollTop = i * f.clientHeight; }, i); await p.waitForTimeout(120); }
      await p.locator('.clip .cmpv').scrollIntoViewIfNeeded();
    });
    await b.step('Открыл комментарии под мемом', async () => {
      await p.locator('.clip .cmpv').click();
      await expect(p.locator('#wb .cm').first()).toBeVisible();
    });
  },
  p3b: async (b, p) => {
    await b.hintTo('Канал');
    await b.step('Открыл свой канал, выпуск «по кроках»', async () => {
      await b.app('Канал');
      await b.tap('Розбираю свій батл по кроках');
      await expect(p.locator('#wb .stc').first()).toBeVisible();
    });
    await b.step('Нажал шаг не по порядку (ошибка)', async () => {
      await p.locator('#wb .stc', { hasText: 'Завис' }).click();
      await expect(p.locator('#wb .stc.ok')).toHaveCount(0);
    });
    await b.step('Расставил шаги батла по порядку', async () => {
      for (const t of ['Вийшов у коло', 'Пообіцяв його поховати', 'Завис', 'Спитав «шо по біту»']) {
        await p.locator('#wb .stc', { hasText: t }).click();
        await p.waitForTimeout(150);
      }
      await expect(p.locator('#wb .stc.ok')).toHaveCount(4);
    });
    await b.step('Провёл пальцем по вспышке памяти', async () => { await b.dragFlash(); });
    await b.step('Вернулся из вспышки', async () => {
      await p.locator('#flashOk').click();
      await expect(p.locator('#flash')).toBeHidden({ timeout: 5000 });
    });
  },
  pv: async (b, p) => {
    await b.step('Соседи пишут про голосовое', async () => {
      await expect.poll(() => p.evaluate(() => document.querySelector('#home .ic[aria-label="Повідомлення"] .dot') !== null), { timeout: 12000 }).toBe(true);
    });
    await b.hintTo('Повідомлення');
    await b.step('Открыл чат «Мама», нажал «Це мій голос?»', async () => {
      await b.app('Повідомлення');
      await p.locator('#wb .row', { hasText: 'Мама' }).first().click();
      await b.tap('Це мій голос?');
      await expect(p.locator('#wb .hlw').first()).toBeVisible();
    });
    await b.step('Выбрал неверный ответ', async () => {
      await p.locator('#wb .choices button', { hasText: 'Голос гучніший' }).click();
      await expect(b.inWin('Глянь на виділені слова')).toBeVisible();
    });
    await b.step('Нашёл подделку по ударению «біта»', async () => {
      await p.locator('#wb .choices button', { hasText: 'Наголос у слові' }).click();
      await expect(b.inWin('Це не ти')).toBeVisible();
    });
  },
  p4: async (b, p) => {
    await b.hintTo('GetTag');
    await b.step('Посмотрел GetTag', async () => { await b.app('GetTag'); await expect(p.locator('#wb .cm').first()).toBeVisible(); });
  },
  p5: async (b, p) => {
    await b.hintTo('Нотатки');
    await b.step('Открыл заметку «Рейтинг шаурми»', async () => { await b.app('Нотатки'); await b.tap('Рейтинг шаурми'); });
    await b.step('Открыл карту, точку «Шаурма біля студії»', async () => {
      await b.tap('Показати ці місця на карті');
      await p.locator('#wb .pin[aria-label="Шаурма біля студії"]').click();
    });
    await b.step('Открыл отзывы в браузере', async () => { await b.tap('Відкрити відгуки в браузері'); await expect(b.inWin('Друга кому?')).toBeVisible(); });
  },
  p6: async (b, p) => {
    await b.hintTo('Галерея');
    await b.step('Открыл закрытый альбом', async () => { await b.app('Галерея'); await b.tap('Приховане'); await expect(p.locator('#alb')).toBeVisible(); });
    await b.step('Ввёл неверный код', async () => {
      await p.locator('#alb').fill('1111'); await p.locator('#alb').press('Enter');
      await expect(p.locator('#wb .err')).not.toBeEmpty();
    });
    await b.step('Ввёл код 2015', async () => {
      await p.locator('#alb').fill('2015'); await p.locator('#alb').press('Enter');
      await expect(b.inWin('не показувати соні')).toBeVisible();
    });
  },
  p7: async (b, p) => {
    await b.hintTo('Вжух');
    await b.step('Открыл «Вжух»: рассылка и последняя поездка', async () => {
      await b.app('Вжух');
      await expect(b.inWin('Персональна розсилка')).toBeVisible();
      await expect(b.inWin('23:41')).toBeVisible();
    });
  },
};

// Заглянуть во всё, что не обязательно по сюжету: живой тестер тоже так делает.
async function explore(b, p) {
  for (const a of ['Диктофон', 'Календар', 'Карти', 'Браузер']) {
    await b.step(`Заглянул в «${a}»`, async () => { await b.app(a); });
  }
  await b.step('Зашёл к Жабке и дал ей имя', async () => {
    await b.app('Повідомлення');
    await p.locator('#wb .row', { hasText: 'Жабка' }).first().click();
    await p.locator('#zin').fill('Квака');
    await p.locator('#zin').press('Enter');
    await expect(b.inWin('Квака')).toBeVisible();
  });
  await b.step('Поискал в браузере «шо по біту»', async () => {
    await b.app('Браузер');
    await p.locator('#url').fill('шо по біту');
    await p.locator('#url').press('Enter');
    await expect(p.locator('#wb')).toContainText('2015');
  });
  await b.goHome();
}

play(test, 'Глава 1 на телефоне: полное прохождение', async (b, p) => {
  await b.step('Открыл игру', async () => { await p.goto('/'); await expect(p.locator('#startBtn')).toBeVisible(); });
  await b.step('Нажал «Почати»', async () => { await p.locator('#startBtn').click(); await expect(p.locator('#bag')).toBeVisible(); });
  await b.step('Опись вещей, включил телефон', async () => { await p.locator('#bagBtn').click(); await expect(p.locator('#home')).toBeVisible(); });

  let explored = false;
  for (let guard = 0; guard < 30; guard++) {
    if (await p.locator('#end1').isVisible()) break;
    const id = await b.stepId();
    if (id === 'p4' && !explored) { explored = true; await explore(b, p); continue; }
    if (ACT[id]) {
      await ACT[id](b, p);
      await b.goHome();
      await b.waitStepNot(id);
    } else if (/^p[89]$/.test(id)) {
      await b.step('Жду сообщений Сони и Н.', async () => { await expect(p.locator('#end1')).toBeVisible({ timeout: 45000 }); });
    } else {
      throw new Error(`Бот не знает, что делать на шаге «${id}». Допиши действие в tests/e2e/chapter1.spec.js`);
    }
  }
  await b.step('Конец главы 1', async () => {
    await expect(p.locator('#end1')).toBeVisible();
    await expect(p.locator('#e1Time')).not.toBeEmpty();
    await p.locator('#end1 .fbT').fill('Тест бота: всё пройдено');
  });
});

play(test, 'Глава 1: сохранение и «Продовжити» после перезагрузки', async (b, p) => {
  await b.step('Начал игру', async () => {
    await p.goto('/'); await p.locator('#startBtn').click(); await p.locator('#bagBtn').click();
    await expect(p.locator('#home')).toBeVisible();
  });
  await ACT.p1(b, p);
  await b.goHome();
  await b.waitStepNot('p1');
  await b.step('Перезагрузил страницу', async () => {
    await p.waitForTimeout(1500);
    await p.reload();
    await expect(p.locator('#contBtn')).toBeVisible();
  });
  await b.step('Нажал «Продовжити», прогресс на месте', async () => {
    await p.locator('#contBtn').click();
    await expect(p.locator('#home')).toBeVisible();
    await expect.poll(() => b.stepId()).toBe('p2');
  });
});
