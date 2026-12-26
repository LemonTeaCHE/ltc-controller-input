import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { DriverCapabilities, DriverSetupState } from '../shared/types';
import { isSafeGithubDownloadUrl } from './updateService';

const VIGEM_API_URL = 'https://api.github.com/repos/nefarius/ViGEmBus/releases/latest';
const HIDHIDE_API_URL = 'https://api.github.com/repos/nefarius/HidHide/releases/latest';

// Official pinned fallbacks in case GitHub API anonymous rate limit (HTTP 403) is hit.
const VIGEM_FALLBACK_ASSET: DriverAsset = {
  name: 'ViGEmBus_1.22.0_x64_x86_arm64.exe',
  downloadUrl:
    'https://github.com/nefarius/ViGEmBus/releases/download/v1.22.0/ViGEmBus_1.22.0_x64_x86_arm64.exe',
  size: 0,
};

const HIDHIDE_FALLBACK_ASSET: DriverAsset = {
  name: 'HidHide_1.5.230_x64.exe',
  downloadUrl:
    'https://github.com/nefarius/HidHide/releases/download/v1.5.230.0/HidHide_1.5.230_x64.exe',
  size: 0,
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface DriverAsset {
  name: string;
  downloadUrl: string;
  size: number;
}

export function selectInstallerAsset(
  assets: DriverAsset[],
  arch: string = process.arch,
): DriverAsset | null {
  const safe = assets.filter((a) => {
    const lower = a.name.toLowerCase();
    return (
      (lower.endsWith('.exe') || lower.endsWith('.msi')) &&
      !lower.includes('debug') &&
      !lower.includes('pdb') &&
      isSafeGithubDownloadUrl(a.downloadUrl)
    );
  });
  if (safe.length === 0) return null;

  const isArm = arch === 'arm64';
  const archMatched = safe.filter((a) => {
    const lower = a.name.toLowerCase();
    return isArm ? lower.includes('arm64') : lower.includes('x64');
  });
  const pool = archMatched.length > 0 ? archMatched : safe;

  return (
    pool.find((a) => a.name.toLowerCase().endsWith('.exe')) ??
    pool.find((a) => a.name.toLowerCase().endsWith('.msi')) ??
    pool[0]
  );
}

export function isAcceptableMsiExitCode(code: number): boolean {
  // 0 = success, 3010 = success (reboot required), 1638 = newer version already installed, 1641 = restart initiated
  return code === 0 || code === 3010 || code === 1638 || code === 1641;
}

function escapeBatchArg(raw: string): string {
  // Inside double quotes in cmd.exe, '&' is literal and required by Windows device instance IDs (VID_xxxx&PID_xxxx).
  return raw.replace(/["\r\n%|<>^]/g, '');
}

export function buildElevatedInstallScript(options: {
  vigemInstallerPath?: string;
  hidHideInstallerPath?: string;
  appExecPath: string;
  physicalDeviceIds: string[];
  resultFilePath: string;
}): string {
  const lines: string[] = [
    '@echo off',
    'setlocal EnableExtensions',
    'set "EXIT_VIGEM=0"',
    'set "EXIT_HIDHIDE=0"',
    'set "REBOOT_NEEDED=0"',
  ];

  if (options.vigemInstallerPath) {
    const p = escapeBatchArg(options.vigemInstallerPath);
    if (p.toLowerCase().endsWith('.msi')) {
      lines.push(`msiexec.exe /i "${p}" /qn /norestart`);
    } else {
      lines.push(`"${p}" /exenoui /qn /norestart`);
    }
    lines.push('set "EXIT_VIGEM=%ERRORLEVEL%"');
    lines.push('if "%EXIT_VIGEM%"=="3010" set "REBOOT_NEEDED=1"');
  }

  if (options.hidHideInstallerPath) {
    const p = escapeBatchArg(options.hidHideInstallerPath);
    if (p.toLowerCase().endsWith('.msi')) {
      lines.push(`msiexec.exe /i "${p}" /qn /norestart`);
    } else {
      lines.push(`"${p}" /exenoui /qn /norestart`);
    }
    lines.push('set "EXIT_HIDHIDE=%ERRORLEVEL%"');
    lines.push('if "%EXIT_HIDHIDE%"=="3010" set "REBOOT_NEEDED=1"');
  }

  const safeAppPath = escapeBatchArg(options.appExecPath);
  const safeDeviceIds = options.physicalDeviceIds
    .map((id) => escapeBatchArg(id.trim()))
    .filter((id) => id.length > 0);
  // Cycle parent-most USB/XnaComposite nodes first so the entire child subtree rebuilds with HidHide attached.
  const orderedRestartIds = [...safeDeviceIds].reverse();

  lines.push('ping 127.0.0.1 -n 2 >nul');
  lines.push('set "HHCLI=%ProgramFiles%\\Nefarius Software Solutions\\HidHide\\x64\\HidHideCLI.exe"');
  lines.push('if exist "%HHCLI%" (');
  if (safeAppPath) {
    lines.push(`  "%HHCLI%" --app-reg "${safeAppPath}" >nul 2>&1`);
  }
  for (const id of safeDeviceIds) {
    lines.push(`  "%HHCLI%" --dev-hide "${id}" >nul 2>&1`);
  }
  if (safeDeviceIds.length > 0) {
    lines.push('  "%HHCLI%" --cloak-on >nul 2>&1');
  }
  lines.push(')');

  for (const id of orderedRestartIds) {
    lines.push(`pnputil.exe /disable-device "${id}" >nul 2>&1`);
  }
  if (orderedRestartIds.length > 0) {
    lines.push('ping 127.0.0.1 -n 2 >nul');
  }
  for (const id of orderedRestartIds) {
    lines.push(`pnputil.exe /enable-device "${id}" >nul 2>&1`);
  }
  lines.push('pnputil.exe /scan-devices >nul 2>&1');

  const safeResult = escapeBatchArg(options.resultFilePath);
  lines.push('(');
  lines.push('  echo EXIT_VIGEM=%EXIT_VIGEM%');
  lines.push('  echo EXIT_HIDHIDE=%EXIT_HIDHIDE%');
  lines.push('  echo REBOOT_NEEDED=%REBOOT_NEEDED%');
  lines.push(`) > "${safeResult}"`);
  lines.push('exit /b 0');

  return lines.join('\r\n');
}

export function buildElevatedUninstallScript(options: {
  appExecPath: string;
  physicalDeviceIds: string[];
  resultFilePath: string;
}): string {
  const escPs = (s: string) => s.replace(/'/g, "''");
  const devList = options.physicalDeviceIds
    .map((id) => `'${escPs(id.trim())}'`)
    .filter((s) => s.length > 2)
    .join(', ');

  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    '$rebootNeeded = 0',
    "$hh = Join-Path $env:ProgramFiles 'Nefarius Software Solutions\\HidHide\\x64\\HidHideCLI.exe'",
    'if (Test-Path $hh) {',
    '  & $hh --cloak-off | Out-Null',
    `  & $hh --app-unreg '${escPs(options.appExecPath)}' | Out-Null`,
    '}',
    "$roots = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')",
    '$codes = New-Object System.Collections.Generic.HashSet[string]',
    'foreach ($root in $roots) {',
    '  Get-ItemProperty $root | Where-Object { $_.DisplayName -match \'HidHide|ViGEmBus|Virtual Gamepad Emulation Bus\' } | ForEach-Object {',
    '    $src = "$($_.PSChildName) $($_.UninstallString)"',
    "    if ($src -match '\\{[0-9A-Fa-f\\-]{36}\\}') { [void]$codes.Add($Matches[0]) }",
    '  }',
    '}',
    'foreach ($code in $codes) {',
    '  $p = Start-Process msiexec.exe -ArgumentList @(\'/x\', $code, \'/qn\', \'/norestart\') -Wait -PassThru -WindowStyle Hidden',
    '  if ($p.ExitCode -eq 3010) { $rebootNeeded = 1 }',
    '}',
    `$devIds = @(${devList})`,
    'foreach ($id in $devIds) {',
    '  if ($id) { & pnputil.exe /restart-device $id | Out-Null }',
    '}',
    '& pnputil.exe /scan-devices | Out-Null',
    `@("UNINSTALLED=1", "REBOOT_NEEDED=$rebootNeeded") | Set-Content -Path '${escPs(options.resultFilePath)}' -Encoding ASCII`,
  ].join('\r\n');
}

export function parseSetupResultText(raw: string): {
  vigemExit: number;
  hidHideExit: number;
  rebootNeeded: boolean;
} {
  let vigemExit = 0;
  let hidHideExit = 0;
  let rebootNeeded = false;

  for (const line of raw.split(/\r?\n/)) {
    const [k, v] = line.split('=').map((s) => s.trim());
    if (k === 'EXIT_VIGEM') vigemExit = parseInt(v ?? '0', 10) || 0;
    if (k === 'EXIT_HIDHIDE') hidHideExit = parseInt(v ?? '0', 10) || 0;
    if (k === 'REBOOT_NEEDED') rebootNeeded = v === '1';
  }
  return { vigemExit, hidHideExit, rebootNeeded };
}

function verifyExecutableFile(filePath: string): boolean {
  const stat = fs.statSync(filePath);
  if (stat.size < 100 * 1024) return false;
  const header = Buffer.alloc(4);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, header, 0, 4, 0);
  } finally {
    fs.closeSync(fd);
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.msi')) {
    return (
      header[0] === 0xd0 &&
      header[1] === 0xcf &&
      header[2] === 0x11 &&
      header[3] === 0xe0
    );
  }
  return header[0] === 0x4d && header[1] === 0x5a; // "MZ"
}

export class DriverSetupService {
  private readonly tempDir: string;
  private readonly appVersion: string;
  private readonly fetchFn: FetchLike;
  private readonly onStateChange: (state: DriverSetupState) => void;
  private state: DriverSetupState = {
    phase: 'idle',
    progress: 0,
    message: '',
    error: null,
  };
  private busy = false;

  constructor(options: {
    appVersion: string;
    tempDir?: string;
    fetchFn?: FetchLike;
    onStateChange: (state: DriverSetupState) => void;
  }) {
    this.appVersion = options.appVersion;
    this.tempDir = path.join(options.tempDir ?? os.tmpdir(), 'ltc-controller-input-shield-setup');
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
    this.onStateChange = options.onStateChange;
  }

  public getState(): DriverSetupState {
    return { ...this.state };
  }

  private setState(patch: Partial<DriverSetupState>): DriverSetupState {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.getState());
    return this.getState();
  }

  private async resolveLatestAsset(apiUrl: string, fallback: DriverAsset): Promise<DriverAsset> {
    try {
      const res = await this.fetchFn(apiUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `LTC-Controller-Input/${this.appVersion}`,
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return fallback;
      const payload = (await res.json()) as {
        assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
      };
      const assets: DriverAsset[] = (payload.assets ?? [])
        .filter((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string')
        .map((a) => ({
          name: a.name as string,
          downloadUrl: a.browser_download_url as string,
          size: typeof a.size === 'number' ? a.size : 0,
        }));
      return selectInstallerAsset(assets) ?? fallback;
    } catch {
      return fallback;
    }
  }

  private async downloadFile(
    asset: DriverAsset,
    progressBase: number,
    progressSpan: number,
  ): Promise<string> {
    if (!isSafeGithubDownloadUrl(asset.downloadUrl)) {
      throw new Error('组件下载地址校验未通过');
    }
    fs.mkdirSync(this.tempDir, { recursive: true });
    const safeName = path.basename(asset.name).replace(/[^a-zA-Z0-9._-]/g, '_');
    const finalPath = path.join(this.tempDir, safeName);
    const partPath = `${finalPath}.part`;

    // Reuse previously downloaded verified file if present.
    if (fs.existsSync(finalPath) && verifyExecutableFile(finalPath)) {
      this.setState({ progress: Math.round(progressBase + progressSpan) });
      return finalPath;
    }

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.fetchFn(asset.downloadUrl, {
          headers: { 'User-Agent': `LTC-Controller-Input/${this.appVersion}` },
          redirect: 'follow',
          signal: AbortSignal.timeout(180000),
        });
        if (!res.ok || !res.body) {
          throw new Error(`${asset.name} 下载失败（HTTP ${res.status}）`);
        }

        const headerLen = res.headers.get('content-length');
        const total = headerLen ? parseInt(headerLen, 10) || asset.size : asset.size;
        const writer = fs.createWriteStream(partPath);
        const reader = res.body.getReader();

        let downloaded = 0;
        let lastEmit = 0;

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            if (!writer.write(Buffer.from(value))) {
              await new Promise<void>((resolve) => writer.once('drain', resolve));
            }
            downloaded += value.byteLength;
            const now = Date.now();
            if (now - lastEmit >= 120) {
              lastEmit = now;
              const frac = total > 0 ? Math.min(1, downloaded / total) : 0.5;
              this.setState({
                progress: Math.round(progressBase + frac * progressSpan),
              });
            }
          }
          await new Promise<void>((resolve, reject) => {
            writer.end(() => resolve());
            writer.on('error', reject);
          });
        } catch (err) {
          writer.destroy();
          try {
            if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
          } catch {
          }
          throw err;
        }

        if (!verifyExecutableFile(partPath)) {
          try {
            fs.unlinkSync(partPath);
          } catch {
          }
          throw new Error(`${asset.name} 校验失败，请检查网络后重试`);
        }

        if (fs.existsSync(finalPath)) {
          fs.unlinkSync(finalPath);
        }
        fs.renameSync(partPath, finalPath);
        this.setState({ progress: Math.round(progressBase + progressSpan) });
        return finalPath;
      } catch (err) {
        lastErr = err as Error;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
        }
      }
    }
    throw lastErr ?? new Error(`${asset.name} 下载失败`);
  }

  private runElevatedBatch(scriptContent: string, resultPath: string): Promise<boolean> {
    return new Promise((resolve) => {
      fs.mkdirSync(this.tempDir, { recursive: true });
      const scriptPath = path.join(this.tempDir, `shield-setup-${Date.now()}.cmd`);
      fs.writeFileSync(scriptPath, scriptContent, 'utf-8');

      const psArg = `Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','"${scriptPath}"' -Verb RunAs -Wait -WindowStyle Hidden`;
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psArg],
        { windowsHide: true, stdio: 'ignore' },
      );

      child.on('error', () => {
        try {
          if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        } catch {
        }
        resolve(false);
      });

      child.on('exit', (code) => {
        try {
          if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        } catch {
        }
        resolve(code === 0 && fs.existsSync(resultPath));
      });
    });
  }

  private runElevatedPowerShell(scriptContent: string, resultPath: string): Promise<boolean> {
    return new Promise((resolve) => {
      fs.mkdirSync(this.tempDir, { recursive: true });
      const psPath = path.join(this.tempDir, `shield-uninstall-${Date.now()}.ps1`);
      fs.writeFileSync(psPath, scriptContent, 'utf-8');

      const psArg = `Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','"${psPath}"' -Verb RunAs -Wait -WindowStyle Hidden`;
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psArg],
        { windowsHide: true, stdio: 'ignore' },
      );

      child.on('error', () => {
        try {
          if (fs.existsSync(psPath)) fs.unlinkSync(psPath);
        } catch {
        }
        resolve(false);
      });

      child.on('exit', (code) => {
        try {
          if (fs.existsSync(psPath)) fs.unlinkSync(psPath);
        } catch {
        }
        resolve(code === 0 && fs.existsSync(resultPath));
      });
    });
  }

  public async installAndActivate(options: {
    currentCapabilities: DriverCapabilities;
    physicalDeviceIds: string[];
    onPauseBeforeRestart?: () => void;
    onReprobeAndActivate: () => DriverCapabilities;
  }): Promise<DriverSetupState> {
    if (this.busy) return this.getState();
    if (process.platform !== 'win32') {
      return this.setState({
        phase: 'error',
        progress: 0,
        message: '',
        error: '仅支持 Windows 系统',
      });
    }

    this.busy = true;
    try {
      const needVigem = !options.currentCapabilities.vigemInstalled;
      const needHidHide = !options.currentCapabilities.hidHideAccessible;

      let vigemPath: string | undefined;
      let hidHidePath: string | undefined;

      if (needVigem || needHidHide) {
        this.setState({
          phase: 'fetching',
          progress: 5,
          message: '正在获取防误触组件...',
          error: null,
        });

        const [vigemAsset, hidHideAsset] = await Promise.all([
          needVigem ? this.resolveLatestAsset(VIGEM_API_URL, VIGEM_FALLBACK_ASSET) : Promise.resolve(null),
          needHidHide ? this.resolveLatestAsset(HIDHIDE_API_URL, HIDHIDE_FALLBACK_ASSET) : Promise.resolve(null),
        ]);

        this.setState({
          phase: 'downloading',
          progress: 12,
          message: '正在下载官方签名组件...',
          error: null,
        });

        const tasks = (vigemAsset ? 1 : 0) + (hidHideAsset ? 1 : 0);
        const span = tasks > 0 ? Math.floor(58 / tasks) : 58;
        let cursor = 12;

        if (vigemAsset) {
          vigemPath = await this.downloadFile(vigemAsset, cursor, span);
          cursor += span;
        }
        if (hidHideAsset) {
          hidHidePath = await this.downloadFile(hidHideAsset, cursor, span);
          cursor += span;
        }
      }

      this.setState({
        phase: 'installing',
        progress: 78,
        message: '请在弹出的系统窗口中点击“是”以完成静默启用...',
        error: null,
      });

      const resultPath = path.join(this.tempDir, `result-${Date.now()}.txt`);
      const script = buildElevatedInstallScript({
        vigemInstallerPath: vigemPath,
        hidHideInstallerPath: hidHidePath,
        appExecPath: process.execPath,
        physicalDeviceIds: options.physicalDeviceIds,
        resultFilePath: resultPath,
      });

      options.onPauseBeforeRestart?.();

      const ok = await this.runElevatedBatch(script, resultPath);
      if (!ok) {
        options.onReprobeAndActivate();
        return this.setState({
          phase: 'idle',
          progress: 0,
          message: '',
          error: '已取消管理员授权，当前继续使用基础拦截',
        });
      }

      let parsed = { vigemExit: 0, hidHideExit: 0, rebootNeeded: false };
      try {
        const raw = fs.readFileSync(resultPath, 'utf-8');
        parsed = parseSetupResultText(raw);
      } finally {
        try {
          if (fs.existsSync(resultPath)) fs.unlinkSync(resultPath);
        } catch {
        }
      }

      if (
        (vigemPath && !isAcceptableMsiExitCode(parsed.vigemExit)) ||
        (hidHidePath && !isAcceptableMsiExitCode(parsed.hidHideExit))
      ) {
        return this.setState({
          phase: 'error',
          progress: 0,
          message: '',
          error: `组件安装未成功（代码 ${parsed.vigemExit}/${parsed.hidHideExit}）`,
        });
      }

      this.setState({
        phase: 'activating',
        progress: 92,
        message: '正在接管手柄...',
        error: null,
      });

      // Give Windows PnP a moment after disable/enable cycle before probing.
      await new Promise((r) => setTimeout(r, 1200));
      const nextCaps = options.onReprobeAndActivate();

      if (nextCaps.hidHideAccessible && nextCaps.vigemInstalled) {
        if (options.physicalDeviceIds.length > 0 && !nextCaps.physicalStackAttached) {
          return this.setState({
            phase: 'replug_required',
            progress: 100,
            message: '组件已就绪，请重新插拔一次手柄（或重启手柄）即可生效',
            error: null,
          });
        }
        return this.setState({
          phase: 'completed',
          progress: 100,
          message: '全游戏防误触已启用',
          error: null,
        });
      }

      if (parsed.rebootNeeded || !nextCaps.hidHideAccessible) {
        return this.setState({
          phase: 'reboot_required',
          progress: 100,
          message: '组件已安装完成，重启电脑后自动生效',
          error: null,
        });
      }

      return this.setState({
        phase: 'error',
        progress: 0,
        message: '',
        error: nextCaps.lastError ?? '组件尚未就绪，请尝试重启电脑',
      });
    } catch (err) {
      return this.setState({
        phase: 'error',
        progress: 0,
        message: '',
        error: `启用失败：${(err as Error).message}`,
      });
    } finally {
      this.busy = false;
    }
  }

  public async refreshPhysicalDevices(options: {
    physicalDeviceIds: string[];
    onPauseBeforeRestart?: () => void;
    onReprobeAndActivate: () => DriverCapabilities;
  }): Promise<DriverSetupState> {
    if (this.busy) return this.getState();
    this.busy = true;
    try {
      this.setState({
        phase: 'activating',
        progress: 50,
        message: '正在刷新手柄接管...',
        error: null,
      });
      options.onPauseBeforeRestart?.();
      const resultPath = path.join(this.tempDir, `refresh-${Date.now()}.txt`);
      const script = buildElevatedInstallScript({
        appExecPath: process.execPath,
        physicalDeviceIds: options.physicalDeviceIds,
        resultFilePath: resultPath,
      });
      const ok = await this.runElevatedBatch(script, resultPath);
      try {
        if (fs.existsSync(resultPath)) fs.unlinkSync(resultPath);
      } catch {
      }
      if (!ok) {
        options.onReprobeAndActivate();
        return this.setState({
          phase: 'idle',
          progress: 0,
          message: '',
          error: null,
        });
      }
      await new Promise((r) => setTimeout(r, 1200));
      const nextCaps = options.onReprobeAndActivate();
      if (options.physicalDeviceIds.length > 0 && !nextCaps.physicalStackAttached) {
        return this.setState({
          phase: 'replug_required',
          progress: 100,
          message: '请重新插拔一次手柄（或重启手柄）以完成接管',
          error: null,
        });
      }
      return this.setState({
        phase: 'completed',
        progress: 100,
        message: '手柄接管已生效',
        error: null,
      });
    } finally {
      this.busy = false;
    }
  }

  public async uninstallAll(options: {
    physicalDeviceIds: string[];
    onBeforeUninstall: () => void;
    onAfterUninstall: () => DriverCapabilities;
  }): Promise<DriverSetupState> {
    if (this.busy) return this.getState();
    if (process.platform !== 'win32') {
      return this.setState({
        phase: 'error',
        progress: 0,
        message: '',
        error: '仅支持 Windows 系统',
      });
    }

    this.busy = true;
    try {
      this.setState({
        phase: 'uninstalling',
        progress: 25,
        message: '正在释放虚拟手柄并卸载组件，请在系统弹窗中点击“是”...',
        error: null,
      });

      options.onBeforeUninstall();

      const resultPath = path.join(this.tempDir, `uninstall-result-${Date.now()}.txt`);
      const script = buildElevatedUninstallScript({
        appExecPath: process.execPath,
        physicalDeviceIds: options.physicalDeviceIds,
        resultFilePath: resultPath,
      });

      const ok = await this.runElevatedPowerShell(script, resultPath);
      if (!ok) {
        return this.setState({
          phase: 'idle',
          progress: 0,
          message: '',
          error: '已取消管理员授权，未卸载组件',
        });
      }

      let rebootNeeded = false;
      try {
        const raw = fs.readFileSync(resultPath, 'utf-8');
        rebootNeeded = parseSetupResultText(raw).rebootNeeded;
      } finally {
        try {
          if (fs.existsSync(resultPath)) fs.unlinkSync(resultPath);
        } catch {
        }
      }

      // Clean cached installer packages in temp directory.
      try {
        if (fs.existsSync(this.tempDir)) {
          fs.rmSync(this.tempDir, { recursive: true, force: true });
        }
      } catch {
      }

      this.setState({
        phase: 'uninstalling',
        progress: 88,
        message: '正在恢复系统手柄状态...',
        error: null,
      });

      await new Promise((r) => setTimeout(r, 900));
      const nextCaps = options.onAfterUninstall();

      if (rebootNeeded || nextCaps.hidHideAccessible || nextCaps.vigemInstalled) {
        return this.setState({
          phase: 'reboot_required',
          progress: 100,
          message: '卸载已完成，重启电脑后将彻底移除残留驱动',
          error: null,
        });
      }

      return this.setState({
        phase: 'uninstalled',
        progress: 100,
        message: '已干净卸载全部防误触组件',
        error: null,
      });
    } catch (err) {
      return this.setState({
        phase: 'error',
        progress: 0,
        message: '',
        error: `卸载失败：${(err as Error).message}`,
      });
    } finally {
      this.busy = false;
    }
  }
}
