import path from 'path';
import koffi from 'koffi';
import {
  KeyStrokeSpec,
  ScreenPoint,
  ScreenRect,
  UipiBlockStatus,
} from '../shared/types';

const INPUT_KEYBOARD = 1;
const KEYEVENTF_EXTENDEDKEY = 0x0001;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;

const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x00000080;
const WS_EX_NOACTIVATE = 0x08000000;

const WH_KEYBOARD_LL = 13;
const HC_ACTION = 0;

const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;

const SW_SHOWNORMAL = 1;
const SW_SHOW = 5;
const SW_RESTORE = 9;
const ASFW_ANY = 0xffffffff;
const VK_UNASSIGNED_WAKE = 0xe8;
const MONITOR_DEFAULTTONEAREST = 2;

const ERROR_ACCESS_DENIED = 5;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TOKEN_QUERY = 0x0008;
const TOKEN_ELEVATION_CLASS = 20;
const TOKEN_INTEGRITY_LEVEL_CLASS = 25;

export const SECURITY_MANDATORY_LOW_RID = 0x1000;
export const SECURITY_MANDATORY_MEDIUM_RID = 0x2000;
export const SECURITY_MANDATORY_HIGH_RID = 0x3000;
export const SECURITY_MANDATORY_SYSTEM_RID = 0x4000;

export const VK_GAMEPAD_MIN = 0xc3; // VK_GAMEPAD_A
export const VK_GAMEPAD_MAX = 0xda; // VK_GAMEPAD_RIGHT_THUMBSTICK_LEFT

export function isGamepadVirtualKey(vkCode: number): boolean {
  return vkCode >= VK_GAMEPAD_MIN && vkCode <= VK_GAMEPAD_MAX;
}

interface Win32User32 {
  SendInput: (cInputs: number, pInputs: Buffer, cbSize: number) => number;
  MapVirtualKeyW: (uCode: number, uMapType: number) => number;
  GetForegroundWindow: () => number | bigint;
  SetForegroundWindow: (hwnd: number | bigint) => number;
  SetActiveWindow: (hwnd: number | bigint) => number | bigint;
  AllowSetForegroundWindow: (dwProcessId: number) => number;
  BringWindowToTop: (hwnd: number | bigint) => number;
  ShowWindow: (hwnd: number | bigint, nCmdShow: number) => number;
  IsIconic: (hwnd: number | bigint) => number;
  IsWindowVisible: (hwnd: number | bigint) => number;
  AttachThreadInput: (idAttach: number, idAttachTo: number, fAttach: number) => number;
  IsWindow: (hwnd: number | bigint) => number;
  MonitorFromWindow: (hwnd: number | bigint, dwFlags: number) => number | bigint;
  GetMonitorInfoW: (hMonitor: number | bigint, lpmi: Buffer) => number;
  GetWindowThreadProcessId: (hwnd: number | bigint, pidOut: Buffer | null) => number;
  GetWindowLongPtrW: (hwnd: number | bigint, nIndex: number) => number | bigint;
  SetWindowLongPtrW: (hwnd: number | bigint, nIndex: number, dwNewLong: number | bigint) => number | bigint;
  SetWindowPos: (
    hwnd: number | bigint,
    hwndInsertAfter: number | bigint,
    x: number,
    y: number,
    cx: number,
    cy: number,
    uFlags: number,
  ) => number;
  SetWindowsHookExW: (
    idHook: number,
    lpfn: unknown,
    hmod: number | bigint,
    dwThreadId: number,
  ) => number | bigint;
  UnhookWindowsHookEx: (hhk: number | bigint) => number;
  CallNextHookEx: (
    hhk: number | bigint,
    nCode: number,
    wParam: number | bigint,
    lParam: unknown,
  ) => number | bigint;
}

interface Win32Kernel32 {
  GetCurrentThreadId: () => number;
  GetCurrentProcess: () => number | bigint;
  GetCurrentProcessId: () => number;
  OpenProcess: (dwDesiredAccess: number, bInheritHandle: number, dwProcessId: number) => number | bigint;
  CloseHandle: (hObject: number | bigint) => number;
  GetLastError: () => number;
  QueryFullProcessImageNameW: (
    hProcess: number | bigint,
    dwFlags: number,
    lpExeName: Buffer,
    lpdwSize: [number],
  ) => number;
}

