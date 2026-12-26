import koffi from 'koffi';
import {
  ActiveInterceptionLayer,
  ControllerSnapshot,
  DriverCapabilities,
  InterceptionMode,
} from '../shared/types';

const GENERIC_READ = 0x80000000;
const GENERIC_WRITE = 0x40000000;
const FILE_SHARE_READ = 0x00000001;
const FILE_SHARE_WRITE = 0x00000002;
const OPEN_EXISTING = 3;
const FILE_ATTRIBUTE_NORMAL = 0x00000080;
const DIGCF_PRESENT = 0x00000002;
const DIGCF_DEVICEINTERFACE = 0x00000010;

export function isInvalidHandle(handle: bigint): boolean {
  return (
    handle === 0n ||
    handle === -1n ||
    handle === 0xffffffffn ||
    handle === 0xffffffffffffffffn
  );
}

const METHOD_BUFFERED = 0;
const FILE_READ_DATA = 1;
const FILE_WRITE_DATA = 2;
const FILE_RW_DATA = FILE_READ_DATA | FILE_WRITE_DATA;

const FILE_DEVICE_BUSENUM = 0x002a;
const FILE_DEVICE_HIDHIDE = 0x8001;

const VIGEM_COMMON_VERSION = 0x0001;
const VIGEM_TARGET_XBOX360_WIRED = 0;
const X360_DEFAULT_VID = 0x045e;
const X360_DEFAULT_PID = 0x028e;
const VIGEM_SERIAL_NO = 1;

// GUID_DEVINTERFACE_BUSENUM_VIGEM = {96E42B22-F5E9-42F8-B043-ED0F932F014F}
const GUID_VIGEM_BUS = Buffer.from([
  0x22, 0x2b, 0xe4, 0x96,
  0xe9, 0xf5,
  0xf8, 0x42,
  0xb0, 0x43, 0xed, 0x0f, 0x93, 0x2f, 0x01, 0x4f,
]);

// DEVPKEY_Device_Stack = {540B947E-8B40-45BC-A8A2-6A0B894CBDA2}, PID 14
export const DEVPKEY_DEVICE_STACK = Buffer.from([
  0x7e, 0x94, 0x0b, 0x54,
  0x40, 0x8b,
  0xbc, 0x45,
  0xa8, 0xa2, 0x6a, 0x0b, 0x89, 0x4c, 0xbd, 0xa2,
  14, 0, 0, 0,
]);

export function ctlCode(
  deviceType: number,
  func: number,
  method: number,
  access: number,
): number {
  return (
    (((deviceType & 0xffff) << 16) |
      ((access & 0x3) << 14) |
      ((func & 0xfff) << 2) |
      (method & 0x3)) >>>
    0
  );
}

export const IOCTL_VIGEM_PLUGIN_TARGET = ctlCode(FILE_DEVICE_BUSENUM, 0x801, METHOD_BUFFERED, FILE_WRITE_DATA);
export const IOCTL_VIGEM_UNPLUG_TARGET = ctlCode(FILE_DEVICE_BUSENUM, 0x802, METHOD_BUFFERED, FILE_WRITE_DATA);
export const IOCTL_VIGEM_CHECK_VERSION = ctlCode(FILE_DEVICE_BUSENUM, 0x803, METHOD_BUFFERED, FILE_WRITE_DATA);
export const IOCTL_VIGEM_WAIT_DEVICE_READY = ctlCode(FILE_DEVICE_BUSENUM, 0x804, METHOD_BUFFERED, FILE_WRITE_DATA);
export const IOCTL_XUSB_SUBMIT_REPORT = ctlCode(FILE_DEVICE_BUSENUM, 0xa02, METHOD_BUFFERED, FILE_WRITE_DATA);
export const IOCTL_XUSB_GET_USER_INDEX = ctlCode(FILE_DEVICE_BUSENUM, 0xa05, METHOD_BUFFERED, FILE_RW_DATA);

