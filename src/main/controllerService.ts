import koffi from 'koffi';
import { ControllerButtonName, ControllerKind, ControllerSnapshot } from '../shared/types';
import { DEVPKEY_DEVICE_STACK, isInvalidHandle } from './gamepadInterceptor';

const SONY_VID = 0x054c;
const DS4_V1_PID = 0x05c4;
const DS4_V2_PID = 0x09cc;
const DS4_DONGLE_PID = 0x0ba0;
const DUALSENSE_PID = 0x0ce6;
const DUALSENSE_EDGE_PID = 0x0df2;

const GENERIC_READ = 0x80000000;
const GENERIC_WRITE = 0x40000000;
const FILE_SHARE_READ = 0x00000001;
const FILE_SHARE_WRITE = 0x00000002;
const OPEN_EXISTING = 3;
const FILE_FLAG_OVERLAPPED = 0x40000000;
const DIGCF_PRESENT = 0x00000002;
const DIGCF_DEVICEINTERFACE = 0x00000010;
const WAIT_OBJECT_0 = 0x00000000;
const ERROR_IO_PENDING = 997;

function emptyButtons(): Record<ControllerButtonName, boolean> {
  return {
    A: false,
    B: false,
    X: false,
    Y: false,
    LB: false,
    RB: false,
    LT: false,
    RT: false,
    LS: false,
    RS: false,
    DPAD_UP: false,
    DPAD_DOWN: false,
    DPAD_LEFT: false,
    DPAD_RIGHT: false,
    VIEW: false,
    MENU: false,
    TOUCHPAD: false,
  };
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32WithSeed(seedByte: number, data: Buffer, length: number): number {
  let crc = 0xffffffff;
  crc = CRC32_TABLE[(crc ^ seedByte) & 0xff] ^ (crc >>> 8);
  for (let i = 0; i < length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface XInputApi {
  XInputGetState: (dwUserIndex: number, pState: Buffer) => number;
  XInputSetState: (dwUserIndex: number, pVibration: Buffer) => number;
}

interface WinHidApi {
  HidD_GetHidGuid: (guidOut: Buffer) => void;
  HidD_GetAttributes: (handle: bigint, attrsOut: Buffer) => number;
  HidD_GetPreparsedData: (handle: bigint, ppdOut: Buffer) => number;
  HidD_FreePreparsedData: (ppd: bigint) => number;
  HidD_GetFeature: (handle: bigint, reportBuf: Buffer, reportLen: number) => number;
  HidP_GetCaps: (ppd: bigint, capsOut: Buffer) => number;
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
  SetupDiGetDeviceInstanceIdW: (
    devInfoSet: bigint,
    devInfoData: Buffer,
    deviceInstanceIdOut: Buffer,
    deviceInstanceIdSize: number,
    requiredSizeOut: Buffer | null,
  ) => number;
  SetupDiDestroyDeviceInfoList: (devInfoSet: bigint) => number;
  CM_Get_Parent?: (pdnDevInst: Buffer, dnDevInst: number, ulFlags: number) => number;
  CM_Get_Device_IDW?: (dnDevInst: number, buffer: Buffer, bufferLen: number, ulFlags: number) => number;
  CM_Get_DevNode_PropertyW?: (
    dnDevInst: number,
    propertyKey: Buffer,
    propertyTypeOut: Buffer,
    propertyBuffer: Buffer,
    propertyBufferSizeInOut: Buffer,
    ulFlags: number,
  ) => number;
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
  CreateEventW: (
    securityAttrs: Buffer | null,
    manualReset: number,
    initialState: number,
    name: Buffer | null,
  ) => bigint;
  ResetEvent: (handle: bigint) => number;
  ReadFile: (
    handle: bigint,
    buffer: Buffer,
    bytesToRead: number,
    bytesReadOut: Buffer | null,
    overlapped: Buffer,
  ) => number;
  WriteFile: (
    handle: bigint,
    buffer: Buffer,
    bytesToWrite: number,
    bytesWrittenOut: Buffer | null,
    overlapped: Buffer | null,
  ) => number;
  GetOverlappedResult: (
    handle: bigint,
    overlapped: Buffer,
    bytesTransferredOut: Buffer,
    wait: number,
  ) => number;
  WaitForSingleObject: (handle: bigint, timeoutMs: number) => number;
  CancelIo: (handle: bigint) => number;
  GetLastError: () => number;
}

interface SonyDeviceSession {
  handle: bigint;
  eventHandle: bigint;
  overlapped: Buffer;
  readBuf: Buffer;
  bytesOut: Buffer;
  readPending: boolean;
  kind: 'dualsense' | 'dualshock4';
  name: string;
  deviceInstanceId: string | null;
  isBluetooth: boolean;
  lastSnapshot: ControllerSnapshot;
}

export class ControllerService {
  private xinput: XInputApi | null = null;
  private winHid: WinHidApi | null = null;
  private sonySession: SonyDeviceSession | null = null;
  private activeXInputSlot: number | null = null;
  private ignoredXInputSlots: Set<number> = new Set();
  private lastRescanAt = 0;
  private triggerThreshold = 0.45;
  private rumbleStopTimer: NodeJS.Timeout | null = null;
  private currentLightbar: [number, number, number] = [0, 112, 243];
  private currentRumble: [number, number] = [0, 0];

  constructor() {
    if (process.platform === 'win32') {
      this.initXInput();
      this.initWinHid();
    }
  }

  public setTriggerThreshold(threshold: number): void {
    this.triggerThreshold = Math.max(0.1, Math.min(0.95, threshold));
  }

  public setIgnoredXInputSlots(slots: number[]): void {
    this.ignoredXInputSlots = new Set(slots.filter((s) => s >= 0 && s <= 3));
    if (this.activeXInputSlot !== null && this.ignoredXInputSlots.has(this.activeXInputSlot)) {
      this.activeXInputSlot = null;
    }
  }

  public getPhysicalDeviceInstanceIds(): string[] {
    if (this.sonySession?.deviceInstanceId) {
      return [this.sonySession.deviceInstanceId];
    }
    if (this.activeXInputSlot !== null) {
      return this.enumeratePhysicalXInputHidInstances();
    }
    return [];
  }

  private initXInput(): void {
    for (const dll of ['xinput1_4.dll', 'xinput9_1_0.dll', 'xinput1_3.dll']) {
      try {
        const lib = koffi.load(dll);
        this.xinput = {
          XInputGetState: lib.func('uint32 XInputGetState(uint32 dwUserIndex, uint8 *pState)'),
          XInputSetState: lib.func('uint32 XInputSetState(uint32 dwUserIndex, uint8 *pVibration)'),
        };
        break;
      } catch {
      }
    }
  }

  private initWinHid(): void {
    if (process.arch !== 'x64' && process.arch !== 'arm64') return;
    try {
      const hid = koffi.load('hid.dll');
      const setupapi = koffi.load('setupapi.dll');
      const kernel32 = koffi.load('kernel32.dll');
      this.winHid = {
        HidD_GetHidGuid: hid.func('void HidD_GetHidGuid(uint8 *HidGuid)'),
        HidD_GetAttributes: hid.func('uint8 HidD_GetAttributes(uintptr HidDeviceObject, uint8 *Attributes)'),
        HidD_GetPreparsedData: hid.func('uint8 HidD_GetPreparsedData(uintptr HidDeviceObject, uint8 *PreparsedDataOut)'),
        HidD_FreePreparsedData: hid.func('uint8 HidD_FreePreparsedData(uintptr PreparsedData)'),
        HidD_GetFeature: hid.func('uint8 HidD_GetFeature(uintptr HidDeviceObject, uint8 *ReportBuffer, uint32 ReportBufferLength)'),
        HidP_GetCaps: hid.func('int32 HidP_GetCaps(uintptr PreparsedData, uint8 *Capabilities)'),
        SetupDiGetClassDevsW: setupapi.func(
          'uintptr SetupDiGetClassDevsW(uint8 *ClassGuid, uint8 *Enumerator, uintptr hwndParent, uint32 Flags)',
        ),
        SetupDiEnumDeviceInterfaces: setupapi.func(
          'int32 SetupDiEnumDeviceInterfaces(uintptr DeviceInfoSet, uint8 *DeviceInfoData, uint8 *InterfaceClassGuid, uint32 MemberIndex, uint8 *DeviceInterfaceData)',
        ),
        SetupDiGetDeviceInterfaceDetailW: setupapi.func(
          'int32 SetupDiGetDeviceInterfaceDetailW(uintptr DeviceInfoSet, uint8 *DeviceInterfaceData, uint8 *DeviceInterfaceDetailData, uint32 DeviceInterfaceDetailDataSize, uint8 *RequiredSize, uint8 *DeviceInfoData)',
        ),
        SetupDiGetDeviceInstanceIdW: setupapi.func(
          'int32 SetupDiGetDeviceInstanceIdW(uintptr DeviceInfoSet, uint8 *DeviceInfoData, uint8 *DeviceInstanceId, uint32 DeviceInstanceIdSize, uint8 *RequiredSize)',
        ),
        SetupDiDestroyDeviceInfoList: setupapi.func('int32 SetupDiDestroyDeviceInfoList(uintptr DeviceInfoSet)'),
        CreateFileW: kernel32.func(
          'uintptr CreateFileW(uint8 *lpFileName, uint32 dwDesiredAccess, uint32 dwShareMode, uint8 *lpSecurityAttributes, uint32 dwCreationDisposition, uint32 dwFlagsAndAttributes, uintptr hTemplateFile)',
        ),
        CloseHandle: kernel32.func('int32 CloseHandle(uintptr hObject)'),
        CreateEventW: kernel32.func(
          'uintptr CreateEventW(uint8 *lpEventAttributes, int32 bManualReset, int32 bInitialState, uint8 *lpName)',
        ),
        ResetEvent: kernel32.func('int32 ResetEvent(uintptr hEvent)'),
        ReadFile: kernel32.func(
          'int32 ReadFile(uintptr hFile, uint8 *lpBuffer, uint32 nNumberOfBytesToRead, uint8 *lpNumberOfBytesRead, uint8 *lpOverlapped)',
        ),
        WriteFile: kernel32.func(
          'int32 WriteFile(uintptr hFile, uint8 *lpBuffer, uint32 nNumberOfBytesToWrite, uint8 *lpNumberOfBytesWritten, uint8 *lpOverlapped)',
        ),
        GetOverlappedResult: kernel32.func(
          'int32 GetOverlappedResult(uintptr hFile, uint8 *lpOverlapped, uint8 *lpNumberOfBytesTransferred, int32 bWait)',
        ),
        WaitForSingleObject: kernel32.func('uint32 WaitForSingleObject(uintptr hHandle, uint32 dwMilliseconds)'),
        CancelIo: kernel32.func('int32 CancelIo(uintptr hFile)'),
        GetLastError: kernel32.func('uint32 GetLastError()'),
      };
      try {
        const cfgmgr32 = koffi.load('cfgmgr32.dll');
        this.winHid.CM_Get_Parent = cfgmgr32.func(
          'uint32 CM_Get_Parent(uint8 *pdnDevInst, uint32 dnDevInst, uint32 ulFlags)',
        );
        this.winHid.CM_Get_Device_IDW = cfgmgr32.func(
          'uint32 CM_Get_Device_IDW(uint32 dnDevInst, uint8 *Buffer, uint32 BufferLen, uint32 ulFlags)',
        );
        this.winHid.CM_Get_DevNode_PropertyW = cfgmgr32.func(
          'uint32 CM_Get_DevNode_PropertyW(uint32 dnDevInst, uint8 *PropertyKey, uint8 *PropertyType, uint8 *PropertyBuffer, uint8 *PropertyBufferSize, uint32 ulFlags)',
        );
      } catch {
      }
    } catch (err) {
      console.warn('[ControllerService] WinHID init unavailable:', err);
    }
  }

  public poll(): ControllerSnapshot {
    const now = Date.now();

    const scanInterval = this.activeXInputSlot !== null ? 8000 : 2500;
    if (!this.sonySession && now - this.lastRescanAt > scanInterval) {
      this.lastRescanAt = now;
      this.scanForSonyController();
    }

    if (this.sonySession) {
      const dsSnap = this.pollSonySession(now);
      if (dsSnap) {
        this.activeXInputSlot = null;
        return dsSnap;
      }
      this.closeSonySession();
    }

    const xboxSnap = this.pollXInput(now);
    if (xboxSnap) {
      return xboxSnap;
    }

    this.activeXInputSlot = null;
    return {
      connected: false,
      kind: 'unknown',
      name: '未检测到手柄',
      leftStickX: 0,
      leftStickY: 0,
      rightStickX: 0,
      rightStickY: 0,
      leftTrigger: 0,
      rightTrigger: 0,
      buttons: emptyButtons(),
      timestamp: now,
    };
  }

  private pollXInput(now: number): ControllerSnapshot | null {
    if (!this.xinput) return null;
    const stateBuf = Buffer.alloc(16);

    const slotsToCheck =
      this.activeXInputSlot !== null
        ? [this.activeXInputSlot, 0, 1, 2, 3].filter((v, i, arr) => arr.indexOf(v) === i)
        : [0, 1, 2, 3];

    for (const slot of slotsToCheck) {
      if (this.ignoredXInputSlots.has(slot)) continue;
      const res = this.xinput.XInputGetState(slot, stateBuf);
      if (res === 0) {
        this.activeXInputSlot = slot;
        const wButtons = stateBuf.readUInt16LE(4);
        const lt = stateBuf.readUInt8(6) / 255;
        const rt = stateBuf.readUInt8(7) / 255;
        const lx = Math.max(-1, stateBuf.readInt16LE(8) / 32767);
        const ly = -Math.max(-1, stateBuf.readInt16LE(10) / 32767);
        const rx = Math.max(-1, stateBuf.readInt16LE(12) / 32767);
        const ry = -Math.max(-1, stateBuf.readInt16LE(14) / 32767);

        const buttons = emptyButtons();
        buttons.DPAD_UP = (wButtons & 0x0001) !== 0;
        buttons.DPAD_DOWN = (wButtons & 0x0002) !== 0;
        buttons.DPAD_LEFT = (wButtons & 0x0004) !== 0;
        buttons.DPAD_RIGHT = (wButtons & 0x0008) !== 0;
        buttons.MENU = (wButtons & 0x0010) !== 0;
        buttons.VIEW = (wButtons & 0x0020) !== 0;
        buttons.LS = (wButtons & 0x0040) !== 0;
        buttons.RS = (wButtons & 0x0080) !== 0;
        buttons.LB = (wButtons & 0x0100) !== 0;
        buttons.RB = (wButtons & 0x0200) !== 0;
        buttons.A = (wButtons & 0x1000) !== 0;
        buttons.B = (wButtons & 0x2000) !== 0;
        buttons.X = (wButtons & 0x4000) !== 0;
        buttons.Y = (wButtons & 0x8000) !== 0;
        buttons.LT = lt >= this.triggerThreshold;
        buttons.RT = rt >= this.triggerThreshold;

        return {
          connected: true,
          kind: 'xbox',
          name: `Xbox 手柄 ${slot + 1}`,
          leftStickX: lx,
          leftStickY: ly,
          rightStickX: rx,
          rightStickY: ry,
          leftTrigger: lt,
          rightTrigger: rt,
          buttons,
          timestamp: now,
        };
      }
    }
    return null;
  }

  private scanForSonyController(): void {
    if (!this.winHid) return;
    const api = this.winHid;
    const hidGuid = Buffer.alloc(16);
    api.HidD_GetHidGuid(hidGuid);

    const devInfo = BigInt(
      api.SetupDiGetClassDevsW(hidGuid, null, 0n, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE),
    );
    if (isInvalidHandle(devInfo)) return;

    try {
      const ifData = Buffer.alloc(32);
      const reqSizeBuf = Buffer.alloc(4);

      for (let idx = 0; idx < 128; idx++) {
        ifData.fill(0);
        ifData.writeUInt32LE(32, 0);
        const ok = api.SetupDiEnumDeviceInterfaces(devInfo, null, hidGuid, idx, ifData);
        if (!ok) break;

        reqSizeBuf.fill(0);
        api.SetupDiGetDeviceInterfaceDetailW(devInfo, ifData, null, 0, reqSizeBuf, null);
        const reqSize = reqSizeBuf.readUInt32LE(0);
        if (reqSize <= 8 || reqSize > 4096) continue;

        const detailBuf = Buffer.alloc(reqSize);
        detailBuf.writeUInt32LE(8, 0);
        const devInfoData = Buffer.alloc(32);
        devInfoData.writeUInt32LE(32, 0);
        const gotDetail = api.SetupDiGetDeviceInterfaceDetailW(
          devInfo,
          ifData,
          detailBuf,
          reqSize,
          reqSizeBuf,
          devInfoData,
        );
        if (!gotDetail) continue;

        let deviceInstanceId: string | null = null;
        const idBuf = Buffer.alloc(512);
        if (api.SetupDiGetDeviceInstanceIdW(devInfo, devInfoData, idBuf, 256, null)) {
          const parsed = idBuf.toString('utf16le').split('\0')[0]?.trim();
          if (parsed) deviceInstanceId = parsed;
        }

        const pathBuf = detailBuf.subarray(4);
        const handle = BigInt(
          api.CreateFileW(
            pathBuf,
            GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            null,
            OPEN_EXISTING,
            FILE_FLAG_OVERLAPPED,
            0n,
          ),
        );
        if (isInvalidHandle(handle)) continue;

        const attrs = Buffer.alloc(12);
        attrs.writeUInt32LE(12, 0);
        const gotAttrs = api.HidD_GetAttributes(handle, attrs);
        const vid = attrs.readUInt16LE(4);
        const pid = attrs.readUInt16LE(6);

        if (gotAttrs && vid === SONY_VID) {
          let kind: 'dualsense' | 'dualshock4' | null = null;
          let name = '';
          if (pid === DUALSENSE_PID) {
            kind = 'dualsense';
            name = 'DualSense';
          } else if (pid === DUALSENSE_EDGE_PID) {
            kind = 'dualsense';
            name = 'DualSense Edge';
          } else if (pid === DS4_V1_PID || pid === DS4_V2_PID || pid === DS4_DONGLE_PID) {
            kind = 'dualshock4';
            name = 'DualShock 4';
          }

          if (kind) {
            let inputReportLen = 64;
            const ppdOut = Buffer.alloc(8);
            if (api.HidD_GetPreparsedData(handle, ppdOut)) {
              const ppd = ppdOut.readBigUInt64LE(0);
              const caps = Buffer.alloc(64);
              api.HidP_GetCaps(ppd, caps);
              const capLen = caps.readUInt16LE(4);
              if (capLen >= 10 && capLen <= 512) {
                inputReportLen = capLen;
              }
              api.HidD_FreePreparsedData(ppd);
            }

            if (kind === 'dualsense' && inputReportLen >= 78) {
              const feat = Buffer.alloc(41);
              feat[0] = 0x05;
              api.HidD_GetFeature(handle, feat, feat.length);
            }

            const eventHandle = BigInt(api.CreateEventW(null, 1, 0, null));
            const overlapped = Buffer.alloc(32);
            overlapped.writeBigUInt64LE(eventHandle, 24);
            this.sonySession = {
              handle,
              eventHandle,
              overlapped,
              readBuf: Buffer.alloc(inputReportLen),
              bytesOut: Buffer.alloc(4),
              readPending: false,
              kind,
              name,
              deviceInstanceId,
              isBluetooth: inputReportLen >= 78,
              lastSnapshot: {
                connected: true,
                kind,
                name,
                leftStickX: 0,
                leftStickY: 0,
                rightStickX: 0,
                rightStickY: 0,
                leftTrigger: 0,
                rightTrigger: 0,
                buttons: emptyButtons(),
                timestamp: Date.now(),
              },
            };
            return;
          }
        }
        api.CloseHandle(handle);
      }
    } finally {
      api.SetupDiDestroyDeviceInfoList(devInfo);
    }
  }

  private enumeratePhysicalXInputHidInstances(): string[] {
    if (!this.winHid) return [];
    const api = this.winHid;
    const hidGuid = Buffer.alloc(16);
    api.HidD_GetHidGuid(hidGuid);
    const devInfo = BigInt(
      api.SetupDiGetClassDevsW(hidGuid, null, 0n, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE),
    );
    if (isInvalidHandle(devInfo)) return [];

    const primaryResults: string[] = [];
    const fallbackResults: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (target: string[], id: string) => {
      const key = id.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        target.push(id);
      }
    };

    try {
      const ifData = Buffer.alloc(32);
      const reqSizeBuf = Buffer.alloc(4);
      for (let idx = 0; idx < 128; idx++) {
        ifData.fill(0);
        ifData.writeUInt32LE(32, 0);
        if (!api.SetupDiEnumDeviceInterfaces(devInfo, null, hidGuid, idx, ifData)) break;

        reqSizeBuf.fill(0);
        api.SetupDiGetDeviceInterfaceDetailW(devInfo, ifData, null, 0, reqSizeBuf, null);
        const reqSize = reqSizeBuf.readUInt32LE(0);
        if (reqSize <= 8 || reqSize > 4096) continue;

        const detailBuf = Buffer.alloc(reqSize);
        detailBuf.writeUInt32LE(8, 0);
        const devInfoData = Buffer.alloc(32);
        devInfoData.writeUInt32LE(32, 0);
        if (!api.SetupDiGetDeviceInterfaceDetailW(devInfo, ifData, detailBuf, reqSize, reqSizeBuf, devInfoData)) {
          continue;
        }

        const idBuf = Buffer.alloc(512);
        if (!api.SetupDiGetDeviceInstanceIdW(devInfo, devInfoData, idBuf, 256, null)) {
          continue;
        }
        const instanceId = idBuf.toString('utf16le').split('\0')[0]?.trim() ?? '';
        const upper = instanceId.toUpperCase();
        if (!instanceId || upper.includes('VIGEM')) {
          continue;
        }

        // Walk up to 2 ancestor levels (e.g. HID\...&IG_00 -> USB\...&IG_00 -> USB\VID_045E&PID_028E\...)
        // and exclude any device chain backed by ViGEmBus so we never cloak our own virtual controller.
        const devNodeUsesViGEm = (devInst: number): boolean => {
          if (!api.CM_Get_DevNode_PropertyW || devInst === 0) return false;
          const pt = Buffer.alloc(4);
          const buf = Buffer.alloc(1024);
          const sz = Buffer.alloc(4);
          sz.writeUInt32LE(buf.length, 0);
          if (api.CM_Get_DevNode_PropertyW(devInst, DEVPKEY_DEVICE_STACK, pt, buf, sz, 0) !== 0) {
            return false;
          }
          const raw = buf.subarray(0, sz.readUInt32LE(0)).toString('utf16le').toLowerCase();
          return raw.includes('vigembus');
        };

        const addWithSafeAncestors = (target: string[], childId: string) => {
          const collected: string[] = [childId];
          let currentInst = devInfoData.readUInt32LE(20);
          if (devNodeUsesViGEm(currentInst)) return;

          if (api.CM_Get_Parent && api.CM_Get_Device_IDW) {
            for (let depth = 0; depth < 2 && currentInst !== 0; depth++) {
              const parentOut = Buffer.alloc(4);
              if (api.CM_Get_Parent(parentOut, currentInst, 0) !== 0) break;
              const parentInst = parentOut.readUInt32LE(0);
              if (parentInst === 0) break;
              if (devNodeUsesViGEm(parentInst)) return;

              const parentIdBuf = Buffer.alloc(512);
              if (api.CM_Get_Device_IDW(parentInst, parentIdBuf, 256, 0) !== 0) break;
              const parentId = parentIdBuf.toString('utf16le').split('\0')[0]?.trim() ?? '';
              const pUpper = parentId.toUpperCase();
              if (
                parentId &&
                pUpper.includes('VID_') &&
                !pUpper.includes('ROOT_HUB') &&
                !pUpper.includes('VIGEM') &&
                (pUpper.startsWith('USB\\') ||
                  pUpper.startsWith('XGIP\\') ||
                  pUpper.startsWith('XINPUT') ||
                  pUpper.startsWith('BTHENUM\\'))
              ) {
                collected.push(parentId);
                currentInst = parentInst;
              } else {
                break;
              }
            }
          }

          for (const item of collected) {
            pushUnique(target, item);
          }
        };

        // Native XInput HID interfaces (IG_XX) or Bluetooth Xbox gamepads (VID&0002045E)
        if (upper.includes('IG_') || upper.includes('VID&0002045E') || upper.includes('VID_045E')) {
          addWithSafeAncestors(primaryResults, instanceId);
          continue;
        }

        // Skip multi-collection composite keyboards/mice (e.g. QMK/Keychron MI_01&COL03) when searching fallback gamepads.
        if (upper.includes('&COL')) {
          continue;
        }

        const pathBuf = detailBuf.subarray(4);
        const h = BigInt(
          api.CreateFileW(
            pathBuf,
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            null,
            OPEN_EXISTING,
            0,
            0n,
          ),
        );
        if (!isInvalidHandle(h)) {
          try {
            const ppdOut = Buffer.alloc(8);
            if (api.HidD_GetPreparsedData(h, ppdOut)) {
              const ppd = ppdOut.readBigUInt64LE(0);
              const caps = Buffer.alloc(64);
              const status = api.HidP_GetCaps(ppd, caps);
              api.HidD_FreePreparsedData(ppd);
              if (status >= 0) {
                const usage = caps.readUInt16LE(0);
                const usagePage = caps.readUInt16LE(2);
                if (usagePage === 0x01 && (usage === 0x05 || usage === 0x04)) {
                  addWithSafeAncestors(fallbackResults, instanceId);
                }
              }
            }
          } finally {
            api.CloseHandle(h);
          }
        }
      }
    } finally {
      api.SetupDiDestroyDeviceInfoList(devInfo);
    }
    return primaryResults.length > 0 ? primaryResults : fallbackResults;
  }

  private pollSonySession(now: number): ControllerSnapshot | null {
    if (!this.winHid || !this.sonySession) return null;
    const api = this.winHid;
    const s = this.sonySession;

    for (let iter = 0; iter < 8; iter++) {
      if (!s.readPending) {
        api.ResetEvent(s.eventHandle);
        s.overlapped.fill(0, 0, 24);
        s.bytesOut.fill(0);
        const ok = api.ReadFile(s.handle, s.readBuf, s.readBuf.length, null, s.overlapped);
        if (ok) {
          const gotRes = api.GetOverlappedResult(s.handle, s.overlapped, s.bytesOut, 0);
          if (gotRes) {
            const len = s.bytesOut.readUInt32LE(0);
            if (len > 0) this.parseSonyReport(s, s.readBuf, len, now);
          }
          continue;
        } else {
          const err = api.GetLastError();
          if (err === ERROR_IO_PENDING) {
            s.readPending = true;
          } else {
            return null;
          }
        }
      }

      if (s.readPending) {
        const wait = api.WaitForSingleObject(s.eventHandle, 0);
        if (wait === WAIT_OBJECT_0) {
          s.readPending = false;
          const gotRes = api.GetOverlappedResult(s.handle, s.overlapped, s.bytesOut, 0);
          if (!gotRes) {
            return null;
          }
          const len = s.bytesOut.readUInt32LE(0);
          if (len > 0) {
            this.parseSonyReport(s, s.readBuf, len, now);
          }
        } else {
          break;
        }
      }
    }

    s.lastSnapshot.timestamp = now;
    return { ...s.lastSnapshot, buttons: { ...s.lastSnapshot.buttons } };
  }

  private parseSonyReport(
    session: SonyDeviceSession,
    buf: Buffer,
    len: number,
    now: number,
  ): void {
    const reportId = buf[0];
    const buttons = emptyButtons();

    if (session.kind === 'dualsense') {
      if (reportId === 0x01 && len === 10) {
        session.isBluetooth = true;
        const lx = (buf[1] - 128) / 128;
        const ly = (buf[2] - 128) / 128;
        const rx = (buf[3] - 128) / 128;
        const ry = (buf[4] - 128) / 128;
        const b0 = buf[5];
        const b1 = buf[6];
        const b2 = buf[7];
        const lt = buf[8] / 255;
        const rt = buf[9] / 255;
        this.applySonyHat(buttons, b0 & 0x0f);
        buttons.X = (b0 & 0x10) !== 0;
        buttons.A = (b0 & 0x20) !== 0;
        buttons.B = (b0 & 0x40) !== 0;
        buttons.Y = (b0 & 0x80) !== 0;
        buttons.LB = (b1 & 0x01) !== 0;
        buttons.RB = (b1 & 0x02) !== 0;
        buttons.LT = (b1 & 0x04) !== 0 || lt >= this.triggerThreshold;
        buttons.RT = (b1 & 0x08) !== 0 || rt >= this.triggerThreshold;
        buttons.VIEW = (b1 & 0x10) !== 0;
        buttons.MENU = (b1 & 0x20) !== 0;
        buttons.LS = (b1 & 0x40) !== 0;
        buttons.RS = (b1 & 0x80) !== 0;
        buttons.TOUCHPAD = (b2 & 0x02) !== 0;
        session.lastSnapshot = {
          connected: true,
          kind: 'dualsense',
          name: session.name,
          leftStickX: lx,
          leftStickY: ly,
          rightStickX: rx,
          rightStickY: ry,
          leftTrigger: lt,
          rightTrigger: rt,
          buttons,
          timestamp: now,
        };
        return;
      }

      let base = 1;
      if (reportId === 0x31 && len >= 12) {
        session.isBluetooth = true;
        base = 2;
      } else if (reportId === 0x01 && len >= 11) {
        session.isBluetooth = false;
        base = 1;
      } else {
        return;
      }

      const lx = (buf[base + 0] - 128) / 128;
      const ly = (buf[base + 1] - 128) / 128;
      const rx = (buf[base + 2] - 128) / 128;
      const ry = (buf[base + 3] - 128) / 128;
      const lt = buf[base + 4] / 255;
      const rt = buf[base + 5] / 255;
      const b0 = buf[base + 7];
      const b1 = buf[base + 8];
      const b2 = buf[base + 9];

      this.applySonyHat(buttons, b0 & 0x0f);
      buttons.X = (b0 & 0x10) !== 0;
      buttons.A = (b0 & 0x20) !== 0;
      buttons.B = (b0 & 0x40) !== 0;
      buttons.Y = (b0 & 0x80) !== 0;

      buttons.LB = (b1 & 0x01) !== 0;
      buttons.RB = (b1 & 0x02) !== 0;
      buttons.LT = (b1 & 0x04) !== 0 || lt >= this.triggerThreshold;
      buttons.RT = (b1 & 0x08) !== 0 || rt >= this.triggerThreshold;
      buttons.VIEW = (b1 & 0x10) !== 0;
      buttons.MENU = (b1 & 0x20) !== 0;
      buttons.LS = (b1 & 0x40) !== 0;
      buttons.RS = (b1 & 0x80) !== 0;
      buttons.TOUCHPAD = (b2 & 0x02) !== 0;

      session.lastSnapshot = {
        connected: true,
        kind: 'dualsense',
        name: session.name,
        leftStickX: lx,
        leftStickY: ly,
        rightStickX: rx,
        rightStickY: ry,
        leftTrigger: lt,
        rightTrigger: rt,
        buttons,
        timestamp: now,
      };
      return;
    }

    let base = 1;
    if (reportId === 0x11 && len >= 12) {
      session.isBluetooth = true;
      base = 3;
    } else if (reportId === 0x01 && len >= 10) {
      session.isBluetooth = false;
      base = 1;
    } else {
      return;
    }

    const lx = (buf[base + 0] - 128) / 128;
    const ly = (buf[base + 1] - 128) / 128;
    const rx = (buf[base + 2] - 128) / 128;
    const ry = (buf[base + 3] - 128) / 128;
    const b0 = buf[base + 4];
    const b1 = buf[base + 5];
    const b2 = buf[base + 6];
    const lt = buf[base + 7] / 255;
    const rt = buf[base + 8] / 255;

    this.applySonyHat(buttons, b0 & 0x0f);
    buttons.X = (b0 & 0x10) !== 0;
    buttons.A = (b0 & 0x20) !== 0;
    buttons.B = (b0 & 0x40) !== 0;
    buttons.Y = (b0 & 0x80) !== 0;

    buttons.LB = (b1 & 0x01) !== 0;
    buttons.RB = (b1 & 0x02) !== 0;
    buttons.LT = (b1 & 0x04) !== 0 || lt >= this.triggerThreshold;
    buttons.RT = (b1 & 0x08) !== 0 || rt >= this.triggerThreshold;
    buttons.VIEW = (b1 & 0x10) !== 0;
    buttons.MENU = (b1 & 0x20) !== 0;
    buttons.LS = (b1 & 0x40) !== 0;
    buttons.RS = (b1 & 0x80) !== 0;
    buttons.TOUCHPAD = (b2 & 0x02) !== 0;

    session.lastSnapshot = {
      connected: true,
      kind: 'dualshock4',
      name: session.name,
      leftStickX: lx,
      leftStickY: ly,
      rightStickX: rx,
      rightStickY: ry,
      leftTrigger: lt,
      rightTrigger: rt,
      buttons,
      timestamp: now,
    };
  }

  private applySonyHat(buttons: Record<ControllerButtonName, boolean>, hat: number): void {
    buttons.DPAD_UP = hat === 0 || hat === 1 || hat === 7;
    buttons.DPAD_RIGHT = hat === 1 || hat === 2 || hat === 3;
    buttons.DPAD_DOWN = hat === 3 || hat === 4 || hat === 5;
    buttons.DPAD_LEFT = hat === 5 || hat === 6 || hat === 7;
  }

  public pulseRumble(intensity: 'tick' | 'confirm' | 'toggle'): void {
    const preset: Record<typeof intensity, { low: number; high: number; ms: number }> = {
      tick: { low: 0, high: 0.22, ms: 24 },
      confirm: { low: 0.18, high: 0.42, ms: 48 },
      toggle: { low: 0.38, high: 0.52, ms: 85 },
    };
    const { low, high, ms } = preset[intensity];

    if (this.rumbleStopTimer) {
      clearTimeout(this.rumbleStopTimer);
      this.rumbleStopTimer = null;
    }

    this.applyRumble(low, high);
    this.rumbleStopTimer = setTimeout(() => {
      this.applyRumble(0, 0);
      this.rumbleStopTimer = null;
    }, ms);
  }

  private applyRumble(low: number, high: number): void {
    this.currentRumble = [Math.round(low * 255), Math.round(high * 255)];

    if (this.activeXInputSlot !== null && this.xinput) {
      const vib = Buffer.alloc(4);
      vib.writeUInt16LE(Math.round(low * 65535), 0);
      vib.writeUInt16LE(Math.round(high * 65535), 2);
      this.xinput.XInputSetState(this.activeXInputSlot, vib);
      return;
    }

    if (this.sonySession) {
      this.sendSonyOutputReport();
    }
  }

  public setLightbarState(state: 'inactive' | 'pinyin_initial' | 'pinyin_final' | 'symbol'): void {
    const colors: Record<typeof state, [number, number, number]> = {
      inactive: [20, 45, 110],
      pinyin_initial: [0, 125, 255],
      pinyin_final: [90, 210, 255],
      symbol: [165, 95, 255],
    };
    this.currentLightbar = colors[state];
    if (this.sonySession) {
      this.sendSonyOutputReport();
    }
  }

  private sendSonyOutputReport(): void {
    if (!this.winHid || !this.sonySession) return;
    const s = this.sonySession;
    const [r, g, b] = this.currentLightbar;
    const [low, high] = this.currentRumble;

    try {
      if (s.kind === 'dualsense') {
        if (!s.isBluetooth) {
          const report = Buffer.alloc(48);
          report[0] = 0x02;
          report[1] = 0x03;
          report[2] = 0x04;
          report[3] = high;
          report[4] = low;
          report[45] = r;
          report[46] = g;
          report[47] = b;
          this.winHid.WriteFile(s.handle, report, report.length, null, null);
        } else {
          const report = Buffer.alloc(78);
          report[0] = 0x31;
          report[1] = 0x02;
          report[2] = 0x03;
          report[3] = 0x04;
          report[4] = high;
          report[5] = low;
          report[46] = r;
          report[47] = g;
          report[48] = b;
          const crc = crc32WithSeed(0xa2, report, 74);
          report.writeUInt32LE(crc, 74);
          this.winHid.WriteFile(s.handle, report, report.length, null, null);
        }
      } else {
        if (!s.isBluetooth) {
          const report = Buffer.alloc(32);
          report[0] = 0x05;
          report[1] = 0x03;
          report[4] = high;
          report[5] = low;
          report[6] = r;
          report[7] = g;
          report[8] = b;
          this.winHid.WriteFile(s.handle, report, report.length, null, null);
        } else {
          const report = Buffer.alloc(78);
          report[0] = 0x11;
          report[1] = 0xc0;
          report[2] = 0x20;
          report[3] = 0x03;
          report[6] = high;
          report[7] = low;
          report[8] = r;
          report[9] = g;
          report[10] = b;
          const crc = crc32WithSeed(0xa2, report, 74);
          report.writeUInt32LE(crc, 74);
          this.winHid.WriteFile(s.handle, report, report.length, null, null);
        }
      }
    } catch {
      return;
    }
  }

  private closeSonySession(): void {
    if (!this.winHid || !this.sonySession) return;
    try {
      this.winHid.CancelIo(this.sonySession.handle);
      this.winHid.CloseHandle(this.sonySession.handle);
      this.winHid.CloseHandle(this.sonySession.eventHandle);
    } catch {
      this.sonySession = null;
      return;
    }
    this.sonySession = null;
  }

  public dispose(): void {
    if (this.rumbleStopTimer) {
      clearTimeout(this.rumbleStopTimer);
      this.rumbleStopTimer = null;
    }
    this.applyRumble(0, 0);
    this.closeSonySession();
  }
}

export function getControllerDisplayKind(kind: ControllerKind): string {
  switch (kind) {
    case 'dualsense':
      return 'PlayStation DualSense (PS5)';
    case 'dualshock4':
      return 'PlayStation DualShock 4 (PS4)';
    case 'xbox':
      return 'Xbox 控制器';
    default:
      return '未检测到手柄';
  }
}
