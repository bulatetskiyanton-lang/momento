// Бот-тестер «Пам’ятай». Запуск: cd tests && npx playwright test
// На GitHub запускается сам после каждой отправки в main (.github/workflows/e2e.yml).
const { defineConfig, devices } = require('@playwright/test');
const path = require('path');

const local = process.env.LOCAL_CHROME; // в песочнице Claude: путь к Chrome, WebKit там нет
const launch = local ? { executablePath: local } : {};

module.exports = defineConfig({
  testDir: './e2e',
  outputDir: './qa-out/pw',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : 2,
  reporter: [['list'], ['html', { outputFolder: 'qa-out/html', open: 'never' }]],
  globalSetup: require.resolve('./e2e/setup.js'),
  globalTeardown: require.resolve('./e2e/teardown.js'),
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: launch,
  },
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1',
    cwd: path.join(__dirname, '..', 'public'),
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'static', testMatch: /static\.spec\.js/ },
    // Айфон: движок WebKit = тот же, что в Сафари
    { name: 'iphone', testIgnore: /static\.spec\.js/, use: { ...devices['iPhone 15 Pro Max'] } },
    { name: 'android', testIgnore: /static\.spec\.js/, use: { ...devices['Pixel 7'] } },
    { name: 'laptop', testMatch: /chapter2\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // типичный ноутбук 1366×768 минус панели браузера
    { name: 'laptop-small', testMatch: /chapter2\.spec\.js/, use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 657 } } },
  ],
});
