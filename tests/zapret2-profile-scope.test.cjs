const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { ModuleManager } = require(path.join(root, 'dist-electron', 'module-manager.js'));

// --- Профили каждого обхода — только свои -----------------------------------
// У «Обхода DPI» (Flowseal 1.10.4) и «Обход 2.0» (Flowseal 2.0.0) файлы
// профилей называются одинаково — general (ALT10).bat и т.д. Раньше поиск шёл
// по общей папке modules/bin, и «Обход 2.0» подхватывал батник от старого ядра
// (под winws.exe): запуск падал «Профиль general (ALT10).bat не удалось
// разобрать для запуска ядра». Это реальные профили из обоих релизов.

const V1_BAT = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'zapret1-general-alt10.bat'), 'utf8');
const V2_BAT = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'zapret2-general-alt10.bat'), 'utf8');

function manifest(overrides) {
  return {
    id: overrides.id,
    name: overrides.name || overrides.id,
    description: 'test module',
    enabled: false,
    executable: overrides.id === 'zapret2' ? './bin/zapret2/bin/winws2.exe' : './bin/winws.exe',
    args: [],
    status: 'stopped',
    category: 'dpi',
    icon: 'T',
    pid: null,
    log_file: `./logs/${overrides.id}.log`,
    working_dir: `./bin/${overrides.id}`,
    launch_mode: 'batch',
    ...(overrides.strategies ? { strategies: overrides.strategies } : {}),
    ...(overrides.strategy ? { strategy: overrides.strategy } : {}),
  };
}

// Как на машине пользователя: оба модуля установлены рядом, имена профилей
// совпадают. Ядра — пустышки с правильными именами: важно лишь их наличие.
function makeInstall(dir) {
  for (const id of ['zapret', 'zapret2']) {
    fs.mkdirSync(path.join(dir, 'bin', id, 'bin'), { recursive: true });
  }
  fs.writeFileSync(path.join(dir, 'bin', 'zapret', 'general (ALT10).bat'), V1_BAT);
  fs.writeFileSync(path.join(dir, 'bin', 'zapret2', 'general (ALT10).bat'), V2_BAT);
  fs.writeFileSync(path.join(dir, 'bin', 'zapret', 'bin', 'winws.exe'), 'fake');
  fs.writeFileSync(path.join(dir, 'bin', 'zapret2', 'bin', 'winws2.exe'), 'fake');
}

(async () => {
  // --- Сценарий пользователя: «Изменить» у профиля ------------------------
  // Выбор профиля в UI раньше перезаписывал путь на чужой батник — первый
  // попавшийся в общей папке.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-scope-'));
  try {
    makeInstall(temp);
    fs.writeFileSync(path.join(temp, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(temp, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));

    const manager = new ModuleManager(temp);
    manager.setProcessScanner(async () => []);
    await manager.init();
    await manager.setStrategy('zapret2', 'general (ALT10)');
    const chosen = manager['modules'].get('zapret2').strategies['general (ALT10)'];
    assert.ok(chosen.startsWith('./bin/zapret2/'), `выбранный профиль указывает на свой релиз, а не на чужой: ${chosen}`);

    // «Обход DPI» в той же установке тоже получает свой файл.
    await manager.setStrategy('zapret', 'general (ALT10)');
    const oldChosen = manager['modules'].get('zapret').strategies['general (ALT10)'];
    assert.ok(oldChosen.startsWith('./bin/zapret/'), `старый обход несёт свой профиль: ${oldChosen}`);

    // --- Испорченная запись прошлых версий самоизлечивается --------------
    const healDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-scope-heal-'));
    makeInstall(healDir);
    fs.writeFileSync(path.join(healDir, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(healDir, 'zapret2.module.json'), JSON.stringify(manifest({
      id: 'zapret2',
      name: 'Обход 2.0',
      strategy: 'general (ALT10)',
      strategies: { 'general (ALT10)': './bin/zapret/general (ALT10).bat' },
    }), null, 2));
    const healer = new ModuleManager(healDir);
    healer.setProcessScanner(async () => []);
    await healer.init();
    const resolved = await healer['resolveStrategyFile'](healer['modules'].get('zapret2'), 'general (ALT10)');
    assert.equal(resolved, path.join(healDir, 'bin', 'zapret2', 'general (ALT10).bat'), 'испорченный путь переписывается на свой профиль');
    const healed = JSON.parse(fs.readFileSync(path.join(healDir, 'zapret2.module.json'), 'utf8'));
    assert.ok(healed.strategies['general (ALT10)'].startsWith('./bin/zapret2/'), 'исправление сохранено в манифесте');
    fs.rmSync(healDir, { recursive: true, force: true });

    // --- Пересборка списка профилей видит только свои --------------------
    const refreshDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-scope-refresh-'));
    makeInstall(refreshDir);
    fs.writeFileSync(path.join(refreshDir, 'zapret.module.json'), JSON.stringify(manifest({ id: 'zapret', name: 'Обход DPI' }), null, 2));
    fs.writeFileSync(path.join(refreshDir, 'zapret2.module.json'), JSON.stringify(manifest({ id: 'zapret2', name: 'Обход 2.0' }), null, 2));
    const refresher = new ModuleManager(refreshDir);
    refresher.setProcessScanner(async () => []);
    await refresher.init();
    await refresher.refreshStrategies('zapret2');
    await refresher.refreshStrategies('zapret');
    assert.ok(refresher['modules'].get('zapret2').strategies['general (ALT10)'].startsWith('./bin/zapret2/'), 'refreshStrategies: zapret2 видит свои профили');
    assert.ok(refresher['modules'].get('zapret').strategies['general (ALT10)'].startsWith('./bin/zapret/'), 'refreshStrategies: zapret видит свои профили');
    fs.rmSync(refreshDir, { recursive: true, force: true });

    // --- Профиль проверяется по ядру --------------------------------------
    assert.equal(await manager['profileFitsModule'](manager['modules'].get('zapret2'), path.join(temp, 'bin', 'zapret', 'general (ALT10).bat')), false, 'v1-профиль не подходит ядру winws2');
    assert.equal(await manager['profileFitsModule'](manager['modules'].get('zapret2'), path.join(temp, 'bin', 'zapret2', 'general (ALT10).bat')), true, 'v2-профиль подходит ядру winws2');
    assert.equal(await manager['profileFitsModule'](manager['modules'].get('zapret'), path.join(temp, 'bin', 'zapret', 'general (ALT10).bat')), true, 'v1-профиль подходит ядру winws');
    assert.equal(await manager['profileFitsModule'](manager['modules'].get('zapret'), path.join(temp, 'bin', 'zapret2', 'general (ALT10).bat')), false, 'v2-профиль не подходит ядру winws');
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  console.log('Zapret2 profile scope checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
