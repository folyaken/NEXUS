const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { ModuleManager } = require(path.join(root, 'dist-electron', 'module-manager.js'));
const { GithubUpdater } = require(path.join(root, 'dist-electron', 'github-updater.js'));

// --- Полный цикл установки «Обход 2.0» без сети --------------------------------
// Релиз Flowseal 2.0.0 упакован с верхней папкой «zapret-discord-youtube-2.0.0»
// и несёт новое ядро winws2.exe плюс папки lua/ и lists/: установка обязана
// развернуть ВСЮ раскладку — без lua-стратегий ядро не запустится.
const fixture = path.join(__dirname, 'fixtures', 'zapret2-release-sim.zip');

(async () => {
  const modulesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-install-'));
  fs.cpSync(path.join(root, 'modules'), modulesDir, { recursive: true });
  const manager = new ModuleManager(modulesDir);
  await manager.init();
  const updater = new GithubUpdater(modulesDir, manager, () => false);

  // Установка вызывается напрямую: приватность в собранном JS не проверяется.
  const executable = await updater['installZapretEngine']('zapret2', 'winws2.exe', fixture, '2.0.0');
  await manager.reload();

  const zapret2 = manager.list().find((item) => item.id === 'zapret2');
  assert.ok(zapret2, 'манифест zapret2 на месте');
  assert.equal(zapret2.name, 'Обход 2.0', 'человеческое имя модуля');

  // Релиз развёрнут без верхней папки: ядро лежит в bin/zapret2/bin.
  assert.equal(zapret2.executable, './bin/zapret2/bin/winws2.exe', `исполняемый файл без верхней папки, получено: ${zapret2.executable}`);
  const executablePath = path.resolve(modulesDir, zapret2.executable.replace(/^\.\//, ''));
  assert.equal(fs.existsSync(executablePath), true, 'winws2.exe пережил установку');
  assert.equal(executable.replace(/\\/g, '/').endsWith('bin/zapret2/bin/winws2.exe'), true, 'возвращённый путь совпадает с манифестом');

  // Lua-стратегии и списки на месте: без них winws2 завершится сразу после старта.
  const releaseRoot = path.join(modulesDir, 'bin', 'zapret2');
  assert.equal(fs.existsSync(path.join(releaseRoot, 'lua', 'blobs.lua')), true, 'lua/blobs.lua развёрнут');
  assert.equal(fs.existsSync(path.join(releaseRoot, 'lua', 'zapret-antidpi.lua')), true, 'lua/zapret-antidpi.lua развёрнут');
  assert.equal(fs.existsSync(path.join(releaseRoot, 'lists', 'list-general.txt')), true, 'списки развёрнуты');

  // Профили запуска существуют на диске, служебный service.bat не в списке.
  const strategies = zapret2.strategies ?? {};
  const names = Object.keys(strategies);
  assert.ok(names.includes('general (ALT10)'), 'профиль по умолчанию найден');
  assert.ok(names.includes('general (ALT12)'), 'профиль general (ALT12) найден');
  assert.ok(!names.some((name) => /^service$/i.test(name)), 'служебные скрипты не попадают в профили');
  for (const value of Object.values(strategies)) {
    const filePath = path.resolve(modulesDir, value.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(filePath), true, `профиль существует: ${value}`);
  }
  assert.equal(zapret2.launch_mode, 'batch', 'режим запуска — через профиль');
  assert.equal(zapret2.strategy, 'general (ALT10)', 'профиль по умолчанию выбран');

  // Аргументы-заглушки соответствуют синтаксису zapret2 (wf-tcp-out, не wf-tcp).
  assert.ok(zapret2.args.includes('--wf-tcp-out=80,443'), 'аргументы-заглушки в синтаксисе zapret2');

  // Версия установки фиксируется, модуль считается готовым.
  assert.equal(zapret2.installed_version, '2.0.0', 'версия установки записана в манифест');
  assert.equal(updater['moduleReady']('zapret2'), true, 'после установки модуль готов');

  // Старая линия не задета: установка 2.0.0 живёт в отдельной папке.
  assert.equal(zapret2.working_dir, './bin/zapret2', 'рабочая папка — bin/zapret2');

  fs.rmSync(modulesDir, { recursive: true, force: true });
  console.log('Zapret2 install cycle checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