export const IOCTL_HIDHIDE_GET_WHITELIST = ctlCode(FILE_DEVICE_HIDHIDE, 2048, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_SET_WHITELIST = ctlCode(FILE_DEVICE_HIDHIDE, 2049, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_GET_BLACKLIST = ctlCode(FILE_DEVICE_HIDHIDE, 2050, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_SET_BLACKLIST = ctlCode(FILE_DEVICE_HIDHIDE, 2051, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_GET_ACTIVE = ctlCode(FILE_DEVICE_HIDHIDE, 2052, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_SET_ACTIVE = ctlCode(FILE_DEVICE_HIDHIDE, 2053, METHOD_BUFFERED, FILE_READ_DATA);
export const IOCTL_HIDHIDE_GET_WLINV = ctlCode(FILE_DEVICE_HIDHIDE, 2054, METHOD_BUFFERED, FILE_READ_DATA);

export function encodeMultiSz(items: string[]): Buffer {
  const cleaned = items.map((s) => s.trim()).filter((s) => s.length > 0);
  if (cleaned.length === 0) {
    return Buffer.alloc(4, 0);
  }
  const joined = `${cleaned.join('\0')}\0\0`;
  return Buffer.from(joined, 'utf16le');
}

export function decodeMultiSz(buf: Buffer, byteLength?: number): string[] {
  const limit = Math.min(buf.length, byteLength ?? buf.length);
  const evenLimit = limit - (limit % 2);
  if (evenLimit <= 0) return [];
  const raw = buf.subarray(0, evenLimit).toString('utf16le');
  const results: string[] = [];
  for (const part of raw.split('\0')) {
    if (part.length === 0) break;
    results.push(part);
  }
  return results;
}

function clampInt16(value: number): number {
  const n = Math.round(value);
  if (n > 32767) return 32767;
  if (n < -32768) return -32768;
  return n;
}

function clampUInt8(value: number): number {
  const n = Math.round(value);
  if (n > 255) return 255;
  if (n < 0) return 0;
  return n;
}

export function encodeXusbSubmitReport(
  serialNo: number,
  snapshot: ControllerSnapshot | null,
): Buffer {
  const buf = Buffer.alloc(20);
  buf.writeUInt32LE(20, 0);
  buf.writeUInt32LE(serialNo >>> 0, 4);

  if (!snapshot || !snapshot.connected) {
    return buf;
  }

  let wButtons = 0;
  const b = snapshot.buttons;
  if (b.DPAD_UP) wButtons |= 0x0001;
  if (b.DPAD_DOWN) wButtons |= 0x0002;
  if (b.DPAD_LEFT) wButtons |= 0x0004;
  if (b.DPAD_RIGHT) wButtons |= 0x0008;
  if (b.MENU) wButtons |= 0x0010;
  if (b.VIEW) wButtons |= 0x0020;
  if (b.LS) wButtons |= 0x0040;
  if (b.RS) wButtons |= 0x0080;
  if (b.LB) wButtons |= 0x0100;
  if (b.RB) wButtons |= 0x0200;
  if (b.A) wButtons |= 0x1000;
  if (b.B) wButtons |= 0x2000;
  if (b.X) wButtons |= 0x4000;
  if (b.Y) wButtons |= 0x8000;

  buf.writeUInt16LE(wButtons, 8);
  buf.writeUInt8(clampUInt8(snapshot.leftTrigger * 255), 10);
  buf.writeUInt8(clampUInt8(snapshot.rightTrigger * 255), 11);
  // ControllerSnapshot uses screen-aligned Y (-1 = up, +1 = down); XInput uses +32767 = up.
  buf.writeInt16LE(clampInt16(snapshot.leftStickX * 32767), 12);
  buf.writeInt16LE(clampInt16(-snapshot.leftStickY * 32767), 14);
  buf.writeInt16LE(clampInt16(snapshot.rightStickX * 32767), 16);
  buf.writeInt16LE(clampInt16(-snapshot.rightStickY * 32767), 18);

  return buf;
}

export function resolveEffectiveInterceptionLayer(
  mode: InterceptionMode,
  driverReady: boolean,
): ActiveInterceptionLayer {
  switch (mode) {
    case 'direct_only':
      return 'vk_hook_only';
    case 'focus_shield':
      return 'focus_shield';
    case 'driver':
    case 'auto':
      return driverReady ? 'driver_passthrough' : 'focus_shield';
  }
}

interface WinDriverApi {
  CreateFileW: (
    fileName: Buffer,
    desiredAccess: number,
    shareMode: number,
    securityAttrs: Buffer | null,
    creationDisposition: number,
    flagsAndAttrs: number,
    templateFile: bigint,
  ) => bigint;
  CloseHandle: (handle: bigint) => number;
  DeviceIoControl: (
    hDevice: bigint,
    dwIoControlCode: number,
    lpInBuffer: Buffer | null,
    nInBufferSize: number,
    lpOutBuffer: Buffer | null,
    nOutBufferSize: number,
    lpBytesReturned: Buffer,
    lpOverlapped: Buffer | null,
  ) => number;
  QueryDosDeviceW: (lpDeviceName: Buffer, lpTargetPath: Buffer, ucchMax: number) => number;
  GetLastError: () => number;
  SetupDiGetClassDevsW: (
    classGuid: Buffer,
    enumerator: Buffer | null,
    hwndParent: bigint,
    flags: number,
  ) => bigint;
  SetupDiEnumDeviceInterfaces: (
    devInfoSet: bigint,
    devInfoData: Buffer | null,
    interfaceClassGuid: Buffer,
    memberIndex: number,
    interfaceDataOut: Buffer,
  ) => number;
  SetupDiGetDeviceInterfaceDetailW: (
    devInfoSet: bigint,
    interfaceData: Buffer,
    detailDataOut: Buffer | null,
    detailSize: number,
    requiredSizeOut: Buffer,
    devInfoDataOut: Buffer | null,
  ) => number;
  SetupDiDestroyDeviceInfoList: (devInfoSet: bigint) => number;
  CM_Locate_DevNodeW?: (pdnDevInst: Buffer, pDeviceID: Buffer, ulFlags: number) => number;
  CM_Get_DevNode_PropertyW?: (
    dnDevInst: number,
    propertyKey: Buffer,
    propertyTypeOut: Buffer,
    propertyBuffer: Buffer,
    propertyBufferSizeInOut: Buffer,
    ulFlags: number,
  ) => number;
}

export class GamepadInterceptor {
  private api: WinDriverApi | null = null;
  private vigemHandle: bigint = 0n;
  private virtualPluggedIn = false;
  private virtualXInputSlot: number | null = null;

  private hidHideInstalled = false;
  private hidHideAccessible = false;
  private vigemInstalled = false;
  private selfWhitelisted = false;
  private physicalStackAttached = false;
  private addedBlacklistIds: Set<string> = new Set();
  private activatedHidHideByUs = false;
  private lastError: string | null = null;

  private muted = false;
  private waitingForCleanRelease = false;
  private releaseGuardDeadline = 0;

  constructor() {
    if (process.platform === 'win32' && (process.arch === 'x64' || process.arch === 'arm64')) {
      this.initWinApi();
      this.probeDrivers();
    }
  }

  private initWinApi(): void {
    try {
      const k32 = koffi.load('kernel32.dll');
      const setupapi = koffi.load('setupapi.dll');
      this.api = {
        CreateFileW: k32.func(
          'uintptr CreateFileW(uint8 *lpFileName, uint32 dwDesiredAccess, uint32 dwShareMode, uint8 *lpSecurityAttributes, uint32 dwCreationDisposition, uint32 dwFlagsAndAttributes, uintptr hTemplateFile)',
        ),
        CloseHandle: k32.func('int32 CloseHandle(uintptr hObject)'),
        DeviceIoControl: k32.func(
          'int32 DeviceIoControl(uintptr hDevice, uint32 dwIoControlCode, uint8 *lpInBuffer, uint32 nInBufferSize, uint8 *lpOutBuffer, uint32 nOutBufferSize, uint8 *lpBytesReturned, uint8 *lpOverlapped)',
        ),
        QueryDosDeviceW: k32.func(
          'uint32 QueryDosDeviceW(uint8 *lpDeviceName, uint8 *lpTargetPath, uint32 ucchMax)',
        ),
        GetLastError: k32.func('uint32 GetLastError()'),
        SetupDiGetClassDevsW: setupapi.func(
          'uintptr SetupDiGetClassDevsW(uint8 *ClassGuid, uint8 *Enumerator, uintptr hwndParent, uint32 Flags)',
        ),
        SetupDiEnumDeviceInterfaces: setupapi.func(
          'int32 SetupDiEnumDeviceInterfaces(uintptr DeviceInfoSet, uint8 *DeviceInfoData, uint8 *InterfaceClassGuid, uint32 MemberIndex, uint8 *DeviceInterfaceData)',
        ),
        SetupDiGetDeviceInterfaceDetailW: setupapi.func(
          'int32 SetupDiGetDeviceInterfaceDetailW(uintptr DeviceInfoSet, uint8 *DeviceInterfaceData, uint8 *DeviceInterfaceDetailData, uint32 DeviceInterfaceDetailDataSize, uint8 *RequiredSize, uint8 *DeviceInfoData)',
        ),
        SetupDiDestroyDeviceInfoList: setupapi.func(
          'int32 SetupDiDestroyDeviceInfoList(uintptr DeviceInfoSet)',
        ),
      };
      try {
        const cfgmgr32 = koffi.load('cfgmgr32.dll');
        this.api.CM_Locate_DevNodeW = cfgmgr32.func(
          'uint32 CM_Locate_DevNodeW(uint8 *pdnDevInst, uint8 *pDeviceID, uint32 ulFlags)',
        );
        this.api.CM_Get_DevNode_PropertyW = cfgmgr32.func(
          'uint32 CM_Get_DevNode_PropertyW(uint32 dnDevInst, uint8 *PropertyKey, uint8 *PropertyType, uint8 *PropertyBuffer, uint8 *PropertyBufferSize, uint32 ulFlags)',
        );
      } catch {
      }
    } catch (err) {
      this.lastError = `Win32 API init failed: ${(err as Error).message}`;
    }
  }

  public probeDrivers(): DriverCapabilities {
    this.lastError = null;
    if (!this.api) {
      return this.getCapabilities();
    }

    const hhHandle = this.openHidHideHandle();
    if (hhHandle !== 0n) {
      this.hidHideInstalled = true;
      this.hidHideAccessible = true;
      const wl = this.hidHideReadList(hhHandle, IOCTL_HIDHIDE_GET_WHITELIST);
      const ntSelf = this.toNtDevicePath(process.execPath).toLowerCase();
      this.selfWhitelisted =
        ntSelf.length > 0 && wl.some((entry) => entry.toLowerCase() === ntSelf);
      this.api.CloseHandle(hhHandle);
    } else {
      this.hidHideInstalled = false;
      this.hidHideAccessible = false;
      this.selfWhitelisted = false;
    }

    const vigemPath = this.findViGEmBusDevicePath();
    this.vigemInstalled = vigemPath !== null;

    return this.getCapabilities();
  }

  public checkPhysicalStackProtected(physicalDeviceInstanceIds: string[]): boolean {
    if (!this.api?.CM_Locate_DevNodeW || !this.api?.CM_Get_DevNode_PropertyW) {
      this.physicalStackAttached = false;
      return false;
    }
    if (physicalDeviceInstanceIds.length === 0) {
      this.physicalStackAttached = false;
      return false;
    }

    let checkedAny = false;
    for (const id of physicalDeviceInstanceIds) {
      const devInstBuf = Buffer.alloc(4);
      const idBuf = Buffer.from(`${id}\0`, 'utf16le');
      if (this.api.CM_Locate_DevNodeW(devInstBuf, idBuf, 0) !== 0) {
        continue;
      }
      const devInst = devInstBuf.readUInt32LE(0);
      const propType = Buffer.alloc(4);
      const propBuf = Buffer.alloc(2048);
      const propSz = Buffer.alloc(4);
      propSz.writeUInt32LE(propBuf.length, 0);
      const res = this.api.CM_Get_DevNode_PropertyW(
        devInst,
        DEVPKEY_DEVICE_STACK,
        propType,
        propBuf,
        propSz,
        0,
      );
      if (res !== 0) {
        continue;
      }
      checkedAny = true;
      const stack = decodeMultiSz(propBuf, propSz.readUInt32LE(0));
      const hasHidHide = stack.some((drv) => drv.toLowerCase().includes('hidhide'));
      if (!hasHidHide) {
        this.physicalStackAttached = false;
        return false;
      }
    }

    this.physicalStackAttached = checkedAny;
    return checkedAny;
  }

  public isDriverInterceptionReady(): boolean {
    return (
      this.hidHideAccessible &&
      this.selfWhitelisted &&
      this.physicalStackAttached &&
      this.vigemHandle !== 0n &&
      this.virtualPluggedIn &&
      this.addedBlacklistIds.size > 0
    );
  }

  public getCapabilities(): DriverCapabilities {
    return {
      hidHideInstalled: this.hidHideInstalled,
      vigemInstalled: this.vigemInstalled,
      hidHideAccessible: this.hidHideAccessible,
      vigemConnected: this.vigemHandle !== 0n,
      selfWhitelisted: this.selfWhitelisted,
      physicalCloaked: this.addedBlacklistIds.size > 0,
      physicalStackAttached: this.physicalStackAttached,
      virtualPluggedIn: this.virtualPluggedIn,
      virtualXInputSlot: this.virtualXInputSlot,
      lastError: this.lastError,
    };
  }

  public getVirtualXInputSlot(): number | null {
    return this.virtualPluggedIn ? this.virtualXInputSlot : null;
  }

  public ensureDriverPassthrough(physicalDeviceInstanceIds: string[]): boolean {
    if (!this.api) return false;
    if (!this.hidHideAccessible || !this.vigemInstalled) {
      this.probeDrivers();
      if (!this.hidHideAccessible || !this.vigemInstalled) {
        return false;
      }
    }

    if (physicalDeviceInstanceIds.length === 0) {
      this.physicalStackAttached = false;
      return false;
    }

    // 1. Ensure our own executable is whitelisted in HidHide BEFORE cloaking anything.
    if (!this.ensureSelfWhitelisted()) {
      return false;
    }

    // 2. Ensure physical device instance ID(s) are in HidHide blacklist and hiding is enabled.
    if (!this.cloakPhysicalDevices(physicalDeviceInstanceIds)) {
      return false;
    }

    // 3. Verify HidHide kernel filter is ACTUALLY attached to all physical controller stacks.
    // Never spawn a duplicate virtual controller while the physical controller is still unfiltered!
    if (!this.checkPhysicalStackProtected(physicalDeviceInstanceIds)) {
      this.unplugVirtualController();
      this.lastError = '请重新插拔一次手柄以完成深度屏蔽接管';
      return false;
    }

    // 4. Connect to ViGEmBus and plug in virtual Xbox 360 controller for 1:1 passthrough.
    const ok = this.ensureVirtualControllerPluggedIn();
    if (ok) {
      this.lastError = null;
    }
    return ok;
  }

  public ensureSelfWhitelisted(): boolean {
    if (!this.api) return false;
    const hhHandle = this.openHidHideHandle();
    if (hhHandle === 0n) {
      this.hidHideAccessible = false;
      this.lastError = '无法打开 HidHide 控制设备';
      return false;
    }
    try {
      const invBuf = Buffer.alloc(1);
      const bytesOut = Buffer.alloc(4);
      const invOk = this.api.DeviceIoControl(
        hhHandle,
        IOCTL_HIDHIDE_GET_WLINV,
        null,
        0,
        invBuf,
        1,
        bytesOut,
        null,
      );
      if (invOk && invBuf[0] !== 0) {
        this.lastError = 'HidHide 当前处于“反向白名单”模式，请先关闭反向模式';
        this.selfWhitelisted = false;
        return false;
      }

      const ntSelf = this.toNtDevicePath(process.execPath);
      if (!ntSelf) {
        this.lastError = '无法解析当前程序的 NT 设备路径';
        return false;
      }

      const current = this.hidHideReadList(hhHandle, IOCTL_HIDHIDE_GET_WHITELIST);
      const already = current.some((p) => p.toLowerCase() === ntSelf.toLowerCase());
      if (!already) {
        const next = [...current, ntSelf];
        const ok = this.hidHideWriteList(hhHandle, IOCTL_HIDHIDE_SET_WHITELIST, next);
        if (!ok) {
          this.lastError = '写入 HidHide 白名单失败';
          return false;
        }
      }
      this.selfWhitelisted = true;
      return true;
    } finally {
      this.api.CloseHandle(hhHandle);
    }
  }

  public setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    if (muted) {
      this.waitingForCleanRelease = false;
      this.submitVirtualReport(null);
    } else {
      this.waitingForCleanRelease = true;
      this.releaseGuardDeadline = Date.now() + 350;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public forwardSnapshotIfActive(snapshot: ControllerSnapshot): void {
    if (!this.virtualPluggedIn || this.vigemHandle === 0n) return;

    if (this.muted) {
      return;
    }

    if (this.waitingForCleanRelease) {
      const anyPressed = Object.values(snapshot.buttons).some(Boolean);
      if (anyPressed && Date.now() < this.releaseGuardDeadline) {
        this.submitVirtualReport(null);
        return;
      }
      this.waitingForCleanRelease = false;
    }

    this.submitVirtualReport(snapshot);
  }

  public teardownDriverPassthrough(): void {
    this.unplugVirtualController();
    this.restoreHidHideState();
  }

  public dispose(): void {
    this.teardownDriverPassthrough();
  }

  private openHidHideHandle(): bigint {
    if (!this.api) return 0n;
    const pathBuf = Buffer.from('\\\\.\\HidHide\0', 'utf16le');
    const handle = BigInt(
      this.api.CreateFileW(
        pathBuf,
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        null,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        0n,
      ),
    );
    if (isInvalidHandle(handle)) {
      return 0n;
    }
    return handle;
  }

  private hidHideReadList(handle: bigint, ioctl: number): string[] {
    if (!this.api) return [];
    const bytesOut = Buffer.alloc(4);
    this.api.DeviceIoControl(handle, ioctl, null, 0, null, 0, bytesOut, null);
    const required = bytesOut.readUInt32LE(0);
    if (required === 0 || required > 1024 * 1024) {
      return [];
    }
    const outBuf = Buffer.alloc(required);
    bytesOut.fill(0);
    const ok = this.api.DeviceIoControl(handle, ioctl, null, 0, outBuf, required, bytesOut, null);
    if (!ok) return [];
    return decodeMultiSz(outBuf, bytesOut.readUInt32LE(0));
  }

  private hidHideWriteList(handle: bigint, ioctl: number, list: string[]): boolean {
    if (!this.api) return false;
    const inBuf = encodeMultiSz(list);
    const bytesOut = Buffer.alloc(4);
    return this.api.DeviceIoControl(handle, ioctl, inBuf, inBuf.length, null, 0, bytesOut, null) !== 0;
  }

  private toNtDevicePath(winPath: string): string {
    if (!this.api || !winPath) return '';
    const match = /^([A-Za-z]:)(\\.*)$/.exec(winPath);
    if (!match) return winPath;
    const drive = match[1];
    const rest = match[2];
    const driveBuf = Buffer.from(`${drive}\0`, 'utf16le');
    const outBuf = Buffer.alloc(1024);
    const chars = this.api.QueryDosDeviceW(driveBuf, outBuf, 512);
    if (!chars) return winPath;
    const ntPrefix = decodeMultiSz(outBuf, chars * 2)[0];
    if (!ntPrefix) return winPath;
    return `${ntPrefix}${rest}`;
  }

  private isVirtualControllerInstanceId(instanceId: string): boolean {
    const upper = instanceId.trim().toUpperCase();
    if (!upper) return false;
    if (upper.includes('VIGEM')) return true;
    // ViGEmBus wired Xbox 360 PDOs use serial numbers like USB\VID_045E&PID_028E\01
    if (/^USB\\VID_045E&PID_028E\\0?[1-9]\d*$/.test(upper)) return true;

    if (this.api?.CM_Locate_DevNodeW && this.api?.CM_Get_DevNode_PropertyW) {
      const devInstBuf = Buffer.alloc(4);
      const idBuf = Buffer.from(`${instanceId}\0`, 'utf16le');
      if (this.api.CM_Locate_DevNodeW(devInstBuf, idBuf, 0) === 0) {
        const devInst = devInstBuf.readUInt32LE(0);
        const pt = Buffer.alloc(4);
        const buf = Buffer.alloc(1024);
        const sz = Buffer.alloc(4);
        sz.writeUInt32LE(buf.length, 0);
        if (
          this.api.CM_Get_DevNode_PropertyW(devInst, DEVPKEY_DEVICE_STACK, pt, buf, sz, 0) === 0
        ) {
          const stack = buf.subarray(0, sz.readUInt32LE(0)).toString('utf16le').toLowerCase();
          if (stack.includes('vigembus')) return true;
        }
      }
    }
    return false;
  }

  private cloakPhysicalDevices(deviceInstanceIds: string[]): boolean {
    if (!this.api || deviceInstanceIds.length === 0) return false;
    const hhHandle = this.openHidHideHandle();
    if (hhHandle === 0n) return false;

    try {
      const existing = this.hidHideReadList(hhHandle, IOCTL_HIDHIDE_GET_BLACKLIST);
      // Always purge any ViGEmBus virtual controller entries so games never lose the virtual gamepad.
      const filteredExisting = existing.filter((id) => !this.isVirtualControllerInstanceId(id));
      const existingLower = new Set(filteredExisting.map((id) => id.toLowerCase()));
      const nextList = [...filteredExisting];
      let modified = filteredExisting.length !== existing.length;

      for (const rawId of deviceInstanceIds) {
        const id = rawId.trim();
        if (!id || this.isVirtualControllerInstanceId(id)) continue;
        if (!existingLower.has(id.toLowerCase())) {
          nextList.push(id);
          existingLower.add(id.toLowerCase());
          this.addedBlacklistIds.add(id);
          modified = true;
        } else {
          this.addedBlacklistIds.add(id);
        }
      }

      if (modified) {
        const ok = this.hidHideWriteList(hhHandle, IOCTL_HIDHIDE_SET_BLACKLIST, nextList);
        if (!ok) {
          this.lastError = '写入 HidHide 隐藏设备列表失败';
          return false;
        }
      }

      const activeBuf = Buffer.alloc(1);
      const bytesOut = Buffer.alloc(4);
      const gotActive = this.api.DeviceIoControl(
        hhHandle,
        IOCTL_HIDHIDE_GET_ACTIVE,
        null,
        0,
        activeBuf,
        1,
        bytesOut,
        null,
      );
      if (gotActive && activeBuf[0] === 0) {
        const enableBuf = Buffer.from([1]);
        const setOk = this.api.DeviceIoControl(
          hhHandle,
          IOCTL_HIDHIDE_SET_ACTIVE,
          enableBuf,
          1,
          null,
          0,
          bytesOut,
          null,
        );
        if (setOk) {
          this.activatedHidHideByUs = true;
        }
      }

      return true;
    } finally {
      this.api.CloseHandle(hhHandle);
    }
  }

  private restoreHidHideState(): void {
    if (!this.api || (this.addedBlacklistIds.size === 0 && !this.activatedHidHideByUs)) {
      return;
    }
    const hhHandle = this.openHidHideHandle();
    if (hhHandle === 0n) {
      this.addedBlacklistIds.clear();
      this.activatedHidHideByUs = false;
      return;
    }
    try {
      const existing = this.hidHideReadList(hhHandle, IOCTL_HIDHIDE_GET_BLACKLIST);
      const removeSet = new Set(Array.from(this.addedBlacklistIds).map((id) => id.toLowerCase()));
      const remaining = existing.filter((id) => !removeSet.has(id.toLowerCase()));
      if (remaining.length !== existing.length) {
        this.hidHideWriteList(hhHandle, IOCTL_HIDHIDE_SET_BLACKLIST, remaining);
      }

      if (this.activatedHidHideByUs && remaining.length === 0) {
        const disableBuf = Buffer.from([0]);
        const bytesOut = Buffer.alloc(4);
        this.api.DeviceIoControl(
          hhHandle,
          IOCTL_HIDHIDE_SET_ACTIVE,
          disableBuf,
          1,
          null,
          0,
          bytesOut,
          null,
        );
      }
    } finally {
      this.api.CloseHandle(hhHandle);
      this.addedBlacklistIds.clear();
      this.activatedHidHideByUs = false;
    }
  }

  private findViGEmBusDevicePath(): Buffer | null {
    if (!this.api) return null;
    const devInfo = BigInt(
      this.api.SetupDiGetClassDevsW(
        GUID_VIGEM_BUS,
        null,
        0n,
        DIGCF_PRESENT | DIGCF_DEVICEINTERFACE,
      ),
    );
    if (isInvalidHandle(devInfo)) return null;

    try {
      const ifData = Buffer.alloc(32);
      ifData.writeUInt32LE(32, 0);
      const ok = this.api.SetupDiEnumDeviceInterfaces(devInfo, null, GUID_VIGEM_BUS, 0, ifData);
      if (!ok) return null;

      const reqSizeBuf = Buffer.alloc(4);
      this.api.SetupDiGetDeviceInterfaceDetailW(devInfo, ifData, null, 0, reqSizeBuf, null);
      const reqSize = reqSizeBuf.readUInt32LE(0);
      if (reqSize <= 8 || reqSize > 4096) return null;

      const detailBuf = Buffer.alloc(reqSize);
      detailBuf.writeUInt32LE(8, 0);
      const got = this.api.SetupDiGetDeviceInterfaceDetailW(
        devInfo,
        ifData,
        detailBuf,
        reqSize,
        reqSizeBuf,
        null,
      );
      if (!got) return null;
      return Buffer.from(detailBuf.subarray(4));
    } finally {
      this.api.SetupDiDestroyDeviceInfoList(devInfo);
    }
  }

  private ensureVirtualControllerPluggedIn(): boolean {
    if (!this.api) return false;
    if (this.vigemHandle !== 0n && this.virtualPluggedIn) {
      return true;
    }

    const pathBuf = this.findViGEmBusDevicePath();
    if (!pathBuf) {
      this.vigemInstalled = false;
      this.lastError = '未检测到 ViGEmBus 驱动';
      return false;
    }

    if (this.vigemHandle === 0n) {
      const h = BigInt(
        this.api.CreateFileW(
          pathBuf,
          GENERIC_READ | GENERIC_WRITE,
          FILE_SHARE_READ | FILE_SHARE_WRITE,
          null,
          OPEN_EXISTING,
          FILE_ATTRIBUTE_NORMAL,
          0n,
        ),
      );
      if (isInvalidHandle(h)) {
        this.lastError = '打开 ViGEmBus 总线失败';
        return false;
      }
      this.vigemHandle = h;

      const verBuf = Buffer.alloc(8);
      verBuf.writeUInt32LE(8, 0);
      verBuf.writeUInt32LE(VIGEM_COMMON_VERSION, 4);
      const bytesOut = Buffer.alloc(4);
      const verOk = this.api.DeviceIoControl(
        this.vigemHandle,
        IOCTL_VIGEM_CHECK_VERSION,
        verBuf,
        verBuf.length,
        null,
        0,
        bytesOut,
        null,
      );
      if (!verOk) {
        this.api.CloseHandle(this.vigemHandle);
        this.vigemHandle = 0n;
        this.lastError = 'ViGEmBus 版本握手失败';
        return false;
      }
    }

    const plugBuf = Buffer.alloc(16);
    plugBuf.writeUInt32LE(16, 0);
    plugBuf.writeUInt32LE(VIGEM_SERIAL_NO, 4);
    plugBuf.writeUInt32LE(VIGEM_TARGET_XBOX360_WIRED, 8);
    plugBuf.writeUInt16LE(X360_DEFAULT_VID, 12);
    plugBuf.writeUInt16LE(X360_DEFAULT_PID, 14);
    const bytesOut = Buffer.alloc(4);

    const plugOk = this.api.DeviceIoControl(
      this.vigemHandle,
      IOCTL_VIGEM_PLUGIN_TARGET,
      plugBuf,
      plugBuf.length,
      null,
      0,
      bytesOut,
      null,
    );
    if (!plugOk) {
      this.lastError = '创建 ViGEmBus 虚拟手柄失败';
      return false;
    }

    const waitBuf = Buffer.alloc(8);
    waitBuf.writeUInt32LE(8, 0);
    waitBuf.writeUInt32LE(VIGEM_SERIAL_NO, 4);
    this.api.DeviceIoControl(
      this.vigemHandle,
      IOCTL_VIGEM_WAIT_DEVICE_READY,
      waitBuf,
      waitBuf.length,
      null,
      0,
      bytesOut,
      null,
    );

    const idxBuf = Buffer.alloc(12);
    idxBuf.writeUInt32LE(12, 0);
    idxBuf.writeUInt32LE(VIGEM_SERIAL_NO, 4);
    idxBuf.writeUInt32LE(0, 8);
    const idxOk = this.api.DeviceIoControl(
      this.vigemHandle,
      IOCTL_XUSB_GET_USER_INDEX,
      idxBuf,
      idxBuf.length,
      idxBuf,
      idxBuf.length,
      bytesOut,
      null,
    );
    if (idxOk) {
      const slot = idxBuf.readUInt32LE(8);
      this.virtualXInputSlot = slot <= 3 ? slot : null;
    } else {
      this.virtualXInputSlot = null;
    }

    this.virtualPluggedIn = true;
    return true;
  }

  private submitVirtualReport(snapshot: ControllerSnapshot | null): void {
    if (!this.api || this.vigemHandle === 0n || !this.virtualPluggedIn) return;
    const reportBuf = encodeXusbSubmitReport(VIGEM_SERIAL_NO, snapshot);
    const bytesOut = Buffer.alloc(4);
    this.api.DeviceIoControl(
      this.vigemHandle,
      IOCTL_XUSB_SUBMIT_REPORT,
      reportBuf,
      reportBuf.length,
      null,
      0,
      bytesOut,
      null,
    );
  }

  private unplugVirtualController(): void {
    if (!this.api) return;
    if (this.vigemHandle !== 0n && this.virtualPluggedIn) {
      try {
        this.submitVirtualReport(null);
        const unplugBuf = Buffer.alloc(8);
        unplugBuf.writeUInt32LE(8, 0);
        unplugBuf.writeUInt32LE(VIGEM_SERIAL_NO, 4);
        const bytesOut = Buffer.alloc(4);
        this.api.DeviceIoControl(
          this.vigemHandle,
          IOCTL_VIGEM_UNPLUG_TARGET,
          unplugBuf,
          unplugBuf.length,
          null,
          0,
          bytesOut,
          null,
        );
      } catch {
      }
    }
    this.virtualPluggedIn = false;
    this.virtualXInputSlot = null;

    if (this.vigemHandle !== 0n) {
      try {
        this.api.CloseHandle(this.vigemHandle);
      } catch {
      }
      this.vigemHandle = 0n;
    }
  }
}
