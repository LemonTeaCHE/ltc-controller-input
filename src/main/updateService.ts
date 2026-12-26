import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import {
  AppDistributionKind,
  AppInfo,
  ReleaseAssetInfo,
  UpdateState,
} from '../shared/types';

export const GITHUB_OWNER = 'LemonTeaCHE';
export const GITHUB_REPO = 'ltc-controller-input';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver {
  const cleaned = normalizeVersion(raw);
  const [corePart, prePart] = cleaned.split('-', 2);
  const nums = (corePart ?? '0.0.0').split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease: prePart ? prePart.split('.').filter(Boolean) : [],
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai) ? parseInt(ai, 10) : null;
    const bNum = /^\d+$/.test(bi) ? parseInt(bi, 10) : null;
    if (aNum !== null && bNum !== null) {
      return aNum > bNum ? 1 : -1;
    }
    if (aNum !== null) return -1;
    if (bNum !== null) return 1;
    return ai > bi ? 1 : -1;
  }
  return 0;
}

export function detectDistribution(
  isPackaged: boolean,
  env: NodeJS.ProcessEnv = process.env,
): AppDistributionKind {
  if (!isPackaged) return 'development';
  if (env.PORTABLE_EXECUTABLE_FILE && env.PORTABLE_EXECUTABLE_FILE.trim().length > 0) {
    return 'portable';
  }
  return 'installed';
}

export function isSafeGithubDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function selectReleaseAsset(
  assets: ReleaseAssetInfo[],
  distribution: AppDistributionKind,
): ReleaseAssetInfo | null {
  const exeAssets = assets.filter(
    (a) => a.name.toLowerCase().endsWith('.exe') && isSafeGithubDownloadUrl(a.downloadUrl),
  );
  if (exeAssets.length === 0) return null;

  const portable = exeAssets.find((a) => a.name.toLowerCase().includes('portable'));
  const setup = exeAssets.find((a) => a.name.toLowerCase().includes('setup'));

  if (distribution === 'portable') {
    return portable ?? setup ?? exeAssets[0];
  }
  return setup ?? portable ?? exeAssets[0];
}

interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
}

export class UpdateService {
  private readonly currentVersion: string;
  private readonly distribution: AppDistributionKind;
  private readonly tempDir: string;
  private readonly fetchFn: (input: string, init?: RequestInit) => Promise<Response>;
  private readonly onStateChange: (state: UpdateState) => void;

  private state: UpdateState;
  private downloadAbort: AbortController | null = null;

  constructor(options: {
    currentVersion: string;
    isPackaged: boolean;
    tempDir?: string;
    fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
    onStateChange: (state: UpdateState) => void;
  }) {
    this.currentVersion = normalizeVersion(options.currentVersion);
    this.distribution = detectDistribution(options.isPackaged);
    this.tempDir = path.join(options.tempDir ?? os.tmpdir(), 'ltc-controller-input-updates');
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
    this.onStateChange = options.onStateChange;

    this.state = {
      phase: 'idle',
      currentVersion: this.currentVersion,
      latestVersion: null,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: null,
      publishedAt: null,
      asset: null,
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      downloadedFilePath: null,
      lastCheckedAt: null,
      error: null,
    };
  }

  public getAppInfo(): AppInfo {
    return {
      name: 'LTC Controller Input',
      version: this.currentVersion,
      distribution: this.distribution,
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron ?? '-',
      chromeVersion: process.versions.chrome ?? '-',
      nodeVersion: process.versions.node ?? '-',
      repoUrl: GITHUB_REPO_URL,
      releasesUrl: GITHUB_RELEASES_URL,
      license: 'MIT',
    };
  }

  public getState(): UpdateState {
    return { ...this.state };
  }