interface Win32Advapi32 {
  OpenProcessToken: (
    processHandle: number | bigint,
    desiredAccess: number,
    tokenHandleOut: [number | bigint],
  ) => number;
  GetTokenInformation: (
    tokenHandle: number | bigint,
    tokenInformationClass: number,
    tokenInformation: Buffer,
    tokenInformationLength: number,
    returnLengthOut: [number],
  ) => number;
  GetSidSubAuthorityCount: (pSid: unknown) => unknown;
  GetSidSubAuthority: (pSid: unknown, nSubAuthority: number) => unknown;
}

interface Win32Shell32 {
  ShellExecuteW: (
    hwnd: number | bigint,
    lpOperation: string | null,
    lpFile: string,
    lpParameters: string | null,
    lpDirectory: string | null,
    nShowCmd: number,
  ) => number | bigint;
}

const VK_MAP: Record<string, { vk: number; extended?: boolean; shift?: boolean }> = {
  Backspace: { vk: 0x08 },
  Tab: { vk: 0x09 },
  Enter: { vk: 0x0d },
  Shift: { vk: 0x10 },
  Ctrl: { vk: 0x11 },
  Alt: { vk: 0x12 },
  Escape: { vk: 0x1b },
  Space: { vk: 0x20 },
  PageUp: { vk: 0x21, extended: true },
  PageDown: { vk: 0x22, extended: true },
  End: { vk: 0x23, extended: true },
  Home: { vk: 0x24, extended: true },
  ArrowLeft: { vk: 0x25, extended: true },
  ArrowUp: { vk: 0x26, extended: true },
  ArrowRight: { vk: 0x27, extended: true },
  ArrowDown: { vk: 0x28, extended: true },
  Delete: { vk: 0x2e, extended: true },
  ';': { vk: 0xba },
  '=': { vk: 0xbb },
  ',': { vk: 0xbc },
  '-': { vk: 0xbd },
  '.': { vk: 0xbe },
  '/': { vk: 0xbf },
  '[': { vk: 0xdb },
  '\\': { vk: 0xdc },
  ']': { vk: 0xdd },
  "'": { vk: 0xde },
  '+': { vk: 0xbb, shift: true },
};

for (let c = 65; c <= 90; c++) {
  const ch = String.fromCharCode(c);
  VK_MAP[ch] = { vk: c };
  VK_MAP[ch.toLowerCase()] = { vk: c };
}
for (let d = 48; d <= 57; d++) {
  VK_MAP[String.fromCharCode(d)] = { vk: d };
}

let cachedLowLevelKeyboardProcProto: koffi.IKoffiCType | null = null;

function getLowLevelKeyboardProcProto(): koffi.IKoffiCType {
  if (!cachedLowLevelKeyboardProcProto) {
    cachedLowLevelKeyboardProcProto = koffi.proto(
      'intptr __stdcall LowLevelKeyboardProc(int32 nCode, uintptr wParam, void *lParam)',
    );
  }
  return cachedLowLevelKeyboardProcProto;
}

export function isUipiBlockedByPrivilege(params: {
  selfElevated: boolean;
  selfIntegrityRid: number | null;
  targetElevated: boolean | null;
  targetIntegrityRid: number | null;
  accessDenied: boolean;
}): boolean {
  if (params.targetIntegrityRid !== null && params.selfIntegrityRid !== null) {
    return params.targetIntegrityRid > params.selfIntegrityRid;
  }
  if (params.targetElevated !== null) {
    return params.targetElevated && !params.selfElevated;
  }
  if (params.accessDenied) {
    if (!params.selfElevated) return true;
    return (
      params.selfIntegrityRid !== null &&
      params.selfIntegrityRid < SECURITY_MANDATORY_SYSTEM_RID
    );
  }
  return false;
}

