import { describe, expect, it } from 'vitest';
import {
  FINAL_GROUPS,
  INITIAL_GROUPS,
  isValidSyllable,
} from '../src/shared/pinyinData';
import {
  findSchemeById,
  resolveFinalKeys,
  resolveFullSyllableKeys,
  resolveInitialKeys,
  validateCustomSchemeJson,
} from '../src/shared/shuangpinSchemes';
import { DEFAULT_APP_CONFIG } from '../src/shared/imePresets';
import {
  ControllerInputStateMachine,
  pickSectorSlot,
} from '../src/shared/inputStateMachine';
import {
  ctlCode,
  decodeMultiSz,
  encodeMultiSz,
  encodeXusbSubmitReport,
  IOCTL_HIDHIDE_GET_ACTIVE,
  IOCTL_HIDHIDE_GET_WHITELIST,
  IOCTL_VIGEM_PLUGIN_TARGET,
  IOCTL_XUSB_GET_USER_INDEX,
  IOCTL_XUSB_SUBMIT_REPORT,
  isInvalidHandle,
  resolveEffectiveInterceptionLayer,
} from '../src/main/gamepadInterceptor';
import {
  buildAdminRelaunchArgs,
  buildFallbackAnchor,
  isGamepadVirtualKey,
  isUipiBlockedByPrivilege,
  SECURITY_MANDATORY_HIGH_RID,
  SECURITY_MANDATORY_LOW_RID,
  SECURITY_MANDATORY_MEDIUM_RID,
  SECURITY_MANDATORY_SYSTEM_RID,
  Win32InputBridge,
} from '../src/main/win32Input';
import {
  compareSemver,
  detectDistribution,
  isSafeGithubDownloadUrl,
  normalizeVersion,
  selectReleaseAsset,
} from '../src/main/updateService';
import {
  buildElevatedInstallScript,
  buildElevatedUninstallScript,
  isAcceptableMsiExitCode,
  parseSetupResultText,
  selectInstallerAsset,
} from '../src/main/driverSetupService';
import { ControllerButtonName, ControllerSnapshot } from '../src/shared/types';

