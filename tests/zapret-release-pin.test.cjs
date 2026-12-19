const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const updaterSource = fs.readFileSync(path.join(root, 'src', 'main', 'github-updater.ts'), 'utf8');

// --- Пин линии winws1 --------------------------------------------------------
// Flowseal v2.0.0 перешёл на ядро zapret2 (winws2.exe, Lua-стратегии).
// Модуль «Обход DPI» закреплён на последнем релизе с winws.exe: апдейтер обязан
// смотреть тег 1.10.4, а не releases/latest, иначе установка падает с
// «В GitHub ZIP не найден winws.exe».
assert.match(
  updaterSource,
  /export const ZAPRET_WINWS1_RELEASE = '1\.10\.4'/,
  'константа пина должна указывать на последний релиз с winws.exe',
);
assert.match(
  updaterSource,
  /id: 'zapret',[\s\S]*?releaseTag: ZAPRET_WINWS1_RELEASE,/,
  'zapret-модуль обязан использовать закреплённый тег релиза',
);

// --- Кодовая база: пин соблюдается везде ------------------------------------
// Закреплённый тег обязан уходить в fetchRelease (releases/tags/...), а не
// превращаться в releases/latest из-за потерянного поля.
assert.match(
  updaterSource,
  /const endpoint = releaseTag \? `releases\/tags\/\$\{encodeURIComponent\(releaseTag\)\}` : 'releases\/latest'/,
  'fetchRelease обязан учитывать releaseTag',
);

console.log('Zapret release pin checks passed.');
