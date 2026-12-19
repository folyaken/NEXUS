const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const {
  parseZapret2Profile,
  readZapret2GameFilter,
  writeZapret2GameFilter,
  readZapret2YoutubeWs,
  writeZapret2YoutubeWs,
  resolveYoutubeWsVariables,
  validateGameFilterRange,
  buildZapret2Launch,
  defaultYoutubeWsState,
} = require(path.join(root, 'dist-electron', 'zapret2-profile.js'));

const fixtureBat = path.join(root, 'tests', 'fixtures', 'zapret2-general-alt12.bat');
const script = fs.readFileSync(fixtureBat, 'utf8');

const BAT_DIR = path.join('C:', 'zapret2');

async function main() {
  // --- Разбор реального профиля general (ALT12) из релиза 2.0.0 -------------
  const parsed = parseZapret2Profile(script, { batDirectory: BAT_DIR });
  assert.ok(parsed, 'профиль general (ALT12) должен разбираться');
  assert.match(parsed.executable, /winws2\.exe$/i, 'исполняемый файл — winws2.exe');

  // Lua-стратегии подключаются через переменную %LUA% (путь профиля).
  assert.ok(parsed.args.some((arg) => arg.endsWith('lua\\blobs.lua')), 'lua-init на blobs.lua сохраняется');
  assert.ok(parsed.args.some((arg) => arg.endsWith('lua\\zapret-lib.lua')), 'lua-init на zapret-lib.lua сохраняется');
  assert.ok(parsed.args.some((arg) => arg.endsWith('lua\\zapret-antidpi.lua')), 'lua-init на zapret-antidpi.lua сохраняется');

  // Захват портов: выключенный фильтр добавляет мусорный порт 12, как service.bat.
  const tcpOut = parsed.args.find((arg) => arg.startsWith('--wf-tcp-out='));
  assert.equal(tcpOut, '--wf-tcp-out=80,443,2053,2083,2087,2096,8443,12', 'игровой фильтр выключен — порт-заглушка 12');

  // YouTube WS по умолчанию включён (ws-disorder): профиль GooglevideoWS
  // раскрывается в несколько аргументов, а не в один токен.
  assert.ok(parsed.args.includes('--name=GooglevideoWS'), '%YoutubeWSProfile% раскрывается в аргументы');
  assert.ok(parsed.args.includes('--hostlist-domains=googlevideo.com'), 'домен googlevideo присутствует');
  assert.ok(parsed.args.includes('--lua-desync=multidisorder:pos=1,midsld-1:ip_id=zero'), 'стратегия ws-disorder подставлена');
  assert.ok(parsed.args.some((arg) => arg === '--lua-init=@..\\lua\\wssize-compensate.lua'), '%YoutubeWSOptions% раскрывается в lua-init');

  // Списки приводятся к абсолютным путям профиля.
  assert.ok(parsed.args.some((arg) => arg.startsWith('--hostlist-exclude=')), 'hostlist-exclude присутствует');
  // Блоки команды через пустые строки склеиваются до самого конца профиля:
  // последний аргумент general (ALT12) — стратегия игрового трафика.
  assert.ok(
    parsed.args.some((arg) => arg === '--lua-desync=fake:blob=ACTIVE_GAME:repeats=10:payload=all'),
    'последний блок профиля не теряется при склейке через пустые строки',
  );
  for (const arg of parsed.args) {
    assert.ok(!/%[A-Za-z_][A-Za-z0-9_]*%/.test(arg), `нераскрытых переменных не должно быть: ${arg}`);
    assert.ok(arg.length > 0, 'пустых аргументов нет');
  }

  // --- Режимы YouTube WS ----------------------------------------------------
  const disabled = parseZapret2Profile(script, {
    batDirectory: BAT_DIR,
    youtubeWs: { mode: 'disabled' },
  });
  assert.ok(disabled, 'профиль с выключенным YouTube WS разбирается');
  assert.ok(!disabled.args.includes('--name=GooglevideoWS'), 'без YouTube WS профиля Googlevideo нет');
  assert.ok(!disabled.args.some((arg) => arg.includes('wssize-compensate')), 'без YouTube WS нет wssize lua');

  const wsFake = parseZapret2Profile(script, {
    batDirectory: BAT_DIR,
    youtubeWs: { mode: 'ws-fake' },
  });
  assert.ok(wsFake, 'профиль с ws-fake разбирается');
  assert.ok(wsFake.args.includes('--blob=gz:0x00000000'), 'ws-fake добавляет общий аргумент --blob');
  assert.ok(
    wsFake.args.some((arg) => arg.startsWith('--lua-desync=fake:blob=gz:tcp_seq=-10000')),
    'ws-fake подставляет свою стратегию',
  );

  // --- Режимы игрового фильтра ----------------------------------------------
  const filterAll = parseZapret2Profile(script, {
    batDirectory: BAT_DIR,
    gameFilter: { mode: 'all', tcpRange: '27015-27050', udpRange: '27015-27050' },
  });
  assert.ok(filterAll, 'профиль с игровым фильтром разбирается');
  assert.equal(
    filterAll.args.find((arg) => arg.startsWith('--wf-tcp-out=')),
    '--wf-tcp-out=80,443,2053,2083,2087,2096,8443,27015-27050',
    'диапазон TCP подставляется в захват',
  );
  assert.ok(
    filterAll.args.find((arg) => arg.startsWith('--wf-udp-out='))?.endsWith('27015-27050'),
    'диапазон UDP подставляется в захват',
  );

  const filterUdp = parseZapret2Profile(script, {
    batDirectory: BAT_DIR,
    gameFilter: { mode: 'udp', tcpRange: '1024-65535', udpRange: '1024-65535' },
  });
  assert.ok(filterUdp, 'профиль с udp-фильтром разбирается');
  assert.ok(filterUdp.args.find((arg) => arg.startsWith('--wf-tcp-out='))?.endsWith(',12'), 'TCP остаётся выключенным');
  assert.ok(filterUdp.args.find((arg) => arg.startsWith('--wf-udp-out='))?.endsWith(',1024-65535'), 'UDP захват включён');

  // --- Отказ при нестандартном профиле --------------------------------------
  assert.equal(parseZapret2Profile('echo no core here', { batDirectory: BAT_DIR }), null, 'без winws2.exe — отказ');
  assert.equal(
    parseZapret2Profile('start /min "%BIN%winws2.exe" --wf-tcp-out=80 --unknown=%WHAT%', { batDirectory: BAT_DIR }),
    null,
    'нераскрытая переменная — отказ целиком',
  );

  // --- Пути с пробелами не рвут аргументы -----------------------------------
  const spaced = parseZapret2Profile(script, { batDirectory: path.join('C:', 'Program Files', 'NEXUS Data') });
  assert.ok(spaced, 'каталог с пробелами разбирается');
  const spacedList = spaced.args.find((arg) => arg.startsWith('--hostlist='));
  assert.ok(spacedList.includes('Program Files'), 'пробелы внутри пути сохраняются');
  assert.ok(spacedList.startsWith('--hostlist='), 'путь остаётся частью одного аргумента');

  // --- Диапазоны портов ------------------------------------------------------
  assert.equal(validateGameFilterRange('27015-27050'), '27015-27050', 'простой диапазон проходит');
  assert.equal(validateGameFilterRange('1024-1934,1936-65535'), '1024-1934,1936-65535', 'список диапазонов проходит');
  assert.equal(validateGameFilterRange(' 443 '), '443', 'пробелы срезаются');
  assert.equal(validateGameFilterRange('0-100'), null, 'порт 0 запрещён');
  assert.equal(validateGameFilterRange('100-50'), null, 'перевёрнутый диапазон запрещён');
  assert.equal(validateGameFilterRange('65536'), null, 'порт больше 65535 запрещён');
  assert.equal(validateGameFilterRange('abc'), null, 'не числа запрещены');

  // --- Таблица YouTube WS ----------------------------------------------------
  const wsVars = resolveYoutubeWsVariables({ mode: 'ws-disorder2' });
  assert.ok(wsVars.profile.includes('--lua-desync=multidisorder:pos=1,sld+2,midsld+2,endhost-3:ip_id=zero'), 'ws-disorder2 — своя стратегия');
  assert.ok(wsVars.options.includes('--wf-tcp-empty=1'), 'общие опции YouTube WS на месте');
  assert.deepEqual(resolveYoutubeWsVariables({ mode: 'disabled' }), { options: '', profile: '' }, 'disabled — пустые переменные');
  assert.equal(defaultYoutubeWsState().mode, 'ws-disorder', 'режим по умолчанию — ws-disorder');

  // --- Файлы-флаги: чтение и запись -----------------------------------------
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-zapret2-'));
  try {
    assert.deepEqual(await readZapret2GameFilter(tmp), { mode: 'disabled', tcpRange: '1024-65535', udpRange: '1024-65535' }, 'без файла фильтр выключен');
    assert.equal((await readZapret2YoutubeWs(tmp)).mode, 'ws-disorder', 'без файла YouTube WS включён по умолчанию');

    await writeZapret2GameFilter(tmp, { mode: 'tcp', tcpRange: '27015-27050', udpRange: '1024-65535' });
    const savedFilter = await readZapret2GameFilter(tmp);
    assert.equal(savedFilter.mode, 'tcp', 'режим фильтра сохраняется');
    assert.equal(savedFilter.tcpRange, '27015-27050', 'диапазон TCP сохраняется');

    // Формат service.bat: ключи mode/tcp/udp.
    const flagText = fs.readFileSync(path.join(tmp, 'utils', 'game_filter.enabled'), 'utf8');
    assert.match(flagText, /mode=tcp/, 'формат файла — ключ=значение');

    await writeZapret2YoutubeWs(tmp, { mode: 'ws-fake' });
    assert.equal((await readZapret2YoutubeWs(tmp)).mode, 'ws-fake', 'режим YouTube WS сохраняется');

    // Повреждённый файл не роняет чтение.
    fs.writeFileSync(path.join(tmp, 'utils', 'youtube_ws.enabled'), 'mode=alien\n', 'utf8');
    assert.equal((await readZapret2YoutubeWs(tmp)).mode, 'disabled', 'неизвестный режим — disabled');

    // --- Полный сбор запуска -------------------------------------------------
    const releaseRoot = path.join(tmp, 'release');
    fs.mkdirSync(path.join(releaseRoot, 'bin'), { recursive: true });
    fs.mkdirSync(path.join(releaseRoot, 'lists'), { recursive: true });
    fs.writeFileSync(path.join(releaseRoot, 'bin', 'winws2.exe'), 'stub');
    fs.writeFileSync(path.join(releaseRoot, 'lists', 'list-general.txt'), 'example.com\n');
    const batFile = path.join(releaseRoot, 'general (ALT12).bat');
    fs.writeFileSync(batFile, script, 'utf8');

    const launch = await buildZapret2Launch(batFile, releaseRoot);
    assert.ok(launch, 'buildZapret2Launch собирает запуск');
    assert.ok(launch.executable.endsWith('winws2.exe'), 'исполняемый файл найден в bin');
    assert.equal(launch.cwd, path.join(releaseRoot, 'bin'), 'рабочий каталог — папка bin');
    assert.ok(launch.args.length > 5, 'аргументы собраны');
    // Пользовательские списки созданы до старта — без них ядро падает с кодом 1.
    assert.ok(fs.existsSync(path.join(releaseRoot, 'lists', 'list-general-user.txt')), 'пользовательский список создан');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log('Zapret2 profile checks passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