function quoteWinArg(arg: string): string {
  if (arg.length === 0) return '""';
  if (!/[\s"]/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

export function buildAdminRelaunchArgs(params: {
  isPackaged: boolean;
  execPath: string;
  argv: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
}): { file: string; parameters: string; directory: string } {
  const portableExe = params.env.PORTABLE_EXECUTABLE_FILE?.trim();
  if (params.isPackaged && portableExe) {
    return {
      file: portableExe,
      parameters: '',
      directory: params.env.PORTABLE_EXECUTABLE_DIR?.trim() || path.dirname(portableExe),
    };
  }
  if (params.isPackaged) {
    return {
      file: params.execPath,
      parameters: '',
      directory: path.dirname(params.execPath),
    };
  }
  return {
    file: params.execPath,
    parameters: params.argv.slice(1).map(quoteWinArg).join(' '),
    directory: params.cwd,
  };
}
export class Win32InputBridge {
  private user32: Win32User32 | null = null;
  private kernel32: Win32Kernel32 | null = null;
  private advapi32: Win32Advapi32 | null = null;
  private shell32: Win32Shell32 | null = null;
  private isX64 = process.arch === 'x64' || process.arch === 'arm64';
  private kbdHookProto: koffi.IKoffiCType | null = null;
  private kbdHookCallback: koffi.IKoffiRegisteredCallback | null = null;
  private kbdHookHandle: bigint = 0n;
  private cachedSelfToken: { elevated: boolean; integrityRid: number | null } | null = null;

  constructor() {
    if (process.platform === 'win32') {
      try {
        const lib = koffi.load('user32.dll');
        const k32 = koffi.load('kernel32.dll');
        this.kbdHookProto = getLowLevelKeyboardProcProto();
        this.user32 = {
          SendInput: lib.func('uint32 SendInput(uint32 cInputs, uint8 *pInputs, int32 cbSize)'),
          MapVirtualKeyW: lib.func('uint32 MapVirtualKeyW(uint32 uCode, uint32 uMapType)'),
          GetForegroundWindow: lib.func('uintptr GetForegroundWindow()'),
          SetForegroundWindow: lib.func('int32 SetForegroundWindow(uintptr hWnd)'),
          SetActiveWindow: lib.func('uintptr SetActiveWindow(uintptr hWnd)'),
          AllowSetForegroundWindow: lib.func('int32 AllowSetForegroundWindow(uint32 dwProcessId)'),
          BringWindowToTop: lib.func('int32 BringWindowToTop(uintptr hWnd)'),
          ShowWindow: lib.func('int32 ShowWindow(uintptr hWnd, int32 nCmdShow)'),
          IsIconic: lib.func('int32 IsIconic(uintptr hWnd)'),
          IsWindowVisible: lib.func('int32 IsWindowVisible(uintptr hWnd)'),
          AttachThreadInput: lib.func('int32 AttachThreadInput(uint32 idAttach, uint32 idAttachTo, int32 fAttach)'),
          IsWindow: lib.func('int32 IsWindow(uintptr hWnd)'),
          MonitorFromWindow: lib.func('uintptr MonitorFromWindow(uintptr hWnd, uint32 dwFlags)'),
          GetMonitorInfoW: lib.func('int32 GetMonitorInfoW(uintptr hMonitor, uint8 *lpmi)'),
          GetWindowThreadProcessId: lib.func(
            'uint32 GetWindowThreadProcessId(uintptr hWnd, uint8 *lpdwProcessId)',
          ),
          GetWindowLongPtrW: lib.func('intptr GetWindowLongPtrW(uintptr hWnd, int32 nIndex)'),
          SetWindowLongPtrW: lib.func(
            'intptr SetWindowLongPtrW(uintptr hWnd, int32 nIndex, intptr dwNewLong)',
          ),
          SetWindowPos: lib.func(
            'int32 SetWindowPos(uintptr hWnd, uintptr hWndInsertAfter, int32 X, int32 Y, int32 cx, int32 cy, uint32 uFlags)',
          ),
          SetWindowsHookExW: lib.func(
            'uintptr SetWindowsHookExW(int32 idHook, LowLevelKeyboardProc *lpfn, uintptr hmod, uint32 dwThreadId)',
          ),
          UnhookWindowsHookEx: lib.func('int32 UnhookWindowsHookEx(uintptr hhk)'),
          CallNextHookEx: lib.func(
            'intptr CallNextHookEx(uintptr hhk, int32 nCode, uintptr wParam, void *lParam)',
          ),
        };
        this.kernel32 = {
          GetCurrentThreadId: k32.func('uint32 GetCurrentThreadId()'),
          GetCurrentProcess: k32.func('uintptr GetCurrentProcess()'),
          GetCurrentProcessId: k32.func('uint32 GetCurrentProcessId()'),
          OpenProcess: k32.func('uintptr OpenProcess(uint32 dwDesiredAccess, int32 bInheritHandle, uint32 dwProcessId)'),
          CloseHandle: k32.func('int32 CloseHandle(uintptr hObject)'),
          GetLastError: k32.func('uint32 GetLastError()'),
          QueryFullProcessImageNameW: k32.func(
            'int32 QueryFullProcessImageNameW(uintptr hProcess, uint32 dwFlags, uint16 *lpExeName, _Inout_ uint32 *lpdwSize)',
          ),
        };
        try {
          const adv = koffi.load('advapi32.dll');
          this.advapi32 = {
            OpenProcessToken: adv.func(
              'int32 OpenProcessToken(uintptr ProcessHandle, uint32 DesiredAccess, _Out_ uintptr *TokenHandle)',
            ),
            GetTokenInformation: adv.func(
              'int32 GetTokenInformation(uintptr TokenHandle, uint32 TokenInformationClass, uint8 *TokenInformation, uint32 TokenInformationLength, _Out_ uint32 *ReturnLength)',
            ),
            GetSidSubAuthorityCount: adv.func('uint8 *GetSidSubAuthorityCount(void *pSid)'),
            GetSidSubAuthority: adv.func('uint32 *GetSidSubAuthority(void *pSid, uint32 nSubAuthority)'),
          };
        } catch (err) {
          console.warn('[Win32InputBridge] Failed to load advapi32.dll:', err);
        }
        try {
          const sh32 = koffi.load('shell32.dll');
          this.shell32 = {
            ShellExecuteW: sh32.func(
              'intptr ShellExecuteW(uintptr hwnd, str16 lpOperation, str16 lpFile, str16 lpParameters, str16 lpDirectory, int32 nShowCmd)',
            ),
          };
        } catch (err) {
          console.warn('[Win32InputBridge] Failed to load shell32.dll:', err);
        }
      } catch (err) {
        console.error('[Win32InputBridge] Failed to load user32.dll:', err);
      }
    }
  }

  private get inputStructSize(): number {
    return this.isX64 ? 40 : 28;
  }

  private writeKeyInput(
    buf: Buffer,
    index: number,
    wVk: number,
    wScan: number,
    dwFlags: number,
  ): void {
    const size = this.inputStructSize;
    const base = index * size;
    const kiOffset = this.isX64 ? 8 : 4;
    buf.writeUInt32LE(INPUT_KEYBOARD, base);
    buf.writeUInt16LE(wVk & 0xffff, base + kiOffset);
    buf.writeUInt16LE(wScan & 0xffff, base + kiOffset + 2);
    buf.writeUInt32LE(dwFlags >>> 0, base + kiOffset + 4);
    buf.writeUInt32LE(0, base + kiOffset + 8);
  }

  private sendKeyEvents(events: Array<{ vk: number; scan: number; flags: number }>): void {
    if (!this.user32 || events.length === 0) return;
    const size = this.inputStructSize;
    const buf = Buffer.alloc(size * events.length);
    for (let i = 0; i < events.length; i++) {
      this.writeKeyInput(buf, i, events[i].vk, events[i].scan, events[i].flags);
    }
    this.user32.SendInput(events.length, buf, size);
  }

  private getScanCode(vk: number): number {
    if (!this.user32 || vk === 0) return 0;
    return this.user32.MapVirtualKeyW(vk, 0) & 0xff;
  }

  public emitAsciiForIme(text: string): void {
    if (!this.user32 || !text) return;
    const events: Array<{ vk: number; scan: number; flags: number }> = [];
    for (const ch of text) {
      const mapped = VK_MAP[ch];
      if (mapped) {
        const scan = this.getScanCode(mapped.vk);
        const ext = mapped.extended ? KEYEVENTF_EXTENDEDKEY : 0;
        if (mapped.shift) {
          const shiftScan = this.getScanCode(0x10);
          events.push({ vk: 0x10, scan: shiftScan, flags: 0 });
        }
        events.push({ vk: mapped.vk, scan, flags: ext });
        events.push({ vk: mapped.vk, scan, flags: ext | KEYEVENTF_KEYUP });
        if (mapped.shift) {
          const shiftScan = this.getScanCode(0x10);
          events.push({ vk: 0x10, scan: shiftScan, flags: KEYEVENTF_KEYUP });
        }
      } else {
        this.emitUnicodeText(ch);
      }
    }
    this.sendKeyEvents(events);
  }

  public emitUnicodeText(text: string): void {
    if (!this.user32 || !text) return;
    const events: Array<{ vk: number; scan: number; flags: number }> = [];
    for (let i = 0; i < text.length; i++) {
      const codeUnit = text.charCodeAt(i);
      events.push({ vk: 0, scan: codeUnit, flags: KEYEVENTF_UNICODE });
      events.push({ vk: 0, scan: codeUnit, flags: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP });
    }
    this.sendKeyEvents(events);
  }

  public emitKeySpec(spec: KeyStrokeSpec, repeatCount = 1): void {
    if (!this.user32) return;
    const mapped = VK_MAP[spec.key];
    if (!mapped) {
      if (spec.key.length === 1) {
        for (let r = 0; r < repeatCount; r++) {
          this.emitUnicodeText(spec.key);
        }
      }
      return;
    }

    const modVks: number[] = [];
    if (spec.modifiers?.includes('Ctrl')) modVks.push(0x11);
    if (spec.modifiers?.includes('Alt')) modVks.push(0x12);
    if (spec.modifiers?.includes('Shift') || mapped.shift) modVks.push(0x10);

    const events: Array<{ vk: number; scan: number; flags: number }> = [];
    const scan = this.getScanCode(mapped.vk);
    const ext = mapped.extended ? KEYEVENTF_EXTENDEDKEY : 0;

    for (let r = 0; r < repeatCount; r++) {
      for (const mvk of modVks) {
        events.push({ vk: mvk, scan: this.getScanCode(mvk), flags: 0 });
      }
      events.push({ vk: mapped.vk, scan, flags: ext });
      events.push({ vk: mapped.vk, scan, flags: ext | KEYEVENTF_KEYUP });
      for (let i = modVks.length - 1; i >= 0; i--) {
        events.push({ vk: modVks[i], scan: this.getScanCode(modVks[i]), flags: KEYEVENTF_KEYUP });
      }
    }

    this.sendKeyEvents(events);
  }

  public readNativeHwnd(nativeHandleBuf: Buffer | null | undefined): bigint {
    if (!nativeHandleBuf || nativeHandleBuf.length < 4) return 0n;
    return nativeHandleBuf.length >= 8
      ? nativeHandleBuf.readBigUInt64LE(0)
      : BigInt(nativeHandleBuf.readUInt32LE(0));
  }

  public getForegroundWindow(): bigint {
    if (!this.user32) return 0n;
    try {
      const hwnd = this.user32.GetForegroundWindow();
      return hwnd ? BigInt(hwnd) : 0n;
    } catch {
      return 0n;
    }
  }

  public isWindowValid(hwnd: bigint): boolean {
    if (!this.user32 || hwnd === 0n) return false;
    try {
      return this.user32.IsWindow(hwnd) !== 0;
    } catch {
      return false;
    }
  }

  public focusWindow(targetHwnd: bigint): boolean {
    if (!this.user32 || targetHwnd === 0n) return false;
    try {
      if (!this.user32.IsWindow(targetHwnd)) return false;
      if (this.getForegroundWindow() === targetHwnd) return true;

      this.user32.AllowSetForegroundWindow(ASFW_ANY);

      const attemptWithAttach = (): boolean => {
        if (!this.user32) return false;
        const currentFg = this.getForegroundWindow();
        const fgTid = currentFg !== 0n ? this.user32.GetWindowThreadProcessId(currentFg, null) : 0;
        const targetTid = this.user32.GetWindowThreadProcessId(targetHwnd, null);
        const myTid = this.kernel32?.GetCurrentThreadId() ?? 0;

        const attachedFg =
          fgTid !== 0 && fgTid !== myTid && this.user32.AttachThreadInput(myTid, fgTid, 1) !== 0;
        const attachedTarget =
          targetTid !== 0 &&
          targetTid !== myTid &&
          targetTid !== fgTid &&
          this.user32.AttachThreadInput(myTid, targetTid, 1) !== 0;

        try {
          if (this.user32.IsIconic(targetHwnd) !== 0) {
            this.user32.ShowWindow(targetHwnd, SW_RESTORE);
          } else {
            this.user32.ShowWindow(targetHwnd, SW_SHOW);
          }
          this.user32.BringWindowToTop(targetHwnd);
          this.user32.SetForegroundWindow(targetHwnd);
          this.user32.SetActiveWindow(targetHwnd);
        } finally {
          if (attachedTarget) this.user32.AttachThreadInput(myTid, targetTid, 0);
          if (attachedFg) this.user32.AttachThreadInput(myTid, fgTid, 0);
        }
        return this.getForegroundWindow() === targetHwnd;
      };

      if (attemptWithAttach()) {
        return true;
      }

      // Fallback for strict Windows 11 Foreground Lock: tap an unassigned VK (0xE8)
      // to refresh input permission without triggering Alt/menu keys in games.
      this.sendKeyEvents([
        { vk: VK_UNASSIGNED_WAKE, scan: 0, flags: 0 },
        { vk: VK_UNASSIGNED_WAKE, scan: 0, flags: KEYEVENTF_KEYUP },
      ]);
      return attemptWithAttach();
    } catch (err) {
      console.warn('[Win32InputBridge] focusWindow warning:', err);
      return false;
    }
  }

  public makeWindowNonActivating(nativeHandleBuf: Buffer): void {
    if (!this.user32 || !nativeHandleBuf || nativeHandleBuf.length < 4) return;
    try {
      const hwnd = this.readNativeHwnd(nativeHandleBuf);
      const currentStyle = BigInt(this.user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
      const nextStyle = currentStyle | BigInt(WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
      this.user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, nextStyle);
      this.user32.SetWindowPos(
        hwnd,
        0n,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
      );
    } catch (err) {
      console.warn('[Win32InputBridge] makeWindowNonActivating warning:', err);
    }
  }

  public makeWindowFocusable(nativeHandleBuf: Buffer): void {
    if (!this.user32 || !nativeHandleBuf || nativeHandleBuf.length < 4) return;
    try {
      const hwnd = this.readNativeHwnd(nativeHandleBuf);
      const currentStyle = BigInt(this.user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
      const nextStyle = (currentStyle & ~BigInt(WS_EX_NOACTIVATE)) | BigInt(WS_EX_TOOLWINDOW);
      this.user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, nextStyle);
      this.user32.SetWindowPos(
        hwnd,
        0n,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
      );
    } catch (err) {
      console.warn('[Win32InputBridge] makeWindowFocusable warning:', err);
    }
  }

  public isGamepadVkBlockActive(): boolean {
    return this.kbdHookHandle !== 0n;
  }

  public setGamepadVkBlockEnabled(enabled: boolean): boolean {
    if (!this.user32 || !this.kbdHookProto) return false;

    if (!enabled) {
      if (this.kbdHookHandle !== 0n) {
        try {
          this.user32.UnhookWindowsHookEx(this.kbdHookHandle);
        } catch {
        }
        this.kbdHookHandle = 0n;
      }
      return false;
    }

    if (this.kbdHookHandle !== 0n) {
      return true;
    }

    try {
      if (!this.kbdHookCallback) {
        const user32 = this.user32;
        this.kbdHookCallback = koffi.register(
          (nCode: number, wParam: number | bigint, lParam: unknown) => {
            if (nCode === HC_ACTION && lParam) {
              try {
                const vkCode = koffi.decode(lParam, 'uint32') as number;
                if (isGamepadVirtualKey(vkCode)) {
                  return 1;
                }
              } catch {
              }
            }
            return user32.CallNextHookEx(0n, nCode, wParam, lParam);
          },
          koffi.pointer(this.kbdHookProto),
        );
      }
      const handle = BigInt(
        this.user32.SetWindowsHookExW(WH_KEYBOARD_LL, this.kbdHookCallback, 0n, 0),
      );
      this.kbdHookHandle = handle;
      return this.kbdHookHandle !== 0n;
    } catch (err) {
      console.warn('[Win32InputBridge] Failed to install WH_KEYBOARD_LL hook:', err);
      this.kbdHookHandle = 0n;
      return false;
    }
  }

  private readProcessTokenPrivilege(
    processHandle: number | bigint,
  ): { elevated: boolean | null; integrityRid: number | null; accessDenied: boolean } {
    if (!this.advapi32 || !this.kernel32) {
      return { elevated: null, integrityRid: null, accessDenied: false };
    }
    const tokenOut: [number | bigint] = [0n];
    const ok = this.advapi32.OpenProcessToken(processHandle, TOKEN_QUERY, tokenOut);
    if (!ok) {
      const err = this.kernel32.GetLastError();
      return {
        elevated: null,
        integrityRid: null,
        accessDenied: err === ERROR_ACCESS_DENIED,
      };
    }

    const tokenHandle = BigInt(tokenOut[0]);
    try {
      const retLen: [number] = [0];
      let elevated: boolean | null = null;
      const elevBuf = Buffer.alloc(4);
      if (
        this.advapi32.GetTokenInformation(
          tokenHandle,
          TOKEN_ELEVATION_CLASS,
          elevBuf,
          4,
          retLen,
        ) !== 0
      ) {
        elevated = elevBuf.readUInt32LE(0) !== 0;
      }

      let integrityRid: number | null = null;
      const ilBuf = Buffer.alloc(256);
      if (
        this.advapi32.GetTokenInformation(
          tokenHandle,
          TOKEN_INTEGRITY_LEVEL_CLASS,
          ilBuf,
          ilBuf.length,
          retLen,
        ) !== 0
      ) {
        const sidPtr = koffi.decode(ilBuf, 'void *');
        if (sidPtr) {
          const countPtr = this.advapi32.GetSidSubAuthorityCount(sidPtr);
          const subCount = countPtr ? (koffi.decode(countPtr, 'uint8') as number) : 0;
          if (subCount > 0) {
            const ridPtr = this.advapi32.GetSidSubAuthority(sidPtr, subCount - 1);
            if (ridPtr) {
              integrityRid = koffi.decode(ridPtr, 'uint32') as number;
            }
          }
        }
      }

      return { elevated, integrityRid, accessDenied: false };
    } catch {
      return { elevated: null, integrityRid: null, accessDenied: false };
    } finally {
      if (tokenHandle !== 0n) {
        this.kernel32.CloseHandle(tokenHandle);
      }
    }
  }

  private getSelfTokenPrivilege(): { elevated: boolean; integrityRid: number | null } {
    if (this.cachedSelfToken) return this.cachedSelfToken;
    if (!this.kernel32 || !this.advapi32) {
      this.cachedSelfToken = { elevated: false, integrityRid: null };
      return this.cachedSelfToken;
    }
    const selfInfo = this.readProcessTokenPrivilege(this.kernel32.GetCurrentProcess());
    this.cachedSelfToken = {
      elevated:
        selfInfo.elevated ??
        (selfInfo.integrityRid !== null && selfInfo.integrityRid >= SECURITY_MANDATORY_HIGH_RID),
      integrityRid: selfInfo.integrityRid,
    };
    return this.cachedSelfToken;
  }

  public isCurrentProcessElevated(): boolean {
    if (process.platform !== 'win32') return false;
    return this.getSelfTokenPrivilege().elevated;
  }

  private queryProcessBasename(hProc: bigint): string | null {
    if (!this.kernel32 || hProc === 0n) return null;
    try {
      const charCap = 512;
      const buf = Buffer.alloc(charCap * 2);
      const sizeOut: [number] = [charCap];
      if (this.kernel32.QueryFullProcessImageNameW(hProc, 0, buf, sizeOut) === 0 || sizeOut[0] <= 0) {
        return null;
      }
      const fullPath = buf.subarray(0, sizeOut[0] * 2).toString('utf16le');
      const base = path.win32.basename(fullPath).trim();
      return base.length > 0 ? base : null;
    } catch {
      return null;
    }
  }

  public inspectWindowUipiBlock(targetHwnd: bigint): UipiBlockStatus {
    const self = this.getSelfTokenPrivilege();
    if (!this.user32 || !this.kernel32 || targetHwnd === 0n) {
      return {
        blocked: false,
        selfElevated: self.elevated,
        targetProcessName: null,
      };
    }

    try {
      const pidBuf = Buffer.alloc(4);
      this.user32.GetWindowThreadProcessId(targetHwnd, pidBuf);
      const targetPid = pidBuf.readUInt32LE(0);
      if (targetPid === 0 || targetPid === this.kernel32.GetCurrentProcessId()) {
        return {
          blocked: false,
          selfElevated: self.elevated,
          targetProcessName: null,
        };
      }

      const hProcRaw = this.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, targetPid);
      const hProc = hProcRaw ? BigInt(hProcRaw) : 0n;
      if (hProc === 0n) {
        const openErr = this.kernel32.GetLastError();
        const blocked = isUipiBlockedByPrivilege({
          selfElevated: self.elevated,
          selfIntegrityRid: self.integrityRid,
          targetElevated: null,
          targetIntegrityRid: null,
          accessDenied: openErr === ERROR_ACCESS_DENIED,
        });
        return {
          blocked,
          selfElevated: self.elevated,
          targetProcessName: null,
        };
      }

      try {
        const targetToken = this.readProcessTokenPrivilege(hProc);
        const targetProcessName = this.queryProcessBasename(hProc);
        const blocked = isUipiBlockedByPrivilege({
          selfElevated: self.elevated,
          selfIntegrityRid: self.integrityRid,
          targetElevated: targetToken.elevated,
          targetIntegrityRid: targetToken.integrityRid,
          accessDenied: targetToken.accessDenied,
        });
        return {
          blocked,
          selfElevated: self.elevated,
          targetProcessName,
        };
      } finally {
        this.kernel32.CloseHandle(hProc);
      }
    } catch {
      return {
        blocked: false,
        selfElevated: self.elevated,
        targetProcessName: null,
      };
    }
  }

  public relaunchAsAdministrator(params: {
    file: string;
    parameters: string;
    directory: string;
  }): { ok: boolean; error?: string } {
    if (!this.shell32 || process.platform !== 'win32') {
      return { ok: false, error: '当前环境不支持管理员提权启动' };
    }
    try {
      const result = Number(
        this.shell32.ShellExecuteW(
          0n,
          'runas',
          params.file,
          params.parameters.length > 0 ? params.parameters : null,
          params.directory.length > 0 ? params.directory : null,
          SW_SHOWNORMAL,
        ),
      );
      if (result > 32) {
        return { ok: true };
      }
      return {
        ok: false,
        error: result === 5 ? '已取消管理员授权或系统拒绝提权' : `无法以管理员身份重启 (错误码 ${result})`,
      };
    } catch (err) {
      return {
        ok: false,
        error: `以管理员身份重启失败: ${(err as Error).message}`,
      };
    }
  }

  public dispose(): void {
    this.setGamepadVkBlockEnabled(false);
    if (this.kbdHookCallback) {
      try {
        koffi.unregister(this.kbdHookCallback);
      } catch {
      }
      this.kbdHookCallback = null;
    }
  }

  public getMonitorInfoForWindow(
    hwnd: bigint,
  ): { monitorRect: ScreenRect; workRect: ScreenRect; center: ScreenPoint } | null {
    if (!this.user32 || hwnd === 0n) return null;
    try {
      if (this.user32.IsWindow(hwnd) === 0) return null;
      if (this.user32.IsWindowVisible(hwnd) === 0) return null;
      if (this.user32.IsIconic(hwnd) !== 0) return null;

      const hMonitorRaw = this.user32.MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
      const hMonitor = hMonitorRaw ? BigInt(hMonitorRaw) : 0n;
      if (hMonitor === 0n) return null;

      const miBuf = Buffer.alloc(40);
      miBuf.writeUInt32LE(40, 0);
      if (this.user32.GetMonitorInfoW(hMonitor, miBuf) === 0) return null;

      const monitorRect: ScreenRect = {
        left: miBuf.readInt32LE(4),
        top: miBuf.readInt32LE(8),
        right: miBuf.readInt32LE(12),
        bottom: miBuf.readInt32LE(16),
      };
      const workRect: ScreenRect = {
        left: miBuf.readInt32LE(20),
        top: miBuf.readInt32LE(24),
        right: miBuf.readInt32LE(28),
        bottom: miBuf.readInt32LE(32),
      };
      if (monitorRect.right <= monitorRect.left || monitorRect.bottom <= monitorRect.top) {
        return null;
      }

      return {
        monitorRect,
        workRect,
        center: {
          x: Math.round((monitorRect.left + monitorRect.right) / 2),
          y: Math.round((monitorRect.top + monitorRect.bottom) / 2),
        },
      };
    } catch {
      return null;
    }
  }
}

export function buildFallbackAnchor(
  workArea: { x: number; y: number; width: number; height: number },
  overlayWidth: number,
  overlayHeight: number,
): ScreenPoint {
  return {
    x: Math.round(workArea.x + (workArea.width - overlayWidth) / 2),
    y: Math.round(workArea.y + workArea.height - overlayHeight - 28),
  };
}