function makeSnapshot(
  overrides: Partial<ControllerSnapshot> & { pressed?: ControllerButtonName[] } = {},
): ControllerSnapshot {
  const buttons: Record<ControllerButtonName, boolean> = {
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
  for (const b of overrides.pressed ?? []) {
    buttons[b] = true;
  }
  return {
    connected: true,
    kind: overrides.kind ?? 'dualsense',
    name: overrides.name ?? 'Test Controller',
    leftStickX: overrides.leftStickX ?? 0,
    leftStickY: overrides.leftStickY ?? 0,
    rightStickX: 0,
    rightStickY: 0,
    leftTrigger: buttons.LT ? 1 : 0,
    rightTrigger: buttons.RT ? 1 : 0,
    buttons,
    timestamp: overrides.timestamp ?? 1000,
  };
}

describe('Pinyin phonetic grouping & valid syllable table', () => {
  it('contains 24 initials across 4 phonetic wheels and 33 finals without separate ün/üan', () => {
    const allInitials = Object.values(INITIAL_GROUPS).flat();
    const allFinals = Object.values(FINAL_GROUPS).flat();
    expect(allInitials).toHaveLength(24);
    expect(allFinals).toHaveLength(33);

    const finalIds = new Set(allFinals.map((f) => f.id));
    expect(finalIds.has('ün')).toBe(false);
    expect(finalIds.has('üan')).toBe(false);
    expect(finalIds.has('vn')).toBe(false);
    expect(finalIds.has('van')).toBe(false);
    expect(finalIds.has('un')).toBe(true);
    expect(finalIds.has('uan')).toBe(true);
  });

  it('allows typing-standard j/q/x/y + un/uan/u/ue and blocks invalid combinations', () => {
    expect(isValidSyllable('j', 'un')).toBe(true);
    expect(isValidSyllable('q', 'uan')).toBe(true);
    expect(isValidSyllable('y', 'uan')).toBe(true);
    expect(isValidSyllable('x', 'ue')).toBe(true);
    expect(isValidSyllable('n', 'v')).toBe(true);
    expect(isValidSyllable('l', 'ue')).toBe(true);
    expect(isValidSyllable('f', 'iang')).toBe(false);
    expect(isValidSyllable('f', 'i')).toBe(false);
    expect(isValidSyllable('zero', 'uang')).toBe(false);
  });
});

describe('Shuangpin & Quanpin dispatch rules', () => {
  it('resolves Xiaohe Shuangpin shuangpin -> ulpb and zero-initial correctly', () => {
    const xiaohe = findSchemeById('xiaohe');
    expect(resolveFullSyllableKeys(xiaohe, 'sh', 'uang')).toBe('ul');
    expect(resolveFullSyllableKeys(xiaohe, 'p', 'in')).toBe('pb');
    expect(resolveInitialKeys(xiaohe, 'zero')).toBeNull();
    expect(resolveFinalKeys(xiaohe, 'zero', 'a')).toBe('aa');
    expect(resolveFinalKeys(xiaohe, 'zero', 'ang')).toBe('ah');
    expect(resolveFullSyllableKeys(xiaohe, 'j', 'un')).toBe('jy');
    expect(resolveFullSyllableKeys(xiaohe, 'q', 'uan')).toBe('qr');
  });

  it('resolves Quanpin including n/l + ue -> nve/lve', () => {
    const quanpin = findSchemeById('quanpin');
    expect(resolveFullSyllableKeys(quanpin, 'sh', 'uang')).toBe('shuang');
    expect(resolveFullSyllableKeys(quanpin, 'p', 'in')).toBe('pin');
    expect(resolveFullSyllableKeys(quanpin, 'n', 'ue')).toBe('nve');
    expect(resolveFullSyllableKeys(quanpin, 'l', 'ue')).toBe('lve');
    expect(resolveFullSyllableKeys(quanpin, 'j', 'ue')).toBe('jue');
    expect(resolveFullSyllableKeys(quanpin, 'zero', 'ang')).toBe('ang');
  });

  it('resolves Microsoft Shuangpin special keys (;, o-zero, n:v, n:ue)', () => {
    const ms = findSchemeById('microsoft');
    expect(resolveFullSyllableKeys(ms, 'b', 'ing')).toBe('b;');
    expect(resolveFullSyllableKeys(ms, 'zero', 'ang')).toBe('oh');
    expect(resolveFullSyllableKeys(ms, 'n', 'v')).toBe('ny');
    expect(resolveFullSyllableKeys(ms, 'n', 'ue')).toBe('nv');
    expect(resolveFullSyllableKeys(ms, 'j', 'ue')).toBe('jt');
  });

  it('validates custom Shuangpin JSON payloads cleanly', () => {
    const bad = validateCustomSchemeJson({ name: 'Broken' });
    expect(bad.ok).toBe(false);

    const xiaohe = findSchemeById('xiaohe');
    const good = validateCustomSchemeJson({
      name: 'My Custom',
      initials: xiaohe.initials,
      finals: xiaohe.finals,
      zeroInitial: xiaohe.zeroInitial,
    });
    expect(good.ok).toBe(true);
  });
});

describe('ControllerInputStateMachine', () => {
  it('activates when anti-conflict combo (LB+LT+RS) is held past holdMs and prevents bounce double-toggle', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG, schemeId: 'xiaohe' });
    expect(sm.isActive()).toBe(false);

    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1000 }));
    expect(sm.isActive()).toBe(false);

    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1040 }));
    expect(sm.isActive()).toBe(false);

    const openEffects = sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1070 }));
    expect(sm.isActive()).toBe(true);
    expect(openEffects.some((e) => e.type === 'mode_toggled' && e.active)).toBe(true);

    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT'], timestamp: 1100 }));
    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1120 }));
    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1200 }));
    expect(sm.isActive()).toBe(true);

    sm.processSnapshot(makeSnapshot({ pressed: [], timestamp: 1550 }));
    sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1600 }));
    const closeEffects = sm.processSnapshot(makeSnapshot({ pressed: ['LB', 'LT', 'RS'], timestamp: 1670 }));
    expect(sm.isActive()).toBe(false);
    expect(closeEffects.some((e) => e.type === 'mode_toggled' && !e.active)).toBe(true);
  });

  it('dispatches immediately on non-zero initial and auto-backspaces on Step 2 B cancel', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG, schemeId: 'quanpin' });
    sm.setActive(true);

    const angleSh = -Math.PI / 2 + 2 * ((Math.PI * 2) / 7);
    const sx = Math.cos(angleSh);
    const sy = Math.sin(angleSh);

    sm.processSnapshot(makeSnapshot({ pressed: ['RB'], leftStickX: sx, leftStickY: sy, timestamp: 100 }));
    const confirmInitialEffects = sm.processSnapshot(
      makeSnapshot({ pressed: ['RB', 'A'], leftStickX: sx, leftStickY: sy, timestamp: 120 }),
    );
    expect(confirmInitialEffects).toContainEqual({ type: 'emit_ascii', text: 'sh' });
    expect(sm.getViewState().step).toBe('final');

    const cancelEffects = sm.processSnapshot(makeSnapshot({ pressed: ['B'], timestamp: 150 }));
    expect(cancelEffects).toContainEqual({
      type: 'emit_key',
      spec: { key: 'Backspace' },
      repeatCount: 2,
    });
    expect(sm.getViewState().step).toBe('initial');
  });

  it('delays dispatch for zero-initial until Step 2 final is chosen', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG, schemeId: 'xiaohe' });
    sm.setActive(true);

    const angleZero = -Math.PI / 2 + 2 * ((Math.PI * 2) / 3);
    sm.processSnapshot(
      makeSnapshot({
        pressed: ['RT'],
        leftStickX: Math.cos(angleZero),
        leftStickY: Math.sin(angleZero),
        timestamp: 200,
      }),
    );
    const step1 = sm.processSnapshot(
      makeSnapshot({
        pressed: ['RT', 'A'],
        leftStickX: Math.cos(angleZero),
        leftStickY: Math.sin(angleZero),
        timestamp: 220,
      }),
    );
    expect(step1.some((e) => e.type === 'emit_ascii')).toBe(false);
    expect(sm.getViewState().step).toBe('final');

    const angleAng = -Math.PI / 2 + 4 * ((Math.PI * 2) / 8);
    sm.processSnapshot(
      makeSnapshot({
        pressed: ['RB'],
        leftStickX: Math.cos(angleAng),
        leftStickY: Math.sin(angleAng),
        timestamp: 260,
      }),
    );
    const step2 = sm.processSnapshot(
      makeSnapshot({
        pressed: ['RB', 'A'],
        leftStickX: Math.cos(angleAng),
        leftStickY: Math.sin(angleAng),
        timestamp: 280,
      }),
    );
    expect(step2).toContainEqual({ type: 'emit_ascii', text: 'ah' });
    expect(sm.getViewState().step).toBe('initial');
  });

  it('hides illegal finals and refuses selecting hidden slots while keeping fixed angles', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG, schemeId: 'xiaohe' });
    sm.setActive(true);

    const angleF = -Math.PI / 2 + 3 * ((Math.PI * 2) / 8);
    sm.processSnapshot(
      makeSnapshot({ pressed: ['LB', 'A'], leftStickX: Math.cos(angleF), leftStickY: Math.sin(angleF), timestamp: 300 }),
    );
    expect(sm.getViewState().pendingInitial).toBe('f');

    const { sectors } = sm.getSectorsForTrigger('LB');
    expect(sectors[0].visible).toBe(true);
    expect(sectors[2].visible).toBe(false);
    expect(sectors[3].visible).toBe(false);

    const angleI = -Math.PI / 2 + 3 * ((Math.PI * 2) / 7);
    expect(pickSectorSlot(Math.cos(angleI), Math.sin(angleI), 0.3, sectors)).toBeNull();
  });

  it('maps D-Pad directly to ArrowUp/Down/Left/Right by default and honors custom overrides', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG });
    sm.setActive(true);

    const up = sm.processSnapshot(makeSnapshot({ pressed: ['DPAD_UP'], timestamp: 500 }));
    const down = sm.processSnapshot(makeSnapshot({ pressed: ['DPAD_DOWN'], timestamp: 520 }));
    const left = sm.processSnapshot(makeSnapshot({ pressed: ['DPAD_LEFT'], timestamp: 540 }));
    const right = sm.processSnapshot(makeSnapshot({ pressed: ['DPAD_RIGHT'], timestamp: 560 }));

    expect(up).toContainEqual({ type: 'emit_key', spec: { key: 'ArrowUp' } });
    expect(down).toContainEqual({ type: 'emit_key', spec: { key: 'ArrowDown' } });
    expect(left).toContainEqual({ type: 'emit_key', spec: { key: 'ArrowLeft' } });
    expect(right).toContainEqual({ type: 'emit_key', spec: { key: 'ArrowRight' } });

    sm.updateConfig({
      ...DEFAULT_APP_CONFIG,
      imeKeys: {
        ...DEFAULT_APP_CONFIG.imeKeys,
        dpad_up: { key: 'PageUp' },
      },
    });
    sm.processSnapshot(makeSnapshot({ pressed: [], timestamp: 580 }));
    const customUp = sm.processSnapshot(makeSnapshot({ pressed: ['DPAD_UP'], timestamp: 600 }));
    expect(customUp).toContainEqual({ type: 'emit_key', spec: { key: 'PageUp' } });
  });

  it('switches automatically between PlayStation and Xbox themes based on controller kind', () => {
    const sm = new ControllerInputStateMachine({ ...DEFAULT_APP_CONFIG, themePreference: 'auto' });
    sm.processSnapshot(makeSnapshot({ kind: 'dualsense', timestamp: 400 }));
    expect(sm.getViewState().activeTheme).toBe('playstation');

    sm.processSnapshot(makeSnapshot({ kind: 'xbox', timestamp: 420 }));
    expect(sm.getViewState().activeTheme).toBe('xbox');
  });
});

