import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  ensureZapretListFiles,
  ensureZapretUserLists,
  tokenizeCommandLine,
  type ParsedProfile,
} from './zapret-profile';

/**
 * Интеграция ядра zapret2 (релизы Flowseal 2.x, файл winws2.exe).
 *
 * Профили 2.x собирают команду так же, как в 1.x — длинной строкой с
 * продолжениями через `^`, — но вместо готовых параметров `--dpi-desync`
 * подставляют переменные окружения, которые штатно заполняет service.bat:
 * `%GameFilterTCP%`, `%GameFilterUDP%`, `%YoutubeWSOptions%`, `%YoutubeWSProfile%`.
 * NEXUS не запускает service.bat (в нём есть интерактивные `pause` и проверка
 * обновлений), поэтому значения этих переменных вычисляются здесь — ровно по
 * той же таблице режимов, что в service.bat релиза 2.0.0.
 *
 * Переменные раскрываются в строке ДО разбиения на аргументы: в отличие от 1.x
 * одна переменная (`%YoutubeWSProfile%`) раскрывается сразу в несколько
 * аргументов командной строки, и разбиение по токенам после раскрытия повторяет
 * поведение командного интерпретатора.
 */

export type Zapret2GameFilterMode = 'disabled' | 'tcp' | 'udp' | 'all';
export type Zapret2YoutubeWsMode = 'disabled' | 'ws-fake' | 'ws-disorder' | 'ws-disorder2';

export interface Zapret2GameFilterState {
  mode: Zapret2GameFilterMode;
  tcpRange: string;
  udpRange: string;
}

export interface Zapret2YoutubeWsState {
  mode: Zapret2YoutubeWsMode;
}

export interface Zapret2Launch {
  /** Полный путь до winws2.exe. */
  executable: string;
  /** Готовые аргументы командной строки. */
  args: string[];
  /** Рабочий каталог процесса (папка bin релиза). */
  cwd: string;
}

/** Значение, которым zapret2 обозначает выключенный захват портов. */
const GAME_FILTER_DISABLED = '12';
const GAME_FILTER_DEFAULT_RANGE = '1024-65535';

const YOUTUBE_WS_MODES: readonly Zapret2YoutubeWsMode[] = ['disabled', 'ws-fake', 'ws-disorder', 'ws-disorder2'];

/** Порт и режим по умолчанию: как в service.bat 2.0.0 — фильтр выключен. */
export function defaultGameFilterState(): Zapret2GameFilterState {
  return { mode: 'disabled', tcpRange: GAME_FILTER_DEFAULT_RANGE, udpRange: GAME_FILTER_DEFAULT_RANGE };
}

/**
 * YouTube WS по умолчанию включён в режиме ws-disorder: так же ведёт себя
 * service.bat, когда файла-флага ещё нет.
 */
export function defaultYoutubeWsState(): Zapret2YoutubeWsState {
  return { mode: 'ws-disorder' };
}

/** Проверяет диапазон портов ровно по правилам service.bat: `N` или `N-M`, 1..65535. */
export function validateGameFilterRange(input: string): string | null {
  const compact = String(input ?? '').replace(/\s+/g, '');
  if (!compact) return null;
  for (const item of compact.split(',')) {
    const match = /^([1-9][0-9]{0,4})(?:-([1-9][0-9]{0,4}))?$/.exec(item);
    if (!match) return null;
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start > 65535 || end > 65535 || start > end) return null;
  }
  return compact;
}

/**
 * Читает состояние игрового фильтра из `utils/game_filter.enabled`.
 *
 * Формат релиза 2.x — строки `ключ=значение` (mode, tcp, udp); заодно
 * распознаются «голые» ключи `all` / `tcp` / `udp`, которые service.bat
 * принимает как синонимы.
 */
