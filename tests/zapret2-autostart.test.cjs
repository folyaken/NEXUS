const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { ModuleManager } = require(path.join(root, 'dist-electron', 'module-manager.js'));

// --- Автозапуск пары обходов -------------------------------------------------
// Включённый обход обязан подниматься после перезагрузки, а не случайный из
// двух: при запуске одного второй снимается с автозапуска, а «двойная» отметка,
// оставшаяся от прошлых версий, разрешается в пользу последнего включённого.

function manifest(overrides) {
  return {
    id: overrides.id,
    name: overrides.name || overrides.id,
    description: 'test module',
    enabled: overrides.enabled ?? true,
    executable: process.execPath,
    args: [],
    status: 'stopped',
    category: 'dpi',
    icon: 'T',
    pid: null,
    log_file: `./logs/${overrides.id}.log`,
  };
}

(async () => {
  const managerSource = fs.readFileSync(path.join(root, 'src', 'main', 'module-manager.ts'), 'utf8');
  assert.match(managerSource, /stop\(siblingId, \{ forget: true \}\)/, 'сосед снимается с автозапуска при запуске обхода');
  const startEnabledBody = managerSource.slice(
    managerSource.indexOf('async startEnabled'),
    managerSource.indexOf('async setStrategy'),
  );
  assert.match(startEnabledBody, /await this\.resolveExclusiveEnabledConflict\(\)/, 'автозапуск разрешает двойное включение до старта модулей');

  // --- Двойная отметка: побеждает последний включённый -----------------------
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-autostart-'));
  try {
    const zapretPath = path.join(temp, 'zapret.module.json');
    const zapret2Path = path.join(temp, 'zapret2.module.json');
    fs.writeFileSync(zapretPath, JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(zapret2Path, JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));
    // «Обход DPI» включали последним — его метка времени новее.
    const older = new Date('2026-01-01T10:00:00Z');
    const newer = new Date('2026-01-01T12:00:00Z');
    fs.utimesSync(zapret2Path, older, older);
    fs.utimesSync(zapretPath, newer, newer);

    const manager = new ModuleManager(temp);
    manager.setProcessScanner(async () => []);
    await manager.init();
    await manager['resolveExclusiveEnabledConflict']();

    assert.equal(manager['modules'].get('zapret').enabled, true, 'последний включённый обход остаётся включённым');
    assert.equal(manager['modules'].get('zapret2').enabled, false, 'второй обход снимается с автозапуска');
    const persisted = JSON.parse(fs.readFileSync(zapret2Path, 'utf8'));
    assert.equal(persisted.enabled, false, 'снятие отметки сохраняется в манифесте');
    assert.match(manager.getLogs('zapret2').map((entry) => entry.message).join('\n'), /включался последним/, 'решение записано в журнал');

    // --- Включён только один — ничего не меняется --------------------------
    const soloDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-autostart-solo-'));
    fs.writeFileSync(path.join(soloDir, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI', enabled: true }), null, 2));
    fs.writeFileSync(path.join(soloDir, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0', enabled: false }), null, 2));
    const solo = new ModuleManager(soloDir);
    solo.setProcessScanner(async () => []);
    await solo.init();
    await solo['resolveExclusiveEnabledConflict']();
    assert.equal(solo['modules'].get('zapret').enabled, true, 'включённый обход не трогается');
    assert.equal(solo['modules'].get('zapret2').enabled, false, 'выключенный обход остаётся выключенным');
    fs.rmSync(soloDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  console.log('Zapret2 autostart checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
