const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { syncBundledManifest, isStubManifest } = require(path.join(root, 'dist-electron', 'manifest-heal.js'));
const main = require('node:fs').readFileSync(path.join(root, 'src', 'main', 'main.ts'), 'utf8');

// --- Определение огрызка -----------------------------------------------------
assert.equal(isStubManifest({ id: 'zapret', name: 'zapret' }), true, 'name = id — огрызок');
assert.equal(isStubManifest({ id: 'zapret' }), true, 'имени нет — огрызок');
assert.equal(isStubManifest({ id: 'zapret', name: 'Обход DPI' }), false, 'человеческое имя — не огрызок');

// --- Лечение огрызка ---------------------------------------------------------
const stub = {
  id: 'zapret', name: 'zapret', category: 'other',
  installed_version: '1.10.3', enabled: true, executable: './bin/stale.exe',
};
const bundled = {
  id: 'zapret', name: 'Обход DPI', category: 'dpi',
  description: 'Открывает YouTube и Discord.', icon: '🛡️',
  executable: './bin/winws.exe', args: ['--wf-tcp=80,443'], enabled: false,
};
const healed = syncBundledManifest(stub, bundled);
assert.ok(healed, 'огрызок обновляется');
assert.equal(healed.name, 'Обход DPI', 'возвращается человеческое имя');
assert.equal(healed.category, 'dpi', 'категория берётся из штатного манифеста');
assert.equal(healed.icon, '🛡️', 'иконка возвращается');
assert.equal(healed.executable, './bin/winws.exe', 'путь запуска берётся из установщика');
// Состояние пользователя сохраняется: отметка «включён» и версия ядра.
assert.equal(healed.enabled, true, 'отметка «включён» не перетирается штатным');
assert.equal(healed.installed_version, '1.10.3');

// --- Устаревшее описание обновляется, состояние остаётся ---------------------
// Именно так выглядел баг 1.7.0: пользователь видел старое описание «Обход 2.0»
// после обновления, потому что файл в userData не трогался.
const stale = {
  id: 'zapret2', name: 'Обход 2.0', category: 'dpi',
  description: 'Новое ядро zapret2: стратегии на Lua.', icon: '⚡',
  executable: './bin/old-path/winws2.exe', enabled: true, status: 'running', pid: 42,
  strategy: 'general (ALT10)', strategies: { 'general (ALT10)': './general (ALT10).bat' },
};
const fresh = {
  id: 'zapret2', name: 'Обход 2.0', category: 'dpi',
  description: 'Обход нового поколения для YouTube и Discord.', icon: '⚡',
  executable: './bin/zapret2/bin/winws2.exe', enabled: false,
};
const synced = syncBundledManifest(stale, fresh);
assert.ok(synced, 'устаревшее описание обновляется');
assert.equal(synced.description, 'Обход нового поколения для YouTube и Discord.');
assert.equal(synced.executable, './bin/zapret2/bin/winws2.exe', 'путь запуска берётся из установщика');
assert.equal(synced.enabled, true, 'отметка «включён» сохраняется');
assert.equal(synced.status, 'running');
assert.equal(synced.pid, 42);
assert.equal(synced.strategy, 'general (ALT10)', 'выбранная стратегия сохраняется');
assert.deepEqual(synced.strategies, stale.strategies, 'список стратегий сохраняется');

// --- Расхождений нет — файл не переписывается --------------------------------
const current = {
  id: 'zapret', name: 'Обход DPI', category: 'dpi',
  description: 'Открывает YouTube и Discord.', icon: '🛡️',
  executable: './bin/winws.exe', args: ['--wf-tcp=80,443'], enabled: true,
  strategy: 'general (ALT13)',
};
assert.equal(syncBundledManifest(current, { ...bundled }), null, 'без изменений переписывать нечего');

// Штатный манифест без имени синхронизацией не считается.
assert.equal(syncBundledManifest(stub, { id: 'zapret' }), null, 'без имени в штатном синхронизировать нечем');

// --- Связка со стартом -------------------------------------------------------
assert.match(main, /syncBundledManifest\(user, bundled\)/, 'старт приложения обязан обновлять манифесты из установщика');
assert.match(main, /fs\.utimes\(/, 'косметическое обновление не должно портить метку времени манифеста');

console.log('Manifest sync checks passed.');