export async function readZapret2GameFilter(releaseRoot: string): Promise<Zapret2GameFilterState> {
  const state = defaultGameFilterState();
  let content: string;
  try {
    content = await fs.readFile(path.join(releaseRoot, 'utils', 'game_filter.enabled'), 'utf8');
  } catch {
    return state;
  }
  let candidateTcp = state.tcpRange;
  let candidateUdp = state.udpRange;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim().toLowerCase();
    if (!line || line.startsWith('::') || line.startsWith('rem')) continue;
    const eq = line.indexOf('=');
    const key = eq >= 0 ? line.slice(0, eq).trim() : line;
    const value = eq >= 0 ? line.slice(eq + 1).trim() : '';
    if (key === 'mode') {
      if (value === 'all' || value === 'tcp' || value === 'udp' || value === 'disabled') state.mode = value;
    } else if (key === 'all') {
      state.mode = 'all';
    } else if (key === 'tcp') {
      // Как в service.bat: «голый» ключ переключает режим, ключ со значением —
      // лишь задаёт диапазон портов и режима не меняет.
      if (!value) state.mode = 'tcp';
      const validated = value ? validateGameFilterRange(value) : null;
      if (validated) candidateTcp = validated;
    } else if (key === 'udp') {
      if (!value) state.mode = 'udp';
      const validated = value ? validateGameFilterRange(value) : null;
      if (validated) candidateUdp = validated;
    }
  }
  state.tcpRange = candidateTcp;
  state.udpRange = candidateUdp;
  return state;
}

/** Сохраняет состояние игрового фильтра в формате service.bat: mode/tcp/udp. */
export async function writeZapret2GameFilter(releaseRoot: string, state: Zapret2GameFilterState): Promise<void> {
  const mode: Zapret2GameFilterMode = ['disabled', 'tcp', 'udp', 'all'].includes(state.mode) ? state.mode : 'disabled';
  const tcpRange = validateGameFilterRange(state.tcpRange) ?? GAME_FILTER_DEFAULT_RANGE;
  const udpRange = validateGameFilterRange(state.udpRange) ?? GAME_FILTER_DEFAULT_RANGE;
  const target = path.join(releaseRoot, 'utils', 'game_filter.enabled');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, `mode=${mode}\r\ntcp=${tcpRange}\r\nudp=${udpRange}\r\n`, 'utf8');
}

/** Читает режим YouTube WS из `utils/youtube_ws.enabled`; нет файла — режим по умолчанию. */
export async function readZapret2YoutubeWs(releaseRoot: string): Promise<Zapret2YoutubeWsState> {
  try {
    const content = await fs.readFile(path.join(releaseRoot, 'utils', 'youtube_ws.enabled'), 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const match = /^\s*mode\s*=\s*([a-z0-9-]+)\s*$/i.exec(rawLine);
      if (!match) continue;
      const mode = match[1].toLowerCase() as Zapret2YoutubeWsMode;
      return { mode: YOUTUBE_WS_MODES.includes(mode) ? mode : 'disabled' };
    }
    return { mode: 'disabled' };
  } catch {
    return defaultYoutubeWsState();
  }
}

/** Сохраняет режим YouTube WS одним файлом `mode=...` — как service.bat. */
export async function writeZapret2YoutubeWs(releaseRoot: string, state: Zapret2YoutubeWsState): Promise<void> {
  const mode: Zapret2YoutubeWsMode = YOUTUBE_WS_MODES.includes(state.mode) ? state.mode : 'disabled';
  const target = path.join(releaseRoot, 'utils', 'youtube_ws.enabled');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, `mode=${mode}\r\n`, 'utf8');
}

/**
 * Значения переменных `%YoutubeWSOptions%` и `%YoutubeWSProfile%` для режима.
 *
 * Таблица действий перенесена из service.bat релиза 2.0.0 без изменений: это
 * сами стратегии «дурения» для googlevideo, и любая правка здесь меняет
 * поведение обхода.
 */
