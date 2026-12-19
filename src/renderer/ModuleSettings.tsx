import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { readDpiExpertOptions } from '../main/dpi-arguments';
import { readTgProxyOptions } from '../main/tg-proxy-options';
import type { DpiExpertOptions, ModuleManifest, ModuleStatusReport, TgProxyOptions, Zapret2GameFilterState, Zapret2YoutubeWsState } from '../main/types';
import { t } from '../main/i18n';

/**
 * Панель настроек одного модуля.
 *
 * Открывается шестерёнкой на карточке: настроек у модуля немного, поэтому
 * отдельный раздел со списком всех модулей был бы лишним шагом.
 */

function cleanError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const text = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '').trim();
  // Ошибки приходят из main-процесса готовой строкой по-русски: там текст
  // служит ключом, переводится он здесь, при показе.
  return t(text);
}

/** Предпросмотр нормализации: человек вставляет ссылку, а в список идёт домен. */
function previewHost(input: string): string {
  let value = input.trim().toLowerCase();
  if (!value) return '';
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  value = value.split(/[/?#]/, 1)[0];
  const atIndex = value.lastIndexOf('@');
  if (atIndex >= 0) value = value.slice(atIndex + 1);
  return value.replace(/:\d+$/, '').replace(/^\.+|\.+$/g, '').replace(/^www\./, '');
}

/**
 * Сколько сайтов показывать на одной странице.
 *
 * Список задумывался коротким, но пользователи добавляют по десятку и больше:
 * страница вытягивалась, и до кнопок под списком приходилось долго крутить.
 */
const PAGE_SIZE = 6;

/** Склонение для счётчика: «1 сайт», «2 сайта», «5 сайтов». */
function hostsWord(count: number): string {
  const tail = count % 100;
  if (tail >= 11 && tail <= 14) return t('сайтов');
  switch (count % 10) {
    case 1: return t('сайт');
    case 2:
    case 3:
    case 4: return t('сайта');
    default: return t('сайтов');
  }
}

function DpiHostlistSection({ onToast }: { onToast: (message: string) => void }) {
  const [hosts, setHosts] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const api = window.nexus;
    if (!api?.getDpiHosts) {
      setLoaded(true);
      return;
    }
    void api.getDpiHosts()
      .then(setHosts)
      .catch((error: unknown) => onToast(cleanError(error)))
      .finally(() => setLoaded(true));
  }, [onToast]);

  const normalized = useMemo(() => previewHost(draft), [draft]);
  const duplicate = Boolean(normalized) && hosts.includes(normalized);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? hosts.filter((host) => host.includes(needle)) : hosts;
  }, [hosts, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Страница могла исчезнуть после удаления сайтов или фильтрации: тогда
  // показываем последнюю существующую, а не пустоту.
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  const addHost = async () => {
    const value = draft.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const next = await window.nexus?.addDpiHost(value);
      if (next) setHosts(next.hosts);
      setDraft('');
      inputRef.current?.focus();
      const companions = next?.companions ?? 0;
      const extra = companions > 0 ? ` · ${t('подключено связанных доменов:')} ${companions}` : '';
      onToast(next?.restarted
        ? `${normalized} ${t('добавлен')}${extra} · ${t('модуль перезапущен')}`
        : `${normalized} ${t('добавлен')}${extra}`);
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  const removeHost = async (host: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await window.nexus?.removeDpiHost(host);
      if (next) setHosts(next.hosts);
      onToast(next?.restarted ? `${host} ${t('удалён')} · ${t('модуль перезапущен')}` : `${host} ${t('удалён из списка')}`);
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  return <section className="module-settings-card">
    <div className="module-settings-card-head">
      <div>
        <h3>{t('Свои сайты')}</h3>
        <p>{t('Добавьте сайты, которые нужно открывать в обход блокировок. Поддомены и служебные адреса сервиса подключаются автоматически. Встроенный список YouTube и Discord продолжает работать.')}</p>
      </div>
      <span className="module-settings-count">{hosts.length}</span>
    </div>

    <form
      className="dpi-host-form"
      onSubmit={(event) => {
        event.preventDefault();
        void addHost();
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={draft}
        spellCheck={false}
        autoComplete="off"
        placeholder="instagram.com"
        aria-label={t('Адрес сайта')}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button type="submit" className="primary-button small" disabled={!draft.trim() || busy || duplicate}>
        <b>{t('Добавить')}</b>
      </button>
    </form>

    {duplicate
      ? <p className="dpi-host-hint is-warning">{normalized} {t('уже есть в списке')}</p>
      : normalized && normalized !== draft.trim().toLowerCase()
        ? <p className="dpi-host-hint">{t('Будет добавлен как')} <b>{normalized}</b></p>
        : <p className="dpi-host-hint">{t('Достаточно основного домена — можно вставить и полную ссылку.')}</p>}

    {!loaded ? <p className="dpi-host-hint">{t('Загрузка списка…')}</p> : hosts.length ? <>
      {/* Поиск появляется, когда список перестаёт помещаться на экран целиком:
          на трёх сайтах он лишний, на тридцати — единственный способ найти нужный. */}
      {hosts.length > PAGE_SIZE && <input
        type="search"
        className="dpi-host-search"
        value={query}
        spellCheck={false}
        placeholder={t('Поиск по списку…')}
        aria-label={t('Поиск по добавленным сайтам')}
        onChange={(event) => { setQuery(event.target.value); setPage(0); }}
      />}

      {visible.length ? <ul className="dpi-host-list">
        {visible.map((host) => <li key={host}>
          <span className="dpi-host-dot" aria-hidden="true" />
          <span className="dpi-host-name">{host}</span>
          <button
            type="button"
            className="dpi-host-remove"
            disabled={busy}
            aria-label={`${t('Удалить')} ${host}`}
            onClick={() => void removeHost(host)}
          >×</button>
        </li>)}
      </ul> : <p className="dpi-host-hint">{t('По запросу')} «{query.trim()}» {t('ничего не найдено.')}</p>}

      {pageCount > 1 && <div className="dpi-host-pager">
        <button
          type="button"
          className="dpi-host-pager-button"
          disabled={safePage === 0}
          aria-label={t('Предыдущая страница')}
          onClick={() => setPage(safePage - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <span className="dpi-host-pager-state">
          <span className="dpi-host-pager-count">
            {filtered.length} {hostsWord(filtered.length)} · {safePage + 1}/{pageCount}
          </span>
          {/* Точки показывают положение в списке нагляднее числа. При большом
              количестве страниц они превратились бы в кашу, поэтому рисуются
              только до восьми. */}
          {pageCount <= 8 && <span className="dpi-host-pager-dots" aria-hidden="true">
            {Array.from({ length: pageCount }, (_, index) => (
              <i key={index} className={index === safePage ? 'is-current' : ''} />
            ))}
          </span>}
        </span>
        <button
          type="button"
          className="dpi-host-pager-button"
          disabled={safePage >= pageCount - 1}
          aria-label={t('Следующая страница')}
          onClick={() => setPage(safePage + 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>}

      <p className="dpi-host-note">{t('Если модуль запущен, он перезапускается автоматически — сайт начинает работать сразу.')}</p>
    </> : <div className="dpi-host-empty">
      <strong>{t('Список пуст')}</strong>
      <p>{t('Добавьте первый сайт, например instagram.com.')}</p>
    </div>}
  </section>;
}

/** Значение по умолчанию, если релиз содержит стандартный набор профилей. */
const DEFAULT_STRATEGY = 'general (ALT10)';

function DpiExpertSection({ module, onToast }: { module: ModuleManifest; onToast: (message: string) => void }) {
  const saved = useMemo(() => readDpiExpertOptions(module.extra_args), [module.extra_args]);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<DpiExpertOptions>(saved);
  const [busy, setBusy] = useState(false);

  // Сохранённые значения — источник истины: после перезапуска модуля форма
  // должна показывать то, что реально записано в манифест.
  useEffect(() => setOptions(saved), [saved]);

  const dirty = JSON.stringify(options) !== JSON.stringify(saved);
  const isRunning = module.status === 'running' || module.status === 'starting';

  const patch = (next: Partial<DpiExpertOptions>) => setOptions((current) => ({ ...current, ...next }));

  const numberValue = (value: number | null) => (value === null ? '' : String(value));
  const parseNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await window.nexus?.setModuleExtraArgs(module.id, options);
      onToast(isRunning ? t('Параметры сохранены, модуль перезапущен') : t('Параметры сохранены'));
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => setOptions(saved);

  return <section className="module-settings-card expert-card">
    <button
      type="button"
      className={`expert-toggle ${open ? 'is-open' : ''}`}
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
    >
      <span className="expert-chevron" aria-hidden="true">
        <svg viewBox="0 0 20 20"><path d="m7.5 5.5 5 4.5-5 4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="expert-toggle-copy">
        <strong>{t('Экспертные параметры')}</strong>
        <small>{t('Тонкая настройка обхода для опытных пользователей')}</small>
      </span>
      {saved.hostcase || saved.hostdot || saved.wssize !== null || saved.desyncRepeats !== null || saved.custom
        ? <span className="expert-active-badge">{t('включены')}</span>
        : null}
    </button>

    {open && <div className="expert-body">
      <div className="expert-warning">
        <span aria-hidden="true">!</span>
        <p>{t('Изменяйте только если уверены. Неправильные параметры могут нарушить работу.')}</p>
      </div>

      <label className="expert-check">
        <input type="checkbox" checked={options.hostcase} onChange={(event) => patch({ hostcase: event.target.checked })} />
        <span><strong>{t('Включить hostcase')}</strong><small>--hostcase</small></span>
      </label>

      <label className="expert-check">
        <input type="checkbox" checked={options.hostdot} onChange={(event) => patch({ hostdot: event.target.checked })} />
        <span><strong>{t('Включить hostdot')}</strong><small>--hostdot</small></span>
      </label>

      <label className="expert-check">
        <input
          type="checkbox"
          checked={options.wssize !== null}
          onChange={(event) => patch({ wssize: event.target.checked ? 4 : null })}
        />
        <span><strong>{t('Размер фрагмента')}</strong><small>--wssize</small></span>
        <input
          type="number"
          className="expert-number"
          min={1}
          max={65535}
          disabled={options.wssize === null}
          value={numberValue(options.wssize)}
          aria-label={t('Размер фрагмента')}
          onChange={(event) => patch({ wssize: parseNumber(event.target.value) })}
        />
      </label>

      <label className="expert-check">
        <input
          type="checkbox"
          checked={options.desyncRepeats !== null}
          onChange={(event) => patch({ desyncRepeats: event.target.checked ? 6 : null })}
        />
        <span><strong>{t('Повторы')}</strong><small>--dpi-desync-repeats</small></span>
        <input
          type="number"
          className="expert-number"
          min={1}
          max={50}
          disabled={options.desyncRepeats === null}
          value={numberValue(options.desyncRepeats)}
          aria-label={t('Число повторов')}
          onChange={(event) => patch({ desyncRepeats: parseNumber(event.target.value) })}
        />
      </label>

      <div className="expert-custom">
        <label htmlFor="dpi-custom-args">{t('Дополнительные аргументы')}</label>
        <input
          id="dpi-custom-args"
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder="--hostcase --wssize=4"
          value={options.custom}
          onChange={(event) => patch({ custom: event.target.value })}
        />
        <p className="dpi-host-hint">{t('Через пробел, каждый начинается с двух дефисов. Списки сайтов и порты NEXUS задаёт сам.')}</p>
      </div>

      <div className="expert-actions">
        <button type="button" className="primary-button small" disabled={!dirty || busy} onClick={() => void save()}>
          <b>{busy ? t('Сохранение…') : t('Сохранить')}</b>
        </button>
        <button type="button" className="quiet-button" disabled={!dirty || busy} onClick={reset}>{t('Отменить')}</button>
        {isRunning && <span className="expert-restart-note">{t('Модуль перезапустится автоматически')}</span>}
      </div>
    </div>}
  </section>;
}

function TgProxySection({ module, onToast }: { module: ModuleManifest; onToast: (message: string) => void }) {
  const saved = useMemo(() => readTgProxyOptions(module), [module.args, module.healthcheck]);
  const [options, setOptions] = useState<TgProxyOptions>(saved);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ModuleStatusReport | null>(null);
  const [checking, setChecking] = useState(false);

  // Манифест — источник истины: после перезапуска форма показывает то, что
  // действительно сохранено, а не последнее введённое значение.
  useEffect(() => setOptions(saved), [saved]);

  const isRunning = module.status === 'running' || module.status === 'starting';
  const dirty = options.port !== saved.port || options.mode !== saved.mode;

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await window.nexus?.setTgProxyOptions(module.id, options);
      setStatus(null);
      onToast(isRunning ? t('Параметры сохранены, модуль перезапущен') : t('Параметры сохранены'));
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  const checkStatus = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const report = await window.nexus?.checkModuleStatus(module.id);
      if (report) setStatus(report);
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setChecking(false);
    }
  };

  return <section className="module-settings-card">
    <div className="module-settings-card-head">
      <div>
        <h3>{t('Основные параметры')}</h3>
        <p>{t('Порт, на котором работает прокси, и набор обслуживаемых запросов.')}</p>
      </div>
    </div>

    <div className="tg-option-row">
      <label htmlFor="tg-proxy-port">
        <strong>{t('Порт прокси')}</strong>
        <small>{t('Локальный порт, который слушает модуль')}</small>
      </label>
      <input
        id="tg-proxy-port"
        type="number"
        className="expert-number"
        min={1024}
        max={65535}
        value={options.port}
        onChange={(event) => setOptions((current) => ({ ...current, port: Number(event.target.value) }))}
      />
    </div>

    <div className="tg-mode-list" role="radiogroup" aria-label={t('Режим работы')}>
      <button
        type="button"
        role="radio"
        aria-checked={options.mode === 'telegram'}
        className={`module-strategy-option ${options.mode === 'telegram' ? 'is-active' : ''}`}
        onClick={() => setOptions((current) => ({ ...current, mode: 'telegram' }))}
      >
        <i className="settings-radio" />
        <span><strong>{t('Только Telegram')}</strong><small>{t('Стандартный режим. Через прокси идёт только Telegram.')}</small></span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={options.mode === 'universal'}
        className={`module-strategy-option ${options.mode === 'universal' ? 'is-active' : ''}`}
        onClick={() => setOptions((current) => ({ ...current, mode: 'universal' }))}
      >
        <i className="settings-radio" />
        <span><strong>{t('Все прокси-запросы')}</strong><small>{t('Универсальный прокси: подойдёт для браузера и других программ.')}</small></span>
      </button>
    </div>

    <div className="expert-actions">
      <button type="button" className="primary-button small" disabled={!dirty || busy} onClick={() => void save()}>
        <b>{busy ? t('Сохранение…') : t('Сохранить')}</b>
      </button>
      <button type="button" className="quiet-button" disabled={!dirty || busy} onClick={() => setOptions(saved)}>{t('Отменить')}</button>
      {dirty && isRunning && <span className="expert-restart-note">{t('Модуль перезапустится автоматически')}</span>}
    </div>

    <div className="tg-status-block">
      <button type="button" className="quiet-button" disabled={checking} onClick={() => void checkStatus()}>
        {checking ? t('Проверяем…') : t('Проверить статус')}
      </button>

      {status && <div className={`tg-status-report ${status.running && status.portListening ? 'is-ok' : status.running ? 'is-warning' : ''}`}>
        <strong>{status.summary}</strong>
        <ul>
          <li><span>{t('Процесс')}</span><b>{status.running ? t('активен') : t('не запущен')}</b></li>
          <li><span>PID</span><b>{status.pid ?? '—'}</b></li>
          <li><span>{t('Порт')} {status.host}:{status.port}</span><b>{status.portListening ? t('прослушивается') : t('не отвечает')}</b></li>
        </ul>
      </div>}
    </div>
  </section>;
}

/**
 * Выпадающий список профилей в стиле NEXUS.
 *
 * Нативный список рисуется средствами Windows и не поддаётся оформлению —
 * поэтому список собран вручную. Клавиатура и чтение с экрана сохранены:
 * роль listbox, стрелки, Home/End, Enter и Escape работают как в обычном select.
 */
function StrategySelect({ options, value, disabled, onSelect }: {
  options: string[];
  value: string;
  disabled?: boolean;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.indexOf(value)));
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && rootRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside, true);
    return () => document.removeEventListener('pointerdown', closeOnOutside, true);
  }, [open]);

  // Активный пункт сбрасывается на выбранный профиль только при открытии
  // списка и при смене самого выбора. Массив options пересоздаётся при каждом
  // обновлении статусов модулей (раз в 1–2 секунды): если попадёт в
  // зависимости, список будет дёргать прокрутку к выбранному профилю прямо
  // во время просмотра — человек листает вниз, а его возвращает вверх.
  useEffect(() => {
    if (open) setActiveIndex((current) => {
      const preferred = Math.max(0, options.indexOf(value));
      // Держим курсор внутри списка, даже если набор профилей сузился.
      return Math.min(preferred, options.length - 1);
    });
  }, [open, value]);

  // Выделенный пункт удерживается в зоне видимости при навигации с клавиатуры.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const choose = (index: number) => {
    const next = options[index];
    if (!next) return;
    setOpen(false);
    if (next !== value) onSelect(next);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open && (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => Math.min(options.length - 1, current + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => Math.max(0, current - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    }
  };

  return <div className={`nx-select ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''}`} ref={rootRef} onKeyDown={onKeyDown}>
    <button
      type="button"
      className="nx-select-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={t('Профиль обхода')}
      disabled={disabled}
      onClick={() => setOpen((current) => !current)}
    >
      <span className="nx-select-value">{value || t('Профиль не выбран')}</span>
      <span className="nx-select-caret" aria-hidden="true">
        <svg viewBox="0 0 20 20"><path d="m5.5 8 4.5 4.5L14.5 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
    </button>

    {open && <div className="nx-select-list" role="listbox" aria-label={t('Профиль обхода')} ref={listRef} tabIndex={-1}>
      {options.map((option, index) => {
        const selected = option === value;
        return <button
          key={option}
          type="button"
          role="option"
          aria-selected={selected}
          data-active={index === activeIndex}
          className={`nx-select-option ${selected ? 'is-selected' : ''} ${index === activeIndex ? 'is-active' : ''}`}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => choose(index)}
        >
          <span className="nx-select-mark" aria-hidden="true" />
          <span className="nx-select-label">{option}</span>
          {selected && <span className="nx-select-current">{t('активен')}</span>}
        </button>;
      })}
    </div>}
  </div>;
}

/**
 * Переключатели «Обход 2.0»: игровой фильтр и режим докачки YouTube WS.
 *
 * Каждая группа сохраняется отдельно: настройки живут в разных файлах-флага
 * релиза, и перезапуск модуля нужен только той группе, что изменилась.
 */
function Zapret2TogglesSection({ module, onToast }: { module: ModuleManifest; onToast: (message: string) => void }) {
  const [gameFilter, setGameFilter] = useState<Zapret2GameFilterState | null>(null);
  const [youtubeWs, setYoutubeWs] = useState<Zapret2YoutubeWsState | null>(null);
  const [savedFilter, setSavedFilter] = useState<Zapret2GameFilterState | null>(null);
  const [savedYoutube, setSavedYoutube] = useState<Zapret2YoutubeWsState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void window.nexus?.getZapret2Toggles(module.id)
      .then((next) => {
        if (cancelled) return;
        setGameFilter(next.gameFilter);
        setSavedFilter(next.gameFilter);
        setYoutubeWs(next.youtubeWs);
        setSavedYoutube(next.youtubeWs);
      })
      .catch((error) => onToast(cleanError(error)));
    return () => { cancelled = true; };
    // onToast стабилен на уровне страницы и не должен перезапрашивать состояние.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module.id]);

  const isRunning = module.status === 'running' || module.status === 'starting';
  const filterDirty = Boolean(gameFilter && savedFilter && gameFilter.mode !== savedFilter.mode);
  const youtubeDirty = Boolean(youtubeWs && savedYoutube && youtubeWs.mode !== savedYoutube.mode);

  const applyFilter = async () => {
    if (!gameFilter || busy) return;
    setBusy('game');
    try {
      await window.nexus?.setZapret2GameFilter(module.id, gameFilter);
      setSavedFilter(gameFilter);
      onToast(isRunning ? t('Настройки сохранены, модуль перезапущен') : t('Настройки сохранены'));
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(null);
    }
  };

  const applyYoutube = async () => {
    if (!youtubeWs || busy) return;
    setBusy('youtube');
    try {
      await window.nexus?.setZapret2YoutubeWs(module.id, youtubeWs);
      setSavedYoutube(youtubeWs);
      onToast(isRunning ? t('Настройки сохранены, модуль перезапущен') : t('Настройки сохранены'));
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setBusy(null);
    }
  };

  if (!gameFilter || !youtubeWs) return null;

  const gameModes: Array<{ value: Zapret2GameFilterState['mode']; title: string; hint: string }> = [
    { value: 'disabled', title: t('Выключен'), hint: t('Игровой трафик не перехватывается.') },
    { value: 'all', title: t('TCP и UDP'), hint: t('Перехватываем игровые соединения на портах 1024-65535.') },
    { value: 'tcp', title: t('Только TCP'), hint: t('Только TCP-соединения игр.') },
    { value: 'udp', title: t('Только UDP'), hint: t('Только UDP-соединения игр.') },
  ];

  const youtubeModes: Array<{ value: Zapret2YoutubeWsState['mode']; title: string; hint: string }> = [
    { value: 'ws-disorder', title: t('Основной'), hint: t('Режим по умолчанию — помогает с докачкой видео.') },
    { value: 'ws-fake', title: t('Подмена пакетов'), hint: t('Запасной режим, если основной не помог.') },
    { value: 'ws-disorder2', title: t('Другие смещения'), hint: t('Ещё один запасной режим.') },
    { value: 'disabled', title: t('Выключен'), hint: t('Стратегия докачки не применяется.') },
  ];

  return <>
    <section className="module-settings-card">
      <div className="module-settings-card-head">
        <div>
          <h3>{t('Игровой фильтр')}</h3>
          <p>{t('Перехватывает игровые порты и применяет к ним стратегии обхода. Включите, если в игре не находятся игроки или не работает мультиплеер.')}</p>
        </div>
      </div>
      <div className="tg-mode-list" role="radiogroup" aria-label={t('Игровой фильтр')}>
        {gameModes.map((mode) => (
          <button
            key={mode.value}
            type="button"
            role="radio"
            aria-checked={gameFilter.mode === mode.value}
            className={`module-strategy-option ${gameFilter.mode === mode.value ? 'is-active' : ''}`}
            onClick={() => setGameFilter((current) => (current ? { ...current, mode: mode.value } : current))}
          >
            <i className="settings-radio" />
            <span><strong>{mode.title}</strong><small>{mode.hint}</small></span>
          </button>
        ))}
      </div>
      <div className="expert-actions">
        <button type="button" className="primary-button small" disabled={!filterDirty || busy !== null} onClick={() => void applyFilter()}>
          <b>{busy === 'game' ? t('Сохранение…') : t('Применить')}</b>
        </button>
        {filterDirty && isRunning && <span className="expert-restart-note">{t('Модуль перезапустится автоматически')}</span>}
      </div>
    </section>

    <section className="module-settings-card">
      <div className="module-settings-card-head">
        <div>
          <h3>{t('Докачка видео YouTube WS')}</h3>
          <p>{t('Отдельная стратегия для загрузки видео с YouTube. Помогает, если видео не докачиваются или грузятся рывками.')}</p>
        </div>
      </div>
      <div className="tg-mode-list" role="radiogroup" aria-label={t('Докачка видео YouTube WS')}>
        {youtubeModes.map((mode) => (
          <button
            key={mode.value}
            type="button"
            role="radio"
            aria-checked={youtubeWs.mode === mode.value}
            className={`module-strategy-option ${youtubeWs.mode === mode.value ? 'is-active' : ''}`}
            onClick={() => setYoutubeWs((current) => (current ? { ...current, mode: mode.value } : current))}
          >
            <i className="settings-radio" />
            <span><strong>{mode.title}</strong><small>{mode.hint}</small></span>
          </button>
        ))}
      </div>
      <div className="expert-actions">
        <button type="button" className="primary-button small" disabled={!youtubeDirty || busy !== null} onClick={() => void applyYoutube()}>
          <b>{busy === 'youtube' ? t('Сохранение…') : t('Применить')}</b>
        </button>
        {youtubeDirty && isRunning && <span className="expert-restart-note">{t('Модуль перезапустится автоматически')}</span>}
      </div>
    </section>
  </>;
}

export function ModuleSettings({ module, onClose, onToast, onStrategyChange }: {
  module: ModuleManifest;
  onClose: () => void;
  onToast: (message: string) => void;
  onStrategyChange: (module: ModuleManifest, strategy: string) => void;
}) {
  const strategies = Object.keys(module.strategies ?? {});
  const isRunning = module.status === 'running' || module.status === 'starting';
  const [scanning, setScanning] = useState(false);
  // null — проверка ещё идёт: предупреждение не должно мелькать до ответа.
  const [elevated, setElevated] = useState<boolean | null>(null);

  useEffect(() => {
    void window.nexus?.isElevated().then(setElevated).catch(() => setElevated(null));
  }, []);

  // Профили сохраняются в манифест при установке. У пользователей, обновивших
  // NEXUS поверх старого релиза, список пуст — тогда его нужно пересобрать.
  const scanStrategies = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const next = await window.nexus?.refreshModuleStrategies(module.id);
      onToast(next ? `${t('Найдено профилей:')} ${Object.keys(next.strategies ?? {}).length}` : t('Профили не найдены'));
    } catch (error) {
      onToast(cleanError(error));
    } finally {
      setScanning(false);
    }
  };

  const activeStrategy = module.strategy && strategies.includes(module.strategy)
    ? module.strategy
    : strategies.includes(DEFAULT_STRATEGY) ? DEFAULT_STRATEGY : strategies[0] ?? '';

  return <section className="page-section module-settings-page">
    <div className="page-heading module-settings-heading">
      {/* Кнопка возврата стоит первой и слева: справа она соседствовала с
          «свернуть панель», и рука тянулась не туда. Слева — там, где её ищут. */}
      <button type="button" className="page-back-button" onClick={onClose} aria-label={t('Вернуться к модулям')}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
        <span>{t('К модулям')}</span>
      </button>
      <div>
        <span className="section-kicker">{t('НАСТРОЙКИ МОДУЛЯ')}</span>
        <h1>{module.name}</h1>
        <p>{module.description}</p>
        {module.installed_version && <p className="module-settings-version">
          Установленная версия модуля: <b>{module.installed_version}</b>
        </p>}
      </div>
    </div>

    {(module.id === 'zapret' || module.id === 'zapret2') && elevated === false && <div className="module-settings-notice is-elevation">
      <span aria-hidden="true">!</span>
      <div>
        <strong>{t('Нужны права администратора')}</strong>
        <p>{t('Модуль изменяет сетевые настройки Windows. Установленная версия запрашивает права сама — запустите NEXUS через ярлык. Это сообщение видно при запуске из папки разработки.')}</p>
      </div>
    </div>}

    {isRunning && <div className="module-settings-notice">
      <span aria-hidden="true">i</span>
      <div><strong>{t('Модуль сейчас работает')}</strong><p>{t('Новые настройки вступят в силу после перезапуска модуля.')}</p></div>
    </div>}

    {(module.id === 'zapret' || module.id === 'zapret2') && <DpiHostlistSection onToast={onToast} />}

    {(module.id === 'zapret' || module.id === 'zapret2') && strategies.length === 0 && <section className="module-settings-card">
      <div className="module-settings-card-head">
        <div>
          <h3>{t('Профиль обхода')}</h3>
          <p>{t('Профили ещё не загружены из релиза Zapret. Нажмите кнопку ниже — NEXUS найдёт их в установленном модуле.')}</p>
        </div>
      </div>
      <div className="expert-actions">
        <button type="button" className="primary-button small" disabled={scanning} onClick={() => void scanStrategies()}>
          <b>{scanning ? t('Поиск…') : t('Найти профили')}</b>
        </button>
      </div>
      <p className="dpi-host-hint">{t('Если профили не найдены, откройте «Модули» и нажмите «Проверить обновления».')}</p>
    </section>}

    {strategies.length > 0 && <section className="module-settings-card">
      <div className="module-settings-card-head">
        <div>
          <h3>{t('Профиль обхода')}</h3>
          <p>{t('Если какой-то сайт не открывается, попробуйте другой профиль. По умолчанию используется')} {DEFAULT_STRATEGY}.</p>
        </div>
        <span className="module-settings-count">{strategies.length}</span>
      </div>
      <div className="strategy-select-row">
        <StrategySelect
          options={strategies}
          value={activeStrategy}
          disabled={isRunning}
          onSelect={(strategy) => onStrategyChange(module, strategy)}
        />
      </div>
      {isRunning
        ? <p className="dpi-host-hint">{t('Остановите модуль, чтобы сменить профиль.')}</p>
        : <p className="dpi-host-hint">{t('Профили загружаются из релиза Zapret — доступны все, что в нём есть.')}</p>}
      <div className="expert-actions">
        <button type="button" className="quiet-button" disabled={scanning || isRunning} onClick={() => void scanStrategies()}>
          {scanning ? t('Поиск…') : t('Обновить список профилей')}
        </button>
      </div>
    </section>}

    {module.id === 'zapret2' && <Zapret2TogglesSection module={module} onToast={onToast} />}

    {module.id === 'tg-ws-proxy' && <TgProxySection module={module} onToast={onToast} />}

    {module.id === 'zapret' && <DpiExpertSection module={module} onToast={onToast} />}

    {module.id !== 'zapret' && module.id !== 'zapret2' && !strategies.length && <div className="empty-state">
      <span>⚙</span>
      <h3>{t('Настроек пока нет')}</h3>
      <p>{t('У этого модуля нет параметров — он работает сразу после запуска.')}</p>
    </div>}
  </section>;
}
