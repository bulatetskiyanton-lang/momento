// Проверки без браузера: собрана ли игра из исходника, все ли звуки и картинки на месте, цел ли перевод.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { execFileSync } = require('child_process');
const { OUT } = require('./bot');

const ROOT = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('Проверки файлов: сборка, звуки, перевод', async ({}, testInfo) => {
  const errors = [], warns = [], log = [];
  const ok = (label, good, msg, soft) => { log.push({ label, ok: good || !!soft }); if (!good) (soft ? warns : errors).push(msg || label); };

  // 1. public/index.html собран из src, а не правлен руками
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mom-'));
  for (const f of ['index.ru.html', 'uk.tsv', 'build_uk.py']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(tmp, f));
  let built = '';
  try { execFileSync('python3', ['build_uk.py'], { cwd: tmp, stdio: 'pipe' }); built = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8'); } catch (e) { ok('Сборка запускается', false, 'Скрипт сборки упал: ' + String(e.stderr || e.message).slice(0, 300)); }
  if (built) ok('Игра на сайте совпадает со сборкой из исходника', built === read('public/index.html'), 'public/index.html не совпадает со сборкой: кто-то правил его руками или забыл пересобрать (python3 build_uk.py)');

  const html = read('public/index.html');
  // 2. код игры без синтаксических ошибок
  const js = html.split('<script>')[1].split('</script>')[0];
  try { new vm.Script(js); ok('Код игры без синтаксических ошибок', true); } catch (e) { ok('Код игры без синтаксических ошибок', false, 'Синтаксическая ошибка в коде игры: ' + e.message); }

  // 3. звуки, на которые ссылается игра, существуют
  const voices = new Set(html.match(/'(?:timur|sonya|mama|granit|news|brand|guest|sfx|clone)_[a-z0-9_]+'(?!\s*\+)/g) || []);
  const missV = [...voices].map(s => s.slice(1, -1)).filter(id => !fs.existsSync(path.join(ROOT, 'public/audio/voice', id + '.mp3')));
  ok('Все голосовые на месте', !missV.length, 'Нет голосовых: ' + missV.join(', '), true);
  const mus = new Set((html.match(/'m:[a-z0-9_]+'/g) || []).map(s => s.slice(3, -1)).concat((html.match(/audio\/mus\/[a-z0-9_]+\.mp3/g) || []).map(s => s.split('/').pop().slice(0, -4))));
  const missM = [...mus].filter(id => !fs.existsSync(path.join(ROOT, 'public/audio/mus', id + '.mp3')));
  ok('Вся музыка на месте', !missM.length, 'Нет музыки: ' + missM.join(', '));
  const imgs = new Set(html.match(/'[a-z0-9_]+\.(?:jpg|png|mp3)'/g) || []);
  const missI = [...imgs].map(s => s.slice(1, -1)).filter(f => !fs.existsSync(path.join(ROOT, 'public', f)));
  ok('Картинки и джингл на месте', !missI.length, 'Нет файлов: ' + missI.join(', '));

  // 4. озвучка: реплики и голоса согласованы
  const lines = JSON.parse(read('voices/lines.json')), cast = JSON.parse(read('voices/cast.json'));
  const badCast = lines.filter(l => !l.sfx && !cast[l.voice]).map(l => l.id);
  ok('У каждой реплики есть голос', !badCast.length, 'Реплики без голоса в cast.json: ' + badCast.join(', '));
  const notVoiced = lines.filter(l => !fs.existsSync(path.join(ROOT, 'public/audio/voice', l.id + '.mp3'))).map(l => l.id);
  ok('Все реплики озвучены', !notVoiced.length, 'Ещё не озвучены: ' + notVoiced.join(', '), true);

  // 5. таблица перевода
  const tsv = read('src/uk.tsv').split('\n').filter(x => x.trim());
  const broken = tsv.map((l, i) => [i + 1, l]).filter(([, l]) => l.split('\t').length !== 2).map(([i]) => i);
  ok('Строки перевода целые', !broken.length, 'В uk.tsv сломаны строки (нужен ровно один Tab): ' + broken.slice(0, 10).join(', '));
  const seen = {}, dup = [];
  tsv.forEach(l => { const [k, v] = l.split('\t'); if (k in seen && seen[k] !== v) dup.push(k); seen[k] = v; });
  ok('Нет противоречивых переводов', !dup.length, 'Одна строка переведена по-разному: ' + dup.slice(0, 5).join(' | '), true);

  ok('Есть прохождение для тестеров', fs.existsSync(path.join(ROOT, 'public/help.html')), 'Нет public/help.html');

  fs.mkdirSync(path.join(OUT, 'runs'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'runs', 'static__files.json'), JSON.stringify({
    project: 'static', title: 'Проверки файлов: сборка, звуки, перевод', test: testInfo.title,
    status: errors.length ? 'problems' : 'passed', errors, warns, log, ms: 0,
  }, null, 1));
  expect(errors, errors.join('\n')).toEqual([]);
});