  private setState(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.getState());
    return this.getState();
  }

  public async checkForUpdates(): Promise<UpdateState> {
    if (this.state.phase === 'checking' || this.state.phase === 'downloading') {
      return this.getState();
    }

    this.setState({ phase: 'checking', error: null });

    try {
      const res = await this.fetchFn(GITHUB_LATEST_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `LTC-Controller-Input/${this.currentVersion}`,
        },
        signal: AbortSignal.timeout(15000),
      });

      if (res.status === 404) {
        return this.setState({
          phase: 'up_to_date',
          latestVersion: this.currentVersion,
          lastCheckedAt: Date.now(),
          error: null,
        });
      }

      if (res.status === 403) {
        return this.setState({
          phase: 'error',
          lastCheckedAt: Date.now(),
          error: 'GitHub API 请求频率受限，请稍后重试或直接打开 Releases 页面查看',
        });
      }

      if (!res.ok) {
        return this.setState({
          phase: 'error',
          lastCheckedAt: Date.now(),
          error: `检查更新失败（HTTP ${res.status}）`,
        });
      }

      const payload = (await res.json()) as GithubReleasePayload;
      const latestVersion = normalizeVersion(payload.tag_name ?? '');
      if (!latestVersion) {
        return this.setState({
          phase: 'error',
          lastCheckedAt: Date.now(),
          error: '未能解析最新发布版本号',
        });
      }

      const assets: ReleaseAssetInfo[] = (payload.assets ?? [])
        .filter((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string')
        .map((a) => ({
          name: a.name as string,
          downloadUrl: a.browser_download_url as string,
          size: typeof a.size === 'number' ? a.size : 0,
        }));

      const matchedAsset = selectReleaseAsset(assets, this.distribution);
      const isNewer = compareSemver(latestVersion, this.currentVersion) > 0;

      if (!isNewer) {
        return this.setState({
          phase: 'up_to_date',
          latestVersion,
          releaseName: payload.name ?? `v${latestVersion}`,
          releaseNotes: payload.body ?? null,
          releaseUrl: payload.html_url ?? GITHUB_RELEASES_URL,
          publishedAt: payload.published_at ?? null,
          asset: matchedAsset,
          lastCheckedAt: Date.now(),
          error: null,
        });
      }

      return this.setState({
        phase: 'available',
        latestVersion,
        releaseName: payload.name ?? `v${latestVersion}`,
        releaseNotes: payload.body ?? null,
        releaseUrl: payload.html_url ?? GITHUB_RELEASES_URL,
        publishedAt: payload.published_at ?? null,
        asset: matchedAsset,
        downloadProgress: 0,
        downloadedBytes: 0,
        totalBytes: matchedAsset?.size ?? 0,
        downloadedFilePath: null,
        lastCheckedAt: Date.now(),
        error: null,
      });
    } catch (err) {
      return this.setState({
        phase: 'error',
        lastCheckedAt: Date.now(),
        error: `网络连接失败：${(err as Error).message}`,
      });
    }
  }

  public async downloadUpdate(): Promise<UpdateState> {
    const asset = this.state.asset;
    if (!asset) {
      return this.setState({
        phase: 'error',
        error: '当前版本未找到可下载的 Windows 安装包，请前往 Releases 页面手动获取',
      });
    }

    if (!isSafeGithubDownloadUrl(asset.downloadUrl)) {
      return this.setState({
        phase: 'error',
        error: '更新包下载地址不在受信任的 GitHub 域名范围内',
      });
    }

    if (this.state.phase === 'downloading') {
      return this.getState();
    }

    const abort = new AbortController();
    this.downloadAbort = abort;

    const safeName = path.basename(asset.name).replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetFile = path.join(this.tempDir, safeName);
    const partFile = `${targetFile}.part`;

    this.setState({
      phase: 'downloading',
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: asset.size,
      downloadedFilePath: null,
      error: null,
    });

    try {
      fs.mkdirSync(this.tempDir, { recursive: true });
      const res = await this.fetchFn(asset.downloadUrl, {
        headers: {
          'User-Agent': `LTC-Controller-Input/${this.currentVersion}`,
        },
        redirect: 'follow',
        signal: abort.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`下载失败（HTTP ${res.status}）`);
      }

      const contentLenHeader = res.headers.get('content-length');
      const totalBytes = contentLenHeader ? parseInt(contentLenHeader, 10) || asset.size : asset.size;
      const writer = fs.createWriteStream(partFile);
      const reader = res.body.getReader();

      let downloadedBytes = 0;
      let lastEmitAt = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;

          if (!writer.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => writer.once('drain', resolve));
          }
          downloadedBytes += value.byteLength;

          const now = Date.now();
          if (now - lastEmitAt >= 120) {
            lastEmitAt = now;
            const progress =
              totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
            this.setState({
              downloadProgress: progress,
              downloadedBytes,
              totalBytes,
            });
          }
        }
        await new Promise<void>((resolve, reject) => {
          writer.end(() => resolve());
          writer.on('error', reject);
        });
      } catch (streamErr) {
        writer.destroy();
        try {
          if (fs.existsSync(partFile)) fs.unlinkSync(partFile);
        } catch {
        }
        throw streamErr;
      }

      // Verify PE header ("MZ") and reasonable size before accepting the executable.
      const stat = fs.statSync(partFile);
      const header = Buffer.alloc(2);
      const fd = fs.openSync(partFile, 'r');
      try {
        fs.readSync(fd, header, 0, 2, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (stat.size < 100 * 1024 || header[0] !== 0x4d || header[1] !== 0x5a) {
        fs.unlinkSync(partFile);
        throw new Error('下载的文件校验失败（非有效 Windows 可执行程序）');
      }

      if (fs.existsSync(targetFile)) {
        fs.unlinkSync(targetFile);
      }
      fs.renameSync(partFile, targetFile);

      return this.setState({
        phase: 'downloaded',
        downloadProgress: 100,
        downloadedBytes: stat.size,
        totalBytes: stat.size,
        downloadedFilePath: targetFile,
        error: null,
      });
    } catch (err) {
      if (abort.signal.aborted) {
        return this.setState({
          phase: 'available',
          downloadProgress: 0,
          downloadedBytes: 0,
          error: null,
        });
      }
      return this.setState({
        phase: 'error',
        error: (err as Error).message,
      });
    } finally {
      this.downloadAbort = null;
    }
  }

  public cancelDownload(): UpdateState {
    if (this.downloadAbort) {
      this.downloadAbort.abort();
      this.downloadAbort = null;
    }
    return this.getState();
  }

  public installDownloadedUpdate(onRequestQuit: () => void): { ok: boolean; error?: string } {
    const filePath = this.state.downloadedFilePath;
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: '未找到已下载的更新文件，请重新下载' };
    }

    try {
      this.setState({ phase: 'installing', error: null });

      const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
      const isPortableAsset = path.basename(filePath).toLowerCase().includes('portable');

      if (this.distribution === 'portable' && portableExe && isPortableAsset) {
        const scriptPath = path.join(this.tempDir, `apply-update-${Date.now()}.cmd`);
        const escapedSrc = filePath.replace(/"/g, '""');
        const escapedDst = portableExe.replace(/"/g, '""');
        const scriptContent = [
          '@echo off',
          'setlocal',
          'set /a tries=0',
          'ping 127.0.0.1 -n 3 >nul',
          ':retry',
          `move /Y "${escapedSrc}" "${escapedDst}" >nul 2>&1`,
          'if errorlevel 1 (',
          '  set /a tries+=1',
          '  if %tries% GEQ 15 goto end',
          '  ping 127.0.0.1 -n 2 >nul',
          '  goto retry',
          ')',
          `start "" "${escapedDst}"`,
          ':end',
          'del "%~f0"',
        ].join('\r\n');
        fs.writeFileSync(scriptPath, scriptContent, 'utf-8');

        const child = spawn('cmd.exe', ['/c', scriptPath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.unref();
        onRequestQuit();
        return { ok: true };
      }

      const installer = spawn(filePath, [], {
        detached: true,
        stdio: 'ignore',
      });
      installer.unref();
      if (this.distribution !== 'development') {
        onRequestQuit();
      }
      return { ok: true };
    } catch (err) {
      const msg = `启动更新程序失败：${(err as Error).message}`;
      this.setState({ phase: 'error', error: msg });
      return { ok: false, error: msg };
    }
  }

  public dispose(): void {
    this.cancelDownload();
  }
}