describe('Gamepad input interception engine', () => {
  it('identifies VK_GAMEPAD_* range (0xC3..0xDA) strictly', () => {
    expect(isGamepadVirtualKey(0xc2)).toBe(false);
    expect(isGamepadVirtualKey(0xc3)).toBe(true);
    expect(isGamepadVirtualKey(0xd0)).toBe(true);
    expect(isGamepadVirtualKey(0xda)).toBe(true);
    expect(isGamepadVirtualKey(0xdb)).toBe(false);
    expect(isGamepadVirtualKey(0x41)).toBe(false);
    expect(isGamepadVirtualKey(0x0d)).toBe(false);
  });

  it('computes exact HidHide and ViGEmBus IOCTL codes', () => {
    expect(IOCTL_HIDHIDE_GET_WHITELIST).toBe(0x80016000);
    expect(IOCTL_HIDHIDE_GET_ACTIVE).toBe(0x80016010);
    expect(IOCTL_VIGEM_PLUGIN_TARGET).toBe(ctlCode(0x2a, 0x801, 0, 2));
    expect(IOCTL_XUSB_SUBMIT_REPORT).toBe(ctlCode(0x2a, 0xa02, 0, 2));
    expect(IOCTL_XUSB_GET_USER_INDEX).toBe(ctlCode(0x2a, 0xa05, 0, 3));
  });

  it('round-trips UTF-16LE MULTI_SZ lists cleanly for HidHide', () => {
    const emptyBuf = encodeMultiSz([]);
    expect(emptyBuf.length % 2).toBe(0);
    expect(decodeMultiSz(emptyBuf)).toEqual([]);

    const paths = [
      '\\Device\\HarddiskVolume3\\Apps\\LTC Controller Input.exe',
      'HID\\VID_054C&PID_0CE6&MI_03\\8&123456&0&0000',
    ];
    const encoded = encodeMultiSz(paths);
    expect(encoded.length % 2).toBe(0);
    expect(decodeMultiSz(encoded)).toEqual(paths);
  });

  it('encodes XUSB_SUBMIT_REPORT with accurate bitmasks, inverted Y axis, and neutral zeroing', () => {
    const neutral = encodeXusbSubmitReport(1, null);
    expect(neutral.length).toBe(20);
    expect(neutral.readUInt32LE(0)).toBe(20);
    expect(neutral.readUInt32LE(4)).toBe(1);
    expect(neutral.readUInt16LE(8)).toBe(0);
    expect(neutral.readUInt8(10)).toBe(0);
    expect(neutral.readInt16LE(12)).toBe(0);
    expect(neutral.readInt16LE(14)).toBe(0);

    const active = encodeXusbSubmitReport(
      1,
      makeSnapshot({
        pressed: ['A', 'LB', 'DPAD_UP', 'MENU'],
        leftStickX: 0.5,
        leftStickY: -1, // screen-up -> XInput +32767
      }),
    );
    expect(active.readUInt16LE(8)).toBe(0x1000 | 0x0100 | 0x0001 | 0x0010);
    expect(active.readInt16LE(12)).toBe(16384);
    expect(active.readInt16LE(14)).toBe(32767);
  });

  it('resolves the strongest effective interception layer for each mode', () => {
    expect(resolveEffectiveInterceptionLayer('auto', true)).toBe('driver_passthrough');
    expect(resolveEffectiveInterceptionLayer('auto', false)).toBe('focus_shield');
    expect(resolveEffectiveInterceptionLayer('driver', true)).toBe('driver_passthrough');
    expect(resolveEffectiveInterceptionLayer('driver', false)).toBe('focus_shield');
    expect(resolveEffectiveInterceptionLayer('focus_shield', true)).toBe('focus_shield');
    expect(resolveEffectiveInterceptionLayer('focus_shield', false)).toBe('focus_shield');
    expect(resolveEffectiveInterceptionLayer('direct_only', true)).toBe('vk_hook_only');
    expect(resolveEffectiveInterceptionLayer('direct_only', false)).toBe('vk_hook_only');
  });

  it('can cleanly toggle WH_KEYBOARD_LL gamepad VK blocker on Windows without crashing', () => {
    if (process.platform !== 'win32') return;
    const bridge = new Win32InputBridge();
    const installed = bridge.setGamepadVkBlockEnabled(true);
    expect(installed).toBe(true);
    expect(bridge.isGamepadVkBlockActive()).toBe(true);
    bridge.setGamepadVkBlockEnabled(false);
    expect(bridge.isGamepadVkBlockActive()).toBe(false);
    bridge.dispose();
  });
});