export function resolveYoutubeWsVariables(state: Zapret2YoutubeWsState): { options: string; profile: string } {
  if (state.mode === 'disabled') return { options: '', profile: '' };
  const table: Record<Exclude<Zapret2YoutubeWsMode, 'disabled'>, { actions: string; extra: string }> = {
    'ws-fake': {
      actions: '--lua-desync=fake:blob=gz:tcp_seq=-10000:tcp_ack=-66000:ip_id=zero:repeats=5 --lua-desync=multidisorder:pos=1,midsld:ip_id=zero',
      extra: '--blob=gz:0x00000000',
    },
    'ws-disorder': {
      actions: '--lua-desync=multidisorder:pos=1,midsld-1:ip_id=zero',
      extra: '',
    },
    'ws-disorder2': {
      actions: '--lua-desync=multidisorder:pos=1,sld+2,midsld+2,endhost-3:ip_id=zero',
      extra: '',
    },
  };
  const { actions, extra } = table[state.mode];
  const options = `--wf-tcp-empty=1 --ipcache-hostname=1 --lua-init=@"..\\lua\\wssize-compensate.lua" --lua-init=@"..\\lua\\wssize-retry.lua"${extra ? ` ${extra}` : ''}`;
  const profile = `--name=GooglevideoWS --filter-tcp=443 --hostlist-domains=googlevideo.com --payload=all --in-range=-s1 --lua-desync=wssize_first_retry --lua-desync=wssize_compensate --in-range=x --lua-desync=wssize:wsize=1:scale=1 --payload=tls_client_hello ${actions} --new`;
  return { options, profile };
}

/** Порты захвата для выключенного фильтра и для выбранного диапазона. */
function gameFilterVariables(state: Zapret2GameFilterState): { gamefilter: string; gamefiltertcp: string; gamefilterudp: string } {
  const tcpRange = validateGameFilterRange(state.tcpRange) ?? GAME_FILTER_DEFAULT_RANGE;
  const udpRange = validateGameFilterRange(state.udpRange) ?? GAME_FILTER_DEFAULT_RANGE;
  if (state.mode === 'all') return { gamefilter: tcpRange, gamefiltertcp: tcpRange, gamefilterudp: udpRange };
  if (state.mode === 'tcp') return { gamefilter: tcpRange, gamefiltertcp: tcpRange, gamefilterudp: GAME_FILTER_DISABLED };
  if (state.mode === 'udp') return { gamefilter: udpRange, gamefiltertcp: GAME_FILTER_DISABLED, gamefilterudp: udpRange };
  return { gamefilter: GAME_FILTER_DISABLED, gamefiltertcp: GAME_FILTER_DISABLED, gamefilterudp: GAME_FILTER_DISABLED };
}

/**
 * Склеивает строки, разорванные символом продолжения `^`.
 *
 * Профили 2.x делят одну команду на блоки, разделяя их пустыми строками для
 * читаемости: `^` в конце блока означает «продолжение следует». Пустые строки
 * внутри продолжения пропускаются — иначе команда обрывалась бы на первом
 * блоке, и до ядра не дошли бы Lua-стратегии. Пробелы после каретки срезаются:
 * именно на них спотыкался командный интерпретатор.
 */
function joinContinuedLines(lines: string[], startIndex: number): string {
  const parts: string[] = [];
  let continuing = true;
  for (let index = startIndex; index < lines.length && continuing; index += 1) {
    const line = lines[index].replace(/\s+$/, '');
    if (!line) continue;
    continuing = line.endsWith('^');
    parts.push(continuing ? line.slice(0, -1) : line);
  }
  return parts.join(' ');
}

function collectVariables(lines: string[], upToIndex: number, batDirectory: string): Map<string, string> {
  const variables = new Map<string, string>();
  const expandDir = (value: string): string => value.replace(/%~dp0/gi, `${batDirectory}${path.sep}`);
  for (let index = 0; index < upToIndex; index += 1) {
    const match = /^\s*set\s+"?([A-Za-z_][A-Za-z0-9_]*)=([^"\r\n]*)"?\s*$/i.exec(lines[index]);
    if (!match) continue;
    variables.set(match[1].toLowerCase(), expandDir(match[2]));
  }
  return variables;
}

export interface Zapret2ParseOptions {
  /** Каталог, в котором лежит профиль: заменяет `%~dp0`. */
  batDirectory: string;
  /** Состояние игрового фильтра — источник `%GameFilterTCP%` / `%GameFilterUDP%`. */
  gameFilter?: Zapret2GameFilterState;
  /** Режим YouTube WS — источник `%YoutubeWSOptions%` / `%YoutubeWSProfile%`. */
  youtubeWs?: Zapret2YoutubeWsState;
}

