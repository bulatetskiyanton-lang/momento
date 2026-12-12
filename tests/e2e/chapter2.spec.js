// Глава 2 (ноутбук): открывается по адресу с #2, как у тестеров по ссылке «скопировать».
const { test, expect } = require('@playwright/test');
const { play } = require('./bot');

const ACT = {
  doc: async (b, p) => {
    await b.hintTo('Файли');
    await b.step('Прочитал записку врача', async () => { await b.app('Файли'); await b.tap('Записка лікаря.txt'); await expect(p.locator('#wb .card').first()).toBeVisible(); });
  },
  lk: async (b, p) => {
    await b.step('Открыл закрытую папку «ДЛЯ МЕНЕ»', async () => { await b.app('Файли'); await b.tap('ДЛЯ МЕНЕ'); await expect(p.locator('#pad')).toBeVisible(); });
  },
  bpm: async (b, p) => {
    await b.step('Нашёл темп в «Студії», проект «Дахи»', async () => { await b.app('Студія'); await b.tap('Дахи'); await expect(b.inWin('92')).toBeVisible(); });
    await b.step('Ввёл неверный темп', async () => {
      await b.app('Файли'); await b.tap('ДЛЯ МЕНЕ');
      await p.locator('#bpmIn').fill('91'); await p.locator('#bpmIn').press('Enter');
      await expect(p.locator('#wb .err')).not.toBeEmpty();
    });
    await b.step('Ввёл темп 92, папка открылась', async () => {
      await p.locator('#bpmIn').fill('92'); await p.locator('#bpmIn').press('Enter');
      await expect(b.inWin('що приймати')).toBeVisible();
    });
  },
  n1: async (b, p) => {
    await b.step('Заметка «що приймати»: ползунок на ночную версию', async () => {
      if (!(await b.inWin('що приймати').isVisible().catch(() => false))) { await b.app('Файли'); await b.tap('ДЛЯ МЕНЕ'); }
      await b.tap('що приймати');
      await p.locator('#wb .vends button').first().click();
      await expect(p.locator('#wb .cut')).toBeVisible();
    });
  },
  fl: async (b, p) => {
    await b.step('Вспышка памяти на ноутбуке', async () => { await b.dragFlash(); });
    await b.step('Вернулся из вспышки', async () => { await p.locator('#flashOk').click(); await expect(p.locator('#flash')).toBeHidden({ timeout: 5000 }); });
  },
  n4: async (b, p) => {
    await b.step('Заметка «якщо стане страшно»: ночная версия', async () => {
      await b.app('Файли'); await b.tap('ДЛЯ МЕНЕ'); await b.tap('якщо стане страшно');
      await p.locator('#wb .vends button').first().click();
      await expect(p.locator('#wb .cut')).toBeVisible();
    });
  },
  nm: async (b, p) => {
    await b.hintTo('Пошук');
    await b.step('Поиск по ноутбуку: «немо»', async () => {
      await b.app('Пошук'); await p.locator('#q').fill('немо');
      await expect(b.inWin('Контактів з ім’ям')).toBeVisible();
    });
  },
  ans: async (b, p) => {
    await b.hintTo('Чати');
    await b.step('Ответил Соне «хто такий немо?»', async () => {
      await b.app('Чати');
      await p.locator('#wb .row', { hasText: 'Соня' }).first().click();
      await p.locator('#wb .choices button', { hasText: 'хто такий немо' }).click();
      await expect(p.locator('#end')).toBeVisible({ timeout: 20000 });
    });
  },
};

play(test, 'Глава 2 на ноутбуке: полное прохождение', async (b, p) => {
  await b.step('Открыл ссылку на вторую главу', async () => { await p.goto('/#2'); await expect(p.locator('#bridge')).toBeVisible(); });
  await b.step('«Відкрити ноутбук тут», загрузка', async () => { await p.locator('#bridgeBtn').click(); await expect(p.locator('#boot')).toBeVisible(); });
  await b.step('Пропустил загрузку', async () => { await p.locator('#bootSkip').click(); await expect(p.locator('#llock')).toBeVisible(); });
  await b.step('Неверный пароль', async () => { await p.locator('#lpw').fill('київ'); await p.locator('#lpw').press('Enter'); await expect(p.locator('#lerr')).not.toBeEmpty(); });
  await b.step('Пароль «Солом’янка»', async () => { await p.locator('#lpw').fill('Солом’янка'); await p.locator('#lpw').press('Enter'); await expect(p.locator('#home:visible, #rot:visible')).toHaveCount(1); });
  // На телефоне игра просит повернуть его набок. Айфон-бот поворачивает, андроид-бот жмёт «Грати вертикально».
  if (await p.locator('#rot').isVisible().catch(() => false)) {
    await b.step('Экран «Поверни телефон набік»', async () => { await expect(p.locator('#rot h2')).toBeVisible(); });
    if (b.project === 'iphone') {
      await b.step('Повернул телефон набок: открылся ноутбук', async () => {
        const v = p.viewportSize(); await p.setViewportSize({ width: v.height, height: v.width });
        await expect(p.locator('#home.laptop')).toBeVisible();
      });
    } else {
      await b.step('Нажал «Грати вертикально»', async () => { await p.locator('#rotNo').click(); await expect(p.locator('#home.laptop')).toBeVisible(); });
    }
  }
  await b.step('Ноутбук открыт, подсказка из главы 2', async () => {
    await expect(p.locator('#home.laptop')).toBeVisible();
    await expect.poll(() => b.stepId()).toBe('doc');
    await expect(p.locator('#toasts .toast')).toHaveCount(0);
  });

  for (let guard = 0; guard < 30; guard++) {
    if (await p.locator('#end').isVisible()) break;
    const id = await b.stepId();
    if (ACT[id]) {
      await ACT[id](b, p);
      if (await p.locator('#end').isVisible()) break;
      if (id !== 'fl') await b.goHome();
      await b.waitStepNot(id, 30000);
    } else if (/^(w|w2)$/.test(id)) {
      await b.waitStepNot(id, 30000);
    } else {
      throw new Error(`Бот не знает, что делать на шаге «${id}». Допиши действие в tests/e2e/chapter2.spec.js`);
    }
  }
  await b.step('Конец главы 2', async () => { await expect(p.locator('#end')).toBeVisible(); await expect(p.locator('#endTime')).not.toBeEmpty(); });
});