describe('UpdateService version comparison and asset selection', () => {
  it('normalizes and compares semantic versions including prereleases', () => {
    expect(normalizeVersion('v0.2.0')).toBe('0.2.0');
    expect(compareSemver('0.2.0', '0.1.0')).toBe(1);
    expect(compareSemver('v0.2.0', '0.2.0')).toBe(0);
    expect(compareSemver('0.1.9', '0.2.0')).toBe(-1);
    expect(compareSemver('0.2.0', '0.2.0-beta.1')).toBe(1);
    expect(compareSemver('0.2.0-beta.2', '0.2.0-beta.1')).toBe(1);
    expect(compareSemver('1.0.0', '0.99.99')).toBe(1);
  });

  it('validates trusted GitHub release download URLs', () => {
    expect(
      isSafeGithubDownloadUrl(
        'https://github.com/LemonTeaCHE/ltc-controller-input/releases/download/v0.2.0/LTC-Controller-Input-0.2.0-Portable.exe',
      ),
    ).toBe(true);
    expect(
      isSafeGithubDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/foo.exe'),
    ).toBe(true);
    expect(isSafeGithubDownloadUrl('http://github.com/insecure.exe')).toBe(false);
    expect(isSafeGithubDownloadUrl('https://evil.example.com/fake.exe')).toBe(false);
  });

  it('detects distribution kind and selects matching EXE asset', () => {
    expect(detectDistribution(false, {})).toBe('development');
    expect(detectDistribution(true, { PORTABLE_EXECUTABLE_FILE: 'D:\\LTC-Portable.exe' })).toBe('portable');
    expect(detectDistribution(true, {})).toBe('installed');

    const assets = [
      {
        name: 'LTC-Controller-Input-0.2.0-Portable.exe',
        downloadUrl: 'https://github.com/LemonTeaCHE/ltc-controller-input/releases/download/v0.2.0/LTC-Controller-Input-0.2.0-Portable.exe',
        size: 80_000_000,
      },
      {
        name: 'LTC-Controller-Input-0.2.0-Setup.exe',
        downloadUrl: 'https://github.com/LemonTeaCHE/ltc-controller-input/releases/download/v0.2.0/LTC-Controller-Input-0.2.0-Setup.exe',
        size: 82_000_000,
      },
    ];

    expect(selectReleaseAsset(assets, 'portable')?.name).toBe('LTC-Controller-Input-0.2.0-Portable.exe');
    expect(selectReleaseAsset(assets, 'installed')?.name).toBe('LTC-Controller-Input-0.2.0-Setup.exe');
    expect(selectReleaseAsset(assets, 'development')?.name).toBe('LTC-Controller-Input-0.2.0-Setup.exe');
  });
});