/**
 * Извлекает из профиля 2.x команду запуска winws2.exe.
 *
 * Возвращает `null`, если строку разобрать не удалось: вызывающий код обязан
 * отказаться от запуска, а не подсовывать ядру наполовину разобранные аргументы.
 */
export function parseZapret2Profile(script: string, options: Zapret2ParseOptions): ParsedProfile | null {
  const lines = script.split(/\r?\n/);
  const startIndex = lines.findIndex((line) => /winws2\.exe/i.test(line) && !/^\s*(?:::|rem\b)/i.test(line));
  if (startIndex < 0) return null;

  const batDirectory = options.batDirectory.replace(/[\\/]+$/, '');
  const variables = collectVariables(lines, startIndex, batDirectory);
  const filterVars = gameFilterVariables(options.gameFilter ?? defaultGameFilterState());
  for (const [name, value] of Object.entries(filterVars)) variables.set(name, value);
  const youtubeVars = resolveYoutubeWsVariables(options.youtubeWs ?? defaultYoutubeWsState());
  variables.set('youtubewsoptions', youtubeVars.options);
  variables.set('youtubewsprofile', youtubeVars.profile);

  // Переменные раскрываются до разбиения на аргументы: `%YoutubeWSProfile%`
  // заменяется сразу несколькими аргументами, и делить токены раньше нельзя.
  const command = joinContinuedLines(lines, startIndex);
  let expanded = command.replace(/%~dp0/gi, `${batDirectory}${path.sep}`);
  for (let pass = 0; pass < 5 && expanded.includes('%'); pass += 1) {
    expanded = expanded.replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (whole, name: string) => variables.get(name.toLowerCase()) ?? whole);
  }

  const tokens = tokenizeCommandLine(expanded);

  // Всё, что стоит до имени ядра, — это `start "заголовок" /min`: способ
  // показа окна, к самому ядру отношения не имеющий.
  const executableIndex = tokens.findIndex((token) => /winws2\.exe$/i.test(token));
  if (executableIndex < 0) return null;

  const executable = tokens[executableIndex];
  const args: string[] = [];
  for (const token of tokens.slice(executableIndex + 1)) {
    if (!token) continue;
    // Неразобранная переменная означает, что профиль устроен сложнее, чем мы
    // понимаем. Безопаснее отказаться целиком.
    if (/%[A-Za-z_][A-Za-z0-9_]*%/.test(token)) return null;
    args.push(token);
  }

  if (!args.length) return null;
  return { executable, args };
}

/**
 * Готовит запуск ядра zapret2 по выбранному профилю.
 *
 * Списки и Lua-файлы не проверяются поштучно: отсутствующие списки создаст
 * `ensureZapretListFiles`, а папка `lua/` входит в тот же релиз, что и ядро.
 */
export async function buildZapret2Launch(
  batchFile: string,
  releaseRoot: string,
  extraArgs: string[] = [],
): Promise<Zapret2Launch | null> {
  let script: string;
  try {
    script = await fs.readFile(batchFile, 'utf8');
  } catch {
    return null;
  }

  const parsed = parseZapret2Profile(script, {
    batDirectory: path.dirname(batchFile),
    gameFilter: await readZapret2GameFilter(releaseRoot),
    youtubeWs: await readZapret2YoutubeWs(releaseRoot),
  });
  if (!parsed) return null;

  const nativePath = path.sep === '\\' ? parsed.executable : parsed.executable.replace(/\\/g, path.sep);
  const executable = path.isAbsolute(nativePath)
    ? path.normalize(nativePath)
    : path.resolve(path.dirname(batchFile), nativePath);
  if (!existsSync(executable)) return null;

  await ensureZapretUserLists(releaseRoot);
  return {
    executable,
    args: [...parsed.args, ...extraArgs],
    cwd: path.dirname(executable),
  };
}

export { ensureZapretListFiles };
