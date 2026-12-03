export interface InstallerStatus {
  version: string;
  resourcesDir: string | null;
  isPatched: boolean;
}

export interface InstallerApi {
  getStatus(): Promise<InstallerStatus>;
  install(): Promise<{ ok: boolean }>;
  uninstall(): Promise<{ ok: boolean }>;
  openUrl(url: string): Promise<void>;
  close(): void;
  onLog(callback: (message: string) => void): () => void;
}

declare global {
  interface Window {
    bymInstaller: InstallerApi;
  }
}