describe('DriverSetupService one-click silent installer', () => {
  it('selects architecture-appropriate trusted installer assets and rejects debug/untrusted links', () => {
    const assets = [
      {
        name: 'HidHide_1.5.230_arm64.exe',
        downloadUrl: 'https://github.com/nefarius/HidHide/releases/download/v1.5.230/HidHide_1.5.230_arm64.exe',
        size: 5_000_000,
      },
      {
        name: 'HidHide_1.5.230_x64.exe',
        downloadUrl: 'https://github.com/nefarius/HidHide/releases/download/v1.5.230/HidHide_1.5.230_x64.exe',
        size: 5_100_000,
      },
      {
        name: 'HidHide_debug_x64.exe',
        downloadUrl: 'https://github.com/nefarius/HidHide/releases/download/v1.5.230/HidHide_debug_x64.exe',
        size: 5_100_000,
      },
    ];
    expect(selectInstallerAsset(assets, 'x64')?.name).toBe('HidHide_1.5.230_x64.exe');
    expect(selectInstallerAsset(assets, 'arm64')?.name).toBe('HidHide_1.5.230_arm64.exe');
  });

  it('builds single-UAC silent batch script with HidHideCLI registration and pnputil device restart', () => {
    const script = buildElevatedInstallScript({
      vigemInstallerPath: 'C:\\Temp\\ViGEmBus_1.22.0_x64_x86_arm64.exe',
      hidHideInstallerPath: 'C:\\Temp\\HidHide_1.5.230_x64.exe',
      appExecPath: 'D:\\Apps\\LTC Controller Input.exe',
      physicalDeviceIds: ['USB\\VID_045E&PID_0B12\\1234', 'HID\\VID_045E&PID_0B12&IG_00\\5678'],
      resultFilePath: 'C:\\Temp\\result.txt',
    });

    expect(script).toContain('"C:\\Temp\\ViGEmBus_1.22.0_x64_x86_arm64.exe" /exenoui /qn /norestart');
    expect(script).toContain('"C:\\Temp\\HidHide_1.5.230_x64.exe" /exenoui /qn /norestart');
    expect(script).toContain('--app-reg "D:\\Apps\\LTC Controller Input.exe"');
    expect(script).toContain('--dev-hide "USB\\VID_045E&PID_0B12\\1234"');
    expect(script).toContain('--cloak-on');
    expect(script).toContain('pnputil.exe /disable-device "USB\\VID_045E&PID_0B12\\1234"');
    expect(script).toContain('pnputil.exe /enable-device "USB\\VID_045E&PID_0B12\\1234"');
    expect(script).toContain('pnputil.exe /scan-devices');
  });

  it('detects unsigned 64-bit INVALID_HANDLE_VALUE returned by koffi uintptr', () => {
    expect(isInvalidHandle(0n)).toBe(true);
    expect(isInvalidHandle(-1n)).toBe(true);
    expect(isInvalidHandle(0xffffffffn)).toBe(true);
    expect(isInvalidHandle(0xffffffffffffffffn)).toBe(true);
    expect(isInvalidHandle(0x1a1fdcc1bc0n)).toBe(false);
  });

  it('builds clean PowerShell uninstall script for HidHide and ViGEmBus', () => {
    const ps = buildElevatedUninstallScript({
      appExecPath: 'D:\\Apps\\LTC Controller Input.exe',
      physicalDeviceIds: ['USB\\VID_045E&PID_028E\\FLYDIGI_VADER3'],
      resultFilePath: 'C:\\Temp\\uninstall.txt',
    });
    expect(ps).toContain('--cloak-off');
    expect(ps).toContain("--app-unreg 'D:\\Apps\\LTC Controller Input.exe'");
    expect(ps).toContain('msiexec.exe');
    expect(ps).toContain("pnputil.exe /restart-device $id");
    expect(ps).toContain('USB\\VID_045E&PID_028E\\FLYDIGI_VADER3');
  });

  it('parses installer exit codes and reboot requirement accurately', () => {
    expect(isAcceptableMsiExitCode(0)).toBe(true);
    expect(isAcceptableMsiExitCode(3010)).toBe(true);
    expect(isAcceptableMsiExitCode(1638)).toBe(true);
    expect(isAcceptableMsiExitCode(1603)).toBe(false);

    const parsed = parseSetupResultText('EXIT_VIGEM=0\r\nEXIT_HIDHIDE=3010\r\nREBOOT_NEEDED=1\r\n');
    expect(parsed).toEqual({ vigemExit: 0, hidHideExit: 3010, rebootNeeded: true });
  });
});
describe('UIPI elevation detection and admin relaunch helpers', () => {
  it('determines UIPI blocking accurately across integrity levels and ACCESS_DENIED fallbacks', () => {
    // Medium -> High (e.g. normal app -> elevated Listary): blocked
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: false,
        selfIntegrityRid: SECURITY_MANDATORY_MEDIUM_RID,
        targetElevated: true,
        targetIntegrityRid: SECURITY_MANDATORY_HIGH_RID,
        accessDenied: false,
      }),
    ).toBe(true);

    // Medium -> Medium: allowed
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: false,
        selfIntegrityRid: SECURITY_MANDATORY_MEDIUM_RID,
        targetElevated: false,
        targetIntegrityRid: SECURITY_MANDATORY_MEDIUM_RID,
        accessDenied: false,
      }),
    ).toBe(false);

    // Medium -> Low (AppContainer / sandboxed): allowed
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: false,
        selfIntegrityRid: SECURITY_MANDATORY_MEDIUM_RID,
        targetElevated: false,
        targetIntegrityRid: SECURITY_MANDATORY_LOW_RID,
        accessDenied: false,
      }),
    ).toBe(false);

    // High -> High (both admin): allowed
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: true,
        selfIntegrityRid: SECURITY_MANDATORY_HIGH_RID,
        targetElevated: true,
        targetIntegrityRid: SECURITY_MANDATORY_HIGH_RID,
        accessDenied: false,
      }),
    ).toBe(false);

    // High -> System: blocked
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: true,
        selfIntegrityRid: SECURITY_MANDATORY_HIGH_RID,
        targetElevated: true,
        targetIntegrityRid: SECURITY_MANDATORY_SYSTEM_RID,
        accessDenied: false,
      }),
    ).toBe(true);

    // Medium -> ERROR_ACCESS_DENIED on OpenProcess/OpenProcessToken: blocked
    expect(
      isUipiBlockedByPrivilege({
        selfElevated: false,
        selfIntegrityRid: SECURITY_MANDATORY_MEDIUM_RID,
        targetElevated: null,
        targetIntegrityRid: null,
        accessDenied: true,
      }),
    ).toBe(true);
  });

  it('builds proper admin relaunch targets for portable, installed, and dev builds', () => {
    expect(
      buildAdminRelaunchArgs({
        isPackaged: true,
        execPath: 'C:\\Users\\demo\\AppData\\Local\\Temp\\ns123\\LTC Controller Input.exe',
        argv: ['LTC Controller Input.exe'],
        env: {
          PORTABLE_EXECUTABLE_FILE: 'D:\\Tools\\LTC-Controller-Input-0.2.0-Portable.exe',
          PORTABLE_EXECUTABLE_DIR: 'D:\\Tools',
        },
        cwd: 'C:\\Temp',
      }),
    ).toEqual({
      file: 'D:\\Tools\\LTC-Controller-Input-0.2.0-Portable.exe',
      parameters: '',
      directory: 'D:\\Tools',
    });

    expect(
      buildAdminRelaunchArgs({
        isPackaged: true,
        execPath: 'C:\\Program Files\\LTC Controller Input\\LTC Controller Input.exe',
        argv: ['LTC Controller Input.exe'],
        env: {},
        cwd: 'C:\\Program Files\\LTC Controller Input',
      }),
    ).toEqual({
      file: 'C:\\Program Files\\LTC Controller Input\\LTC Controller Input.exe',
      parameters: '',
      directory: 'C:\\Program Files\\LTC Controller Input',
    });

    expect(
      buildAdminRelaunchArgs({
        isPackaged: false,
        execPath: 'D:\\Projects\\app\\node_modules\\electron\\dist\\electron.exe',
        argv: ['electron.exe', 'D:\\My Projects\\app', '--flag'],
        env: {},
        cwd: 'D:\\My Projects\\app',
      }),
    ).toEqual({
      file: 'D:\\Projects\\app\\node_modules\\electron\\dist\\electron.exe',
      parameters: '"D:\\My Projects\\app" --flag',
      directory: 'D:\\My Projects\\app',
    });
  });

  it('inspects self elevation and foreground UIPI status on Windows cleanly', () => {
    if (process.platform !== 'win32') return;
    const bridge = new Win32InputBridge();
    try {
      expect(typeof bridge.isCurrentProcessElevated()).toBe('boolean');
      const fg = bridge.getForegroundWindow();
      const status = bridge.inspectWindowUipiBlock(fg);
      expect(typeof status.blocked).toBe('boolean');
      expect(typeof status.selfElevated).toBe('boolean');
    } finally {
      bridge.dispose();
    }
  });
});

describe('Multi-monitor foreground display overlay positioning', () => {
  it('anchors overlay cleanly at bottom-center of negative-coordinate and standard displays', () => {
    const leftVertical = { x: -1152, y: 0, width: 1152, height: 2008 };
    expect(buildFallbackAnchor(leftVertical, 412, 356)).toEqual({ x: -782, y: 1624 });

    const primary = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(buildFallbackAnchor(primary, 412, 356)).toEqual({ x: 754, y: 656 });
  });

  it('queries Win32 monitor info for the foreground window cleanly on Windows', () => {
    if (process.platform !== 'win32') return;
    const bridge = new Win32InputBridge();
    try {
      const fg = bridge.getForegroundWindow();
      if (fg !== 0n) {
        const monitorInfo = bridge.getMonitorInfoForWindow(fg);
        if (monitorInfo) {
          expect(monitorInfo.monitorRect.right).toBeGreaterThan(monitorInfo.monitorRect.left);
          expect(monitorInfo.monitorRect.bottom).toBeGreaterThan(monitorInfo.monitorRect.top);
        }
      }
    } finally {
      bridge.dispose();
    }
  });
});
