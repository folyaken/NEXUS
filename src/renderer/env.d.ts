import type { AboutSystemInfo, AppSettings, DpiExpertOptions, DpiHostlistResult, ModuleStatusReport, TgProxyOptions, ModuleLog, ModuleManifest, NexusUpdateCheck, UpdateInfo, UserProfile, VpnDiagnostics, VpnLatencySample, VpnProfile, VpnRuntime, VpnSplitApp, Zapret2GameFilterState, Zapret2YoutubeWsState } from '../main/types';
import type { RunningApp } from '../main/running-apps';
import type { CommunityLink } from '../main/community';
import type { DnsCheckResult, DnsProviderMeasureResult } from '../main/dns-check';

declare global {
  /** Версия из package.json, подставляется на этапе сборки (см. vite.config.ts). */
  const __APP_VERSION__: string;

  interface Window {
    nexus?: {
      getModules(): Promise<ModuleManifest[]>;
      reloadModules(): Promise<ModuleManifest[]>;
      startModule(id: string): Promise<ModuleManifest>;
      stopModule(id: string): Promise<ModuleManifest>;
      setModuleStrategy(id: string, strategy: string): Promise<ModuleManifest>;
      setModuleExtraArgs(id: string, options: DpiExpertOptions): Promise<ModuleManifest>;
      setTgProxyOptions(id: string, options: TgProxyOptions): Promise<ModuleManifest>;
      checkModuleStatus(id: string): Promise<ModuleStatusReport>;
      refreshModuleStrategies(id: string): Promise<ModuleManifest>;
      getZapret2Toggles(id: string): Promise<{ gameFilter: Zapret2GameFilterState; youtubeWs: Zapret2YoutubeWsState }>;
      setZapret2GameFilter(id: string, input: Partial<Zapret2GameFilterState>): Promise<void>;
      setZapret2YoutubeWs(id: string, input: Partial<Zapret2YoutubeWsState>): Promise<void>;
      isElevated(): Promise<boolean>;
      getDpiHosts(): Promise<string[]>;
      addDpiHost(host: string): Promise<DpiHostlistResult>;
      removeDpiHost(host: string): Promise<DpiHostlistResult>;
      getLogs(id?: string): Promise<ModuleLog[]>;
      /** Открывает папку с логами в проводнике; возвращает текст ошибки или null. */
      openLogsFolder(): Promise<string | null>;
      getUpdates(): Promise<UpdateInfo[]>;
      syncUpdates(): Promise<UpdateInfo[]>;
      getProfile(): Promise<UserProfile>;
      saveProfile(name: string): Promise<UserProfile>;
      getAboutInfo(): Promise<AboutSystemInfo>;
      getCommunityLinks(): Promise<CommunityLink[]>;
      openCommunityLink(url: string): Promise<boolean>;
      checkNexusUpdate(): Promise<NexusUpdateCheck>;
      downloadNexusUpdate(): Promise<NexusUpdateCheck>;
      installNexusUpdate(): Promise<NexusUpdateCheck>;
      getNexusUpdateState(): Promise<NexusUpdateCheck>;
      onNexusUpdateChanged(callback: (state: NexusUpdateCheck) => void): () => void;
      getSettings(): Promise<AppSettings>;
      saveSettings(settings: AppSettings): Promise<AppSettings>;
      getLastScan(): Promise<string | null>;
      minimizeWindow(): Promise<void>;
      toggleMaximize(): Promise<boolean>;
      isMaximized(): Promise<boolean>;
      closeWindow(): Promise<void>;
      getVpn(): Promise<{ profiles: VpnProfile[]; runtime: VpnRuntime }>;
      getVpnDiagnostics(profileId?: string | null): Promise<VpnDiagnostics>;
      importVpn(link: string, name?: string): Promise<VpnProfile[]>;
      refreshVpn(url?: string): Promise<number>;
      removeVpn(id: string): Promise<void>;
      removeVpnSubscription(url: string): Promise<void>;
      pickVpnApps(): Promise<VpnSplitApp[]>;
      checkDns(server: string): Promise<DnsCheckResult>;
      checkCurrentDns(): Promise<DnsCheckResult | null>;
      measureDnsProviders(): Promise<DnsProviderMeasureResult[]>;
      exportRoutingRules(): Promise<{ saved: boolean; path?: string }>;
      importRoutingRules(): Promise<{ added: number; skipped: number; error?: string }>;
      /** Собирает отчёт о сети (прокси, адаптеры, маршруты) в журнал NEXUS. */
      netDiagnose(): Promise<boolean>;
      listRunningApps(): Promise<RunningApp[]>;
      connectVpn(id: string): Promise<VpnRuntime>;
      disconnectVpn(): Promise<VpnRuntime>;
      switchVpnMode(mode: 'proxy' | 'tun'): Promise<VpnRuntime>;
      ensureVpnCore(): Promise<void>;
      pingVpn(): Promise<VpnProfile[]>;
      sampleVpnLatency(): Promise<VpnLatencySample | null>;
      onModulesChanged(callback: (modules: ModuleManifest[]) => void): () => void;
      onLog(callback: (log: ModuleLog) => void): () => void;
      onUpdatesChanged(callback: (updates: UpdateInfo[]) => void): () => void;
      onMaximized(callback: (value: boolean) => void): () => void;
      onScan(callback: (stamp: string) => void): () => void;
      onVpnChanged(callback: (snapshot: { profiles: VpnProfile[]; runtime: VpnRuntime }) => void): () => void;
    };
  }
}

export {};
