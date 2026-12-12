// После запуска: собираем все протоколы бота в один отчёт qa-out/report.json
// и короткую сводку qa-out/summary.md (её показывает GitHub на странице запуска).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const NAMES = { static: 'Файлы', iphone: 'Айфон (Сафари)', android: 'Андроид (Хром)', laptop: 'Ноутбук', 'laptop-small': 'Маленький ноутбук' };

module.exports = async () => {
  const out = path.join(__dirname, '..', 'qa-out');
  const dir = path.join(out, 'runs');
  const runs = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
  const order = ['static', 'iphone', 'android', 'laptop', 'laptop-small'];
  runs.sort((a, b) => order.indexOf(a.project) - order.indexOf(b.project) || a.title.localeCompare(b.title));
  let commit = '', msg = '';
  try { commit = execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim(); msg = execSync('git log -1 --pretty=%s', { cwd: __dirname }).toString().trim(); } catch (e) {}
  const failed = runs.filter(r => r.status !== 'passed');
  const report = {
    time: new Date().toISOString(), commit, message: msg,
    run: process.env.GITHUB_RUN_ID ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    ok: failed.length === 0 && runs.length > 0, total: runs.length, failed: failed.length,
    warns: runs.reduce((n, r) => n + r.warns.length, 0), runs, names: NAMES,
  };
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
  const md = [`## ${report.ok ? '✅ Всё прошло' : '❌ Есть проблемы'}: ${runs.length - failed.length} из ${runs.length}`, ''];
  for (const r of runs) {
    md.push(`- ${r.status === 'passed' ? '✅' : '❌'} ${NAMES[r.project] || r.project}: ${r.title}`);
    if (r.error) md.push(`  - сломалось: ${r.error}`);
    r.errors.forEach(e => md.push(`  - ${e}`));
  }
  const w = runs.flatMap(r => r.warns.map(x => `${NAMES[r.project] || r.project}: ${x}`));
  if (w.length) { md.push('', '### Предупреждения'); [...new Set(w)].slice(0, 30).forEach(x => md.push(`- ${x}`)); }
  fs.writeFileSync(path.join(out, 'summary.md'), md.join('\n') + '\n');
  console.log(md.join('\n'));
};
