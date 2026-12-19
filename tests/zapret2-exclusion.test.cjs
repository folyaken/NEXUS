const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { ModuleManager } = require(path.join(root, 'dist-electron', 'module-manager.js'));

// --- Взаимоисключение «Обход DPI» и «Обход 2.0» -------------------------------
// Оба модуля перехватывают трафик через общий драйвер WinDivert: вместе они
// конфликтуют, поэтому включение одного обязано останавливать второй — в том
// числе когда второй запущен не через NEXUS (процесс обнаруживается по имени ядра).

function isolatedManager(dir, pidsByImage = {}) {
  const manager = new ModuleManager(dir);
  manager.setProcessScanner(async (image) => pidsByImage[image] ?? []);
  return manager;
}

function manifest(overrides) {
  return {
    id: overrides.id,
    name: overrides.name || overrides.id,
    description: 'test module',
    enabled: true,
    executable: process.execPath,
    args: [],
    status: 'running',
    category: 'dpi',
    icon: 'T',
    pid: null,
    log_file: `./logs/${overrides.id}.log`,
  };
}

// Несуществующие PID: killTree глотает «процесс уже завершён», реальные
// процессы не затрагиваются. Имена ядер зависят от платформы (winws/winws.exe).
const FAKE_WINWS_PID = 4012345;
const FAKE_WINWS2_PID = 4012346;
const WINWS_IMAGES = { 'winws.exe': [FAKE_WINWS_PID], winws: [FAKE_WINWS_PID] };
const WINWS2_IMAGES = { 'winws2.exe': [FAKE_WINWS2_PID], winws2: [FAKE_WINWS2_PID] };

(async () => {
  // --- Схема взаимоисключения в коде ----------------------------------------
  const managerSource = fs.readFileSync(path.join(root, 'src', 'main', 'module-manager.ts'), 'utf8');
  assert.match(managerSource, /EXCLUSIVE_SIBLING[^}]*zapret: 'zapret2'/, 'zapret должен останавливать zapret2');
  assert.match(managerSource, /EXCLUSIVE_SIBLING[^}]*zapret2: 'zapret'/, 'zapret2 должен останавливать zapret');
  assert.match(managerSource, /await this\.stopExclusiveSibling\(id\)/, 'start() обязан останавливать второй обход');
  assert.match(managerSource, /zapret2: process\.platform === 'win32' \? 'winws2\.exe' : 'winws2'/, 'worker zapret2 — winws2.exe');

  // --- Обход 2.0 останавливает работающий «Обход DPI» ----------------------
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-exclusion-'));
  try {
    fs.writeFileSync(path.join(temp, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(temp, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));

    const manager = isolatedManager(temp, WINWS_IMAGES);
    await manager.init();

    await manager['stopExclusiveSibling']('zapret2');
    const after = manager.list().find((item) => item.id === 'zapret');
    const logs = manager.getLogs('zapret2').map((entry) => entry.message).join('\n');
    assert.match(logs, /одновременно работает только один обход DPI/, 'причина остановки записана в журнал');
    assert.match(manager.getLogs('zapret').map((entry) => entry.message).join('\n'), /Модуль остановлен/, 'старый обход действительно остановлен');
    assert.equal(JSON.parse(fs.readFileSync(path.join(temp, 'zapret.module.json'), 'utf8')).enabled, false,
      'остановленный сосед снимается с автозапуска — иначе после перезагрузки поднялись бы оба');

    // --- Обратное направление: «Обход DPI» останавливает «Обход 2.0» --------
    const reverseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-exclusion-reverse-'));
    fs.writeFileSync(path.join(reverseDir, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(reverseDir, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));
    const reverse = isolatedManager(reverseDir, WINWS2_IMAGES);
    await reverse.init();

    await reverse['stopExclusiveSibling']('zapret');
    const reverseState = reverse.list().find((item) => item.id === 'zapret2');
    assert.match(reverse.getLogs('zapret2').map((entry) => entry.message).join('\n'), /Модуль остановлен/, 'новый обход действительно остановлен');
    assert.equal(JSON.parse(fs.readFileSync(path.join(reverseDir, 'zapret2.module.json'), 'utf8')).enabled, false,
      'в обратном направлении отметка тоже снимается');
    fs.rmSync(reverseDir, { recursive: true, force: true });

    // --- Нечего останавливать — ничего не происходит ------------------------
    const idleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-exclusion-idle-'));
    fs.writeFileSync(path.join(idleDir, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(idleDir, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));
    const idle = isolatedManager(idleDir, {});
    await idle.init();

    await idle['stopExclusiveSibling']('zapret2');
    const idleLogs = idle.getLogs('zapret2').map((entry) => entry.message).join('\n');
    assert.ok(!idleLogs.includes('одновременно работает только один обход DPI'), 'без работающего соседа остановки нет');
    assert.equal(JSON.parse(fs.readFileSync(path.join(idleDir, 'zapret.module.json'), 'utf8')).enabled, false,
      'отметка неработающего соседа снимается молча: он не должен подняться после перезагрузки');
    fs.rmSync(idleDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  console.log('Zapret2 exclusion checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
