import koffi from 'koffi';
import { CaretAnchor, KeyStrokeSpec } from '../shared/types';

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

const SW_SHOW = 5;
const SW_RESTORE = 9;
const ASFW_ANY = 0xffffffff;
const VK_UNASSIGNED_WAKE = 0xe8;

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
  AttachThreadInput: (idAttach: number, idAttachTo: number, fAttach: number) => number;
  IsWindow: (hwnd: number | bigint) => number;
  GetWindowThreadProcessId: (hwnd: number | bigint, pidOut: Buffer | null) => number;
  GetGUIThreadInfo: (idThread: number, lpgui: Buffer) => number;
  ClientToScreen: (hwnd: number | bigint, lpPoint: Buffer) => number;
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

export class Win32InputBridge {
  private user32: Win32User32 | null = null;
  private kernel32: Win32Kernel32 | null = null;
  private isX64 = process.arch === 'x64' || process.arch === 'arm64';
  private kbdHookProto: koffi.IKoffiCType | null = null;
  private kbdHookCallback: koffi.IKoffiRegisteredCallback | null = null;
  private kbdHookHandle: bigint = 0n;

  constructor() {
    if (process.platform === 'win32') {
      try {
        const lib = koffi.load('user32.dll');
        const k32 = koffi.load('kernel32.dll');
        this.kbdHookProto = koffi.proto(
          'intptr __stdcall LowLevelKeyboardProc(int32 nCode, uintptr wParam, void *lParam)',
        );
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
          AttachThreadInput: lib.func('int32 AttachThreadInput(uint32 idAttach, uint32 idAttachTo, int32 fAttach)'),
          IsWindow: lib.func('int32 IsWindow(uintptr hWnd)'),
          GetWindowThreadProcessId: lib.func(
            'uint32 GetWindowThreadProcessId(uintptr hWnd, uint8 *lpdwProcessId)',
          ),
          GetGUIThreadInfo: lib.func('int32 GetGUIThreadInfo(uint32 idThread, uint8 *lpgui)'),
          ClientToScreen: lib.func('int32 ClientToScreen(uintptr hWnd, uint8 *lpPoint)'),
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
        };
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

  public getForegroundCaretScreenPos(): { x: number; y: number } | null {
    if (!this.user32 || !this.isX64) return null;
    try {
      const fgHwnd = this.user32.GetForegroundWindow();
      if (!fgHwnd || BigInt(fgHwnd) === 0n) return null;

      const tid = this.user32.GetWindowThreadProcessId(fgHwnd, null);
      if (!tid) return null;

      const gui = Buffer.alloc(72);
      gui.writeUInt32LE(72, 0);
      const ok = this.user32.GetGUIThreadInfo(tid, gui);
      if (!ok) return null;

      const hwndCaret = gui.readBigUInt64LE(48);
      if (hwndCaret === 0n) return null;

      const left = gui.readInt32LE(56);
      const top = gui.readInt32LE(60);
      const right = gui.readInt32LE(64);
      const bottom = gui.readInt32LE(68);
      if (left === 0 && top === 0 && right === 0 && bottom === 0) {
        return null;
      }

      const pt = Buffer.alloc(8);
      pt.writeInt32LE(left, 0);
      pt.writeInt32LE(bottom, 4);
      const converted = this.user32.ClientToScreen(hwndCaret, pt);
      if (!converted) return null;

      return {
        x: pt.readInt32LE(0),
        y: pt.readInt32LE(4),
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
): CaretAnchor {
  return {
    x: Math.round(workArea.x + (workArea.width - overlayWidth) / 2),
    y: Math.round(workArea.y + workArea.height - overlayHeight - 28),
    source: 'fallback',
  };
}
