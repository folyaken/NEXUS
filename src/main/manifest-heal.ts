/**
 * Синхронизация манифестов модулей со штатным описанием из установщика.
 *
 * Модули работают из `userData`, куда манифесты копируются при первом запуске.
 * Раньше существующий файл не обновлялся, и после обновления приложения
 * пользователь видел старое описание модуля («Новое ядро zapret2…» вместо
 * нового), а иногда и старый путь запуска ядра. Здесь штатный манифест из
 * установщика переносит свои поля в пользовательский, а состояние пользователя
 * (включён/выключен, выбранная стратегия, версия ядра) остаётся как было.
 */

export interface ManifestLike {
  id?: string;
  name?: string;
  category?: string;
  description?: string;
  icon?: string;
  [key: string]: unknown;
}

/**
 * Поля рабочего состояния: их штатный манифест не перетирает.
 *
 * enabled/status/pid — отметки пользователя и живое состояние, strategy и
 * strategies выбираются в интерфейсе, installed_version выставляется апдейтером
 * при установке ядра.
 */
const USER_STATE_FIELDS = ['enabled', 'status', 'pid', 'strategy', 'strategies', 'installed_version'] as const;

/** Похоже ли, что манифест — «огрызок» апдейтера: имени нет или имя равно id. */
export function isStubManifest(manifest: ManifestLike): boolean {
  return !manifest.name || manifest.name === manifest.id;
}

/**
 * Возвращает пользовательский манифест, обновлённый полями штатного, либо
 * null, если менять нечего (штатный пустой или расхождений нет).
 *
 * Штатный манифест — источник правды для описания модуля и путей запуска;
 * поля из USER_STATE_FIELDS всегда берутся из пользовательского манифеста.
 */
export function syncBundledManifest(user: ManifestLike, bundled: ManifestLike): ManifestLike | null {
  if (!bundled || !bundled.name) return null;
  const userState: Record<string, unknown> = {};
  for (const field of USER_STATE_FIELDS) {
    if (field in user) userState[field] = user[field];
  }
  const merged: ManifestLike = { ...user, ...bundled, ...userState };
  const changed = Object.keys(merged).some(
    (key) => JSON.stringify(merged[key]) !== JSON.stringify(user[key]),
  );
  return changed ? merged : null;
}
