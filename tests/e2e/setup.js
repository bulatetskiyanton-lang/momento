// Перед запуском: чистим старый отчёт.
const fs = require('fs');
const path = require('path');
module.exports = async () => {
  const out = path.join(__dirname, '..', 'qa-out');
  fs.rmSync(path.join(out, 'runs'), { recursive: true, force: true });
  fs.rmSync(path.join(out, 'shots'), { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'runs'), { recursive: true });
};
