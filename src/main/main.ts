import fs from 'fs';
import path from 'path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  net,
  screen,
  shell,
  Tray,
} from 'electron';
import { ConfigStore } from './configStore';
import { ControllerService } from './controllerService';
import {
  GamepadInterceptor,
  resolveEffectiveInterceptionLayer,
} from './gamepadInterceptor';
import { DriverSetupService } from './driverSetupService';
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  UpdateService,
} from './updateService';
import { buildAdminRelaunchArgs, buildFallbackAnchor, Win32InputBridge } from './win32Input';
import { ControllerInputStateMachine, MachineEffect } from '../shared/inputStateMachine';
import { validateCustomSchemeJson } from '../shared/shuangpinSchemes';
import {
  AppConfig,
  ControllerButtonName,
  ControllerKind,
  ControllerSnapshot,
  DriverSetupState,
  InterceptionStatus,
  OverlayViewState,
  UipiBlockStatus,
  UpdateState,
  WheelTrigger,
} from '../shared/types';

const OVERLAY_WIDTH = 412;
const OVERLAY_HEIGHT = 356;
const OVERLAY_HEIGHT_FOCUS_SHIELD = 416;

let overlayWindow: BrowserWindow | null = null;
let dashboardWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

let configStore: ConfigStore;
let win32Input: Win32InputBridge;
let controllerService: ControllerService;
let gamepadInterceptor: GamepadInterceptor;
let driverSetupService: DriverSetupService;
let updateService: UpdateService;
let stateMachine: ControllerInputStateMachine;
let pollTimer: NodeJS.Timeout | null = null;
let startupUpdateTimer: NodeJS.Timeout | null = null;
let lastBroadcastHash = '';

let focusShieldActive = false;
let focusShieldTargetHwnd: bigint = 0n;
let lastOverlayDisplayId: number | null = null;
let lastOverlayScaleFactor: number | null = null;
let currentUipiStatus: UipiBlockStatus = {
  blocked: false,
  selfElevated: false,
  targetProcessName: null,
};
let lastUipiCheckFgHwnd: bigint = 0n;
let lastUipiCheckAt = 0;
let lastDriverSetupAttemptAt = 0;
let pollingPaused = false;

let simState: {
  active: boolean;
  kind: ControllerKind;
  trigger: WheelTrigger | null;
  stickX: number;
  stickY: number;
  pulseButton: ControllerButtonName | null;
} = {
  active: false,
  kind: 'dualsense',
  trigger: null,
  stickX: 0,
  stickY: 0,
  pulseButton: null,
};

function getRendererUrl(hashRoute: 'overlay' | 'dashboard'): string {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return `${devUrl}#${hashRoute}`;
  }
  const indexPath = path.join(__dirname, '..', '..', 'dist', 'index.html');
  return `file://${indexPath.replace(/\\/g, '/')}#${hashRoute}`;
}

function loadAppIcon(size?: number): Electron.NativeImage {
  const pngPath = path.join(__dirname, '..', '..', 'build', 'icon.png');
  if (fs.existsSync(pngPath)) {
    const img = nativeImage.createFromPath(pngPath);
    if (!img.isEmpty()) {
      return size ? img.resize({ width: size, height: size, quality: 'best' }) : img;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="15" fill="#141720" stroke="rgba(255,255,255,0.2)" stroke-width="1"/>
    <circle cx="16" cy="16" r="6" fill="none" stroke="#38bdf8" stroke-width="2"/>
    <circle cx="16" cy="16" r="2.2" fill="#22c55e"/>
  </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function createOverlayWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.once('ready-to-show', () => {
    win32Input.makeWindowNonActivating(win.getNativeWindowHandle());
  });

  win.loadURL(getRendererUrl('overlay'));
  return win;
}

function createDashboardWindow(): BrowserWindow {
  const isWin11 = process.platform === 'win32';
  const win = new BrowserWindow({
    width: 800,
    height: 580,
    minWidth: 740,
    minHeight: 520,
    backgroundColor: isWin11 ? '#00000000' : '#1c1c1c',
    backgroundMaterial: isWin11 ? 'mica' : 'none',
    title: 'LTC 控制器输入法',
    icon: loadAppIcon(256),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      simState.active = false;
      simState.trigger = null;
      simState.stickX = 0;
      simState.stickY = 0;
      win.hide();
    }
  });

  win.loadURL(getRendererUrl('dashboard'));
  return win;
}

function getInterceptionStatus(): InterceptionStatus {
  const config = configStore.get();
  const driverReady = gamepadInterceptor.isDriverInterceptionReady();
  const effectiveLayer = resolveEffectiveInterceptionLayer(config.interceptionMode, driverReady);
  return {
    configuredMode: config.interceptionMode,
    effectiveLayer,
    vkHookActive: win32Input.isGamepadVkBlockActive(),
    focusShieldActive,
    passthroughMuted: gamepadInterceptor.isMuted(),
    drivers: gamepadInterceptor.getCapabilities(),
  };
}

function syncDriverPassthrough(physicalSnap: ControllerSnapshot, forceAttempt = false): void {
  const config = configStore.get();
  const wantsDriver = config.interceptionMode === 'auto' || config.interceptionMode === 'driver';
  const caps = gamepadInterceptor.getCapabilities();

  if (!wantsDriver) {
    if (caps.virtualPluggedIn || caps.physicalCloaked) {
      gamepadInterceptor.teardownDriverPassthrough();
      controllerService.setIgnoredXInputSlots([]);
    }
    return;
  }

  if (!physicalSnap.connected) {
    if (caps.virtualPluggedIn || caps.physicalCloaked) {
      gamepadInterceptor.teardownDriverPassthrough();
      controllerService.setIgnoredXInputSlots([]);
    }
    return;
  }

  if (!gamepadInterceptor.isDriverInterceptionReady()) {
    const now = Date.now();
    if (
      (caps.hidHideAccessible && caps.vigemInstalled) &&
      (forceAttempt || now - lastDriverSetupAttemptAt > 2500)
    ) {
      lastDriverSetupAttemptAt = now;
      const physicalIds = controllerService.getPhysicalDeviceInstanceIds();
      if (physicalIds.length > 0 && gamepadInterceptor.ensureDriverPassthrough(physicalIds)) {
        const virtualSlot = gamepadInterceptor.getVirtualXInputSlot();
        controllerService.setIgnoredXInputSlots(virtualSlot !== null ? [virtualSlot] : []);
        gamepadInterceptor.setMuted(stateMachine.isActive());
        broadcastState(true);
      } else if (forceAttempt) {
        broadcastState(true);
      }
    }
    return;
  }

  const virtualSlot = gamepadInterceptor.getVirtualXInputSlot();
  if (virtualSlot !== null) {
    controllerService.setIgnoredXInputSlots([virtualSlot]);
  }
  gamepadInterceptor.forwardSnapshotIfActive(physicalSnap);
}

function captureForegroundTargetHwnd(): bigint {
  const fg = win32Input.getForegroundWindow();
  const overlayHwnd =
    overlayWindow && !overlayWindow.isDestroyed()
      ? win32Input.readNativeHwnd(overlayWindow.getNativeWindowHandle())
      : 0n;
  return fg !== 0n && fg !== overlayHwnd ? fg : 0n;
}

function positionOverlayOnForegroundDisplay(
  targetHwnd: bigint,
  overlayHeight = OVERLAY_HEIGHT,
): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;

  let targetDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  if (targetHwnd !== 0n) {
    const monitorInfo = win32Input.getMonitorInfoForWindow(targetHwnd);
    if (monitorInfo) {
      const centerDip = screen.screenToDipPoint(monitorInfo.center);
      targetDisplay = screen.getDisplayNearestPoint(centerDip);
    }
  }

  const anchor = buildFallbackAnchor(targetDisplay.workArea, OVERLAY_WIDTH, overlayHeight);
  const bounds = {
    x: anchor.x,
    y: anchor.y,
    width: OVERLAY_WIDTH,
    height: overlayHeight,
  };

  const dpiChanged =
    lastOverlayDisplayId !== null &&
    lastOverlayDisplayId !== targetDisplay.id &&
    lastOverlayScaleFactor !== targetDisplay.scaleFactor;

  overlayWindow.setBounds(bounds, false);
  if (dpiChanged) {
    overlayWindow.setBounds(bounds, false);
  }

  lastOverlayDisplayId = targetDisplay.id;
  lastOverlayScaleFactor = targetDisplay.scaleFactor;
}

function revealActiveOverlay(useFocusShield: boolean): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const overlayHwnd = win32Input.readNativeHwnd(overlayWindow.getNativeWindowHandle());
  if (useFocusShield) {
    overlayWindow.setFocusable(true);
    overlayWindow.setIgnoreMouseEvents(false);
    win32Input.makeWindowFocusable(overlayWindow.getNativeWindowHandle());
    overlayWindow.show();
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.moveTop();
    win32Input.focusWindow(overlayHwnd);
    overlayWindow.focus();
    overlayWindow.webContents.focus();
    overlayWindow.webContents.send('focus-shield:focus');
  } else {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    overlayWindow.setFocusable(false);
    win32Input.makeWindowNonActivating(overlayWindow.getNativeWindowHandle());
    overlayWindow.showInactive();
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.moveTop();
  }
}

function executeEffects(effects: MachineEffect[]): void {
  const config = configStore.get();
  for (const eff of effects) {
    switch (eff.type) {
      case 'emit_ascii':
        win32Input.emitAsciiForIme(eff.text);
        break;
      case 'emit_unicode':
        win32Input.emitUnicodeText(eff.text);
        break;
      case 'emit_key':
        win32Input.emitKeySpec(eff.spec, eff.repeatCount ?? 1);
        break;
      case 'rumble':
        if (config.enableRumble) {
          controllerService.pulseRumble(eff.intensity);
        }
        break;
      case 'lightbar':
        if (config.enableLightbar) {
          controllerService.setLightbarState(eff.state);
        }
        break;
      case 'mode_toggled':
        if (eff.active) {
          win32Input.setGamepadVkBlockEnabled(true);
          gamepadInterceptor.setMuted(true);

          const status = getInterceptionStatus();
          const useFocusShield = status.effectiveLayer === 'focus_shield';

          if (overlayWindow && !overlayWindow.isDestroyed()) {
            const targetHwnd = captureForegroundTargetHwnd();
            lastUipiCheckFgHwnd = targetHwnd;
            lastUipiCheckAt = Date.now();
            currentUipiStatus = win32Input.inspectWindowUipiBlock(targetHwnd);

            focusShieldActive = useFocusShield;
            focusShieldTargetHwnd = useFocusShield ? targetHwnd : 0n;

            positionOverlayOnForegroundDisplay(
              targetHwnd,
              useFocusShield ? OVERLAY_HEIGHT_FOCUS_SHIELD : OVERLAY_HEIGHT,
            );
            revealActiveOverlay(useFocusShield);
          }
        } else {
          lastUipiCheckFgHwnd = 0n;
          currentUipiStatus = {
            blocked: false,
            selfElevated: win32Input.isCurrentProcessElevated(),
            targetProcessName: null,
          };
          win32Input.setGamepadVkBlockEnabled(false);
          gamepadInterceptor.setMuted(false);

          const targetToRestore = focusShieldActive ? focusShieldTargetHwnd : 0n;
          focusShieldActive = false;
          focusShieldTargetHwnd = 0n;

          if (targetToRestore !== 0n && win32Input.isWindowValid(targetToRestore)) {
            win32Input.focusWindow(targetToRestore);
          }

          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.hide();
            overlayWindow.setIgnoreMouseEvents(true, { forward: true });
            overlayWindow.setFocusable(false);
            win32Input.makeWindowNonActivating(overlayWindow.getNativeWindowHandle());
          }
        }
        rebuildTrayMenu();
        broadcastState(true);
        break;
    }
  }
}

function buildViewStateWithInterception(): OverlayViewState {
  const base = stateMachine.getViewState();
  const interceptionStatus = getInterceptionStatus();
  return {
    ...base,
    focusShieldActive,
    effectiveInterceptionLayer: interceptionStatus.effectiveLayer,
    interceptionStatus,
    uipiStatus: currentUipiStatus,
  };
}

function broadcastState(force = false): void {
  const state: OverlayViewState = buildViewStateWithInterception();
  const dashboardVisible = Boolean(
    dashboardWindow && !dashboardWindow.isDestroyed() && dashboardWindow.isVisible(),
  );
  const hash = JSON.stringify({
    a: state.active,
    sm: state.subMode,
    st: state.step,
    pi: state.pendingInitial,
    tr: state.activeTrigger,
    sl: state.selectedSlotIndex,
    sx: Math.round(state.stickX * 25),
    sy: Math.round(state.stickY * 25),
    ck: state.controllerKind,
    cc: state.controllerConnected,
    th: state.activeTheme,
    sc: state.schemeName,
    kh: state.showKeyHints,
    le: state.lastEmitted,
    fs: state.focusShieldActive,
    el: state.effectiveInterceptionLayer,
    vk: state.interceptionStatus?.vkHookActive,
    vr: state.interceptionStatus?.drivers.physicalStackAttached,
    vp: state.interceptionStatus?.drivers.virtualPluggedIn,
    ub: state.uipiStatus?.blocked,
    up: state.uipiStatus?.targetProcessName,
    se: state.uipiStatus?.selfElevated,
    pb: dashboardVisible ? state.pressedButtons : undefined,
    lt: dashboardVisible ? Math.round(state.leftTrigger * 20) : undefined,
    rt: dashboardVisible ? Math.round(state.rightTrigger * 20) : undefined,
  });

  if (!force && hash === lastBroadcastHash) return;
  lastBroadcastHash = hash;

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('state:update', state);
  }
  if (dashboardVisible && dashboardWindow) {
    dashboardWindow.webContents.send('state:update', state);
  }
}

function buildSimulatedSnapshot(): ControllerSnapshot {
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
  if (simState.trigger) {
    buttons[simState.trigger] = true;
  }
  if (simState.pulseButton) {
    buttons[simState.pulseButton] = true;
    simState.pulseButton = null;
  }
  return {
    connected: true,
    kind: simState.kind,
    name:
      simState.kind === 'dualsense'
        ? '虚拟 DualSense (PS5 演示)'
        : simState.kind === 'dualshock4'
          ? '虚拟 DualShock 4 (PS4 演示)'
          : '虚拟 Xbox 控制器 (演示)',
    leftStickX: simState.stickX,
    leftStickY: simState.stickY,
    rightStickX: 0,
    rightStickY: 0,
    leftTrigger: simState.trigger === 'LT' ? 1 : 0,
    rightTrigger: simState.trigger === 'RT' ? 1 : 0,
    buttons,
    timestamp: Date.now(),
  };
}

function startPollingLoop(): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (pollingPaused) return;
    const physicalSnap = controllerService.poll();
    if (simState.active && physicalSnap.connected) {
      const anyPhysicalPressed = Object.values(physicalSnap.buttons).some(Boolean);
      if (anyPhysicalPressed) {
        simState.active = false;
        simState.trigger = null;
        simState.stickX = 0;
        simState.stickY = 0;
        simState.pulseButton = null;
      }
    }
    const snap = simState.active ? buildSimulatedSnapshot() : physicalSnap;
    const effects = stateMachine.processSnapshot(snap);
    if (effects.length > 0) {
      executeEffects(effects);
    }
    if (!simState.active) {
      syncDriverPassthrough(physicalSnap);
    }
    // Quietly refresh UIPI warning if user clicks another window while overlay is open
    // (without moving/jumping the overlay).
    if (stateMachine.isActive() && !focusShieldActive) {
      const now = Date.now();
      if (now - lastUipiCheckAt >= 300) {
        lastUipiCheckAt = now;
        const fg = captureForegroundTargetHwnd();
        if (fg !== 0n && fg !== lastUipiCheckFgHwnd) {
          lastUipiCheckFgHwnd = fg;
          currentUipiStatus = win32Input.inspectWindowUipiBlock(fg);
        }
      }
    }
    broadcastState(false);
  }, 8);
}

function openDashboardOnTab(tab?: 'general' | 'keys' | 'appearance' | 'about'): void {
  if (!dashboardWindow || dashboardWindow.isDestroyed()) return;
  dashboardWindow.show();
  dashboardWindow.focus();
  broadcastState(true);
  if (tab) {
    dashboardWindow.webContents.send('dashboard:navigate', tab);
  }
}

function broadcastUpdateState(state: UpdateState): void {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('update:state', state);
  }
  rebuildTrayMenu();
}

function broadcastDriverSetupState(state: DriverSetupState): void {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('interception:setupState', state);
  }
}

function relaunchAppAsAdministrator(): { ok: boolean; alreadyElevated?: boolean; error?: string } {
  if (win32Input.isCurrentProcessElevated()) {
    return { ok: true, alreadyElevated: true };
  }
  const relaunch = buildAdminRelaunchArgs({
    isPackaged: app.isPackaged,
    execPath: process.execPath,
    argv: process.argv,
    env: process.env,
    cwd: process.cwd(),
  });
  app.releaseSingleInstanceLock();
  const res = win32Input.relaunchAsAdministrator(relaunch);
  if (res.ok) {
    isQuitting = true;
    app.quit();
    return { ok: true };
  }
  app.requestSingleInstanceLock();
  return res;
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const active = stateMachine.isActive();
  const config = configStore.get();
  const isElevated = win32Input.isCurrentProcessElevated();
  const updateState = updateService?.getState();
  const hasNewVersion =
    updateState &&
    (updateState.phase === 'available' ||
      updateState.phase === 'downloading' ||
      updateState.phase === 'downloaded') &&
    updateState.latestVersion;

  const menu = Menu.buildFromTemplate([
    {
      label: active ? '● 输入模式已开启（点击关闭）' : '○ 输入模式已休眠（点击开启）',
      click: () => {
        const effects = stateMachine.setActive(!stateMachine.isActive());
        executeEffects(effects);
        broadcastState(true);
      },
    },
    { type: 'separator' },
    {
      label: '打开设置与向导面板',
      click: () => openDashboardOnTab(),
    },
    {
      label: hasNewVersion
        ? `★ 发现新版本 v${updateState.latestVersion}（点击更新）`
        : `关于与检查更新 (v${app.getVersion()})`,
      click: () => {
        openDashboardOnTab('about');
        if (!hasNewVersion && updateService && updateState?.phase !== 'checking') {
          void updateService.checkForUpdates();
        }
      },
    },
    {
      label: '主题外观',
      submenu: [
        {
          label: '自动识别',
          type: 'radio',
          checked: config.themePreference === 'auto',
          click: () => updateAppConfig({ themePreference: 'auto' }),
        },
        {
          label: 'PlayStation 5',
          type: 'radio',
          checked: config.themePreference === 'playstation',
          click: () => updateAppConfig({ themePreference: 'playstation' }),
        },
        {
          label: 'Xbox',
          type: 'radio',
          checked: config.themePreference === 'xbox',
          click: () => updateAppConfig({ themePreference: 'xbox' }),
        },
      ],
    },
    {
      label: '输入时屏蔽游戏操控',
      type: 'checkbox',
      checked: config.interceptionMode !== 'direct_only',
      click: (item) =>
        updateAppConfig({ interceptionMode: item.checked ? 'auto' : 'direct_only' }),
    },
    isElevated
      ? {
          label: '已以管理员身份运行（支持管理员窗口输入）',
          enabled: false,
        }
      : {
          label: '以管理员身份重启（支持管理员窗口输入）',
          click: () => {
            relaunchAppAsAdministrator();
          },
        },
    { type: 'separator' },
    {
      label: '退出 LTC 控制器输入法',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function updateAppConfig(patch: Partial<AppConfig>): AppConfig {
  const updated = configStore.update(patch);
  stateMachine.updateConfig(updated);
  controllerService.setTriggerThreshold(updated.triggerThreshold);
  if (patch.interceptionMode !== undefined) {
    const physicalSnap = controllerService.poll();
    syncDriverPassthrough(physicalSnap, true);
  }
  rebuildTrayMenu();
  broadcastState(true);
  return updated;
}

function registerIpcHandlers(): void {
  ipcMain.handle('config:get', () => configStore.get());
  ipcMain.handle('config:update', (_e, patch: Partial<AppConfig>) => updateAppConfig(patch));
  ipcMain.handle('config:reset', () => {
    const reset = configStore.reset();
    stateMachine.updateConfig(reset);
    controllerService.setTriggerThreshold(reset.triggerThreshold);
    rebuildTrayMenu();
    broadcastState(true);
    return reset;
  });

  ipcMain.handle('scheme:import', (_e, jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText);
      const result = validateCustomSchemeJson(parsed);
      if (!result.ok) {
        return result;
      }
      const current = configStore.get();
      const filtered = current.customSchemes.filter((s) => s.id !== result.scheme.id);
      const nextConfig = updateAppConfig({
        customSchemes: [...filtered, result.scheme],
        schemeId: result.scheme.id,
      });
      return { ok: true, scheme: result.scheme, config: nextConfig };
    } catch (err) {
      return { ok: false, error: `JSON 解析失败: ${(err as Error).message}` };
    }
  });

  ipcMain.handle('scheme:delete', (_e, schemeId: string) => {
    const current = configStore.get();
    const nextSchemes = current.customSchemes.filter((s) => s.id !== schemeId);
    const nextSchemeId = current.schemeId === schemeId ? 'xiaohe' : current.schemeId;
    return updateAppConfig({ customSchemes: nextSchemes, schemeId: nextSchemeId });
  });

  ipcMain.handle('state:get', () => buildViewStateWithInterception());

  ipcMain.handle('interception:getStatus', () => getInterceptionStatus());

  ipcMain.handle('interception:reprobe', () => {
    gamepadInterceptor.probeDrivers();
    const physicalSnap = controllerService.poll();
    syncDriverPassthrough(physicalSnap, true);
    broadcastState(true);
    return getInterceptionStatus();
  });

  ipcMain.handle('interception:getSetupState', () => driverSetupService.getState());

  ipcMain.handle('interception:install', async () => {
    if (configStore.get().interceptionMode === 'direct_only') {
      updateAppConfig({ interceptionMode: 'auto' });
    }
    const physicalIds = controllerService.getPhysicalDeviceInstanceIds();
    try {
      return await driverSetupService.installAndActivate({
        currentCapabilities: gamepadInterceptor.probeDrivers(),
        physicalDeviceIds: physicalIds,
        onPauseBeforeRestart: () => {
          pollingPaused = true;
          gamepadInterceptor.teardownDriverPassthrough();
          controllerService.setIgnoredXInputSlots([]);
        },
        onReprobeAndActivate: () => {
          pollingPaused = false;
          gamepadInterceptor.probeDrivers();
          const physicalSnap = controllerService.poll();
          syncDriverPassthrough(physicalSnap, true);
          const latestCaps = gamepadInterceptor.getCapabilities();
          broadcastState(true);
          return latestCaps;
        },
      });
    } finally {
      pollingPaused = false;
      broadcastState(true);
    }
  });

  ipcMain.handle('interception:refreshDevices', async () => {
    const physicalIds = controllerService.getPhysicalDeviceInstanceIds();
    try {
      return await driverSetupService.refreshPhysicalDevices({
        physicalDeviceIds: physicalIds,
        onPauseBeforeRestart: () => {
          pollingPaused = true;
          gamepadInterceptor.teardownDriverPassthrough();
          controllerService.setIgnoredXInputSlots([]);
        },
        onReprobeAndActivate: () => {
          pollingPaused = false;
          gamepadInterceptor.probeDrivers();
          const physicalSnap = controllerService.poll();
          syncDriverPassthrough(physicalSnap, true);
          const latestCaps = gamepadInterceptor.getCapabilities();
          broadcastState(true);
          return latestCaps;
        },
      });
    } finally {
      pollingPaused = false;
      broadcastState(true);
    }
  });

  ipcMain.handle('interception:uninstall', async () => {
    const physicalIds = controllerService.getPhysicalDeviceInstanceIds();
    try {
      return await driverSetupService.uninstallAll({
        physicalDeviceIds: physicalIds,
        onBeforeUninstall: () => {
          pollingPaused = true;
          gamepadInterceptor.teardownDriverPassthrough();
          controllerService.setIgnoredXInputSlots([]);
          broadcastState(true);
        },
        onAfterUninstall: () => {
          pollingPaused = false;
          const caps = gamepadInterceptor.probeDrivers();
          controllerService.setIgnoredXInputSlots([]);
          broadcastState(true);
          return caps;
        },
      });
    } finally {
      pollingPaused = false;
      broadcastState(true);
    }
  });

  ipcMain.handle('focusShield:commit', async (_e, text: string) => {
    const targetHwnd = focusShieldTargetHwnd;
    const config = configStore.get();
    const effects = stateMachine.setActive(false);
    executeEffects(effects);
    broadcastState(true);

    if (targetHwnd !== 0n && win32Input.isWindowValid(targetHwnd)) {
      const deadline = Date.now() + 180;
      while (Date.now() < deadline && win32Input.getForegroundWindow() !== targetHwnd) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      await new Promise((resolve) => setTimeout(resolve, 25));

      if (text.length > 0) {
        win32Input.emitUnicodeText(text);
        if (config.focusShieldAutoEnter) {
          await new Promise((resolve) => setTimeout(resolve, 20));
          win32Input.emitKeySpec({ key: 'Enter' });
        }
      } else {
        win32Input.emitKeySpec({ key: 'Enter' });
      }
    }
  });

  ipcMain.handle('focusShield:cancel', () => {
    const effects = stateMachine.setActive(false);
    executeEffects(effects);
    broadcastState(true);
  });

  ipcMain.handle('input:setActive', (_e, active: boolean) => {
    const effects = stateMachine.setActive(active);
    executeEffects(effects);
    broadcastState(true);
    return stateMachine.isActive();
  });

  ipcMain.handle('controller:testRumble', (_e, intensity: 'tick' | 'confirm' | 'toggle') => {
    controllerService.pulseRumble(intensity);
  });

  ipcMain.handle(
    'controller:simulate',
    (
      _e,
      action: {
        kind?: 'xbox' | 'dualsense' | 'dualshock4';
        trigger?: WheelTrigger | null;
        stickX?: number;
        stickY?: number;
        pressA?: boolean;
        pressB?: boolean;
        pressX?: boolean;
        pressY?: boolean;
      },
    ) => {
      simState.active = true;
      if (action.kind) simState.kind = action.kind;
      if (action.trigger !== undefined) simState.trigger = action.trigger;
      if (action.stickX !== undefined) simState.stickX = action.stickX;
      if (action.stickY !== undefined) simState.stickY = action.stickY;
      if (action.pressA) simState.pulseButton = 'A';
      if (action.pressB) simState.pulseButton = 'B';
      if (action.pressX) simState.pulseButton = 'X';
      if (action.pressY) simState.pulseButton = 'Y';
    },
  );

  ipcMain.handle('controller:stopSimulate', () => {
    simState.active = false;
    simState.trigger = null;
    simState.stickX = 0;
    simState.stickY = 0;
    simState.pulseButton = null;
  });

  ipcMain.handle('window:openDashboard', () => {
    openDashboardOnTab();
  });

  ipcMain.handle('app:getInfo', () => ({
    ...updateService.getAppInfo(),
    isElevated: win32Input.isCurrentProcessElevated(),
  }));

  ipcMain.handle('app:relaunchAsAdmin', () => relaunchAppAsAdministrator());

  ipcMain.handle('update:getState', () => updateService.getState());

  ipcMain.handle('update:check', () => updateService.checkForUpdates());

  ipcMain.handle('update:download', () => updateService.downloadUpdate());

  ipcMain.handle('update:cancelDownload', () => updateService.cancelDownload());

  ipcMain.handle('update:install', () =>
    updateService.installDownloadedUpdate(() => {
      isQuitting = true;
      app.quit();
    }),
  );

  ipcMain.handle(
    'app:openProjectLink',
    async (_e, target: 'repo' | 'releases' | 'latest_release') => {
      if (target === 'repo') {
        await shell.openExternal(GITHUB_REPO_URL);
        return;
      }
      if (target === 'latest_release') {
        const latestUrl = updateService.getState().releaseUrl;
        if (latestUrl && latestUrl.startsWith(`${GITHUB_REPO_URL}/`)) {
          await shell.openExternal(latestUrl);
          return;
        }
      }
      await shell.openExternal(GITHUB_RELEASES_URL);
    },
  );

  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (dashboardWindow) {
      dashboardWindow.show();
      dashboardWindow.focus();
    }
  });

  app.whenReady().then(() => {
    configStore = new ConfigStore();
    win32Input = new Win32InputBridge();
    currentUipiStatus = {
      blocked: false,
      selfElevated: win32Input.isCurrentProcessElevated(),
      targetProcessName: null,
    };
    controllerService = new ControllerService();
    gamepadInterceptor = new GamepadInterceptor();
    const electronFetch = (url: string, init?: RequestInit) => net.fetch(url, init);
    driverSetupService = new DriverSetupService({
      appVersion: app.getVersion(),
      tempDir: app.getPath('temp'),
      fetchFn: electronFetch,
      onStateChange: (next) => broadcastDriverSetupState(next),
    });
    updateService = new UpdateService({
      currentVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      tempDir: app.getPath('temp'),
      fetchFn: electronFetch,
      onStateChange: (next) => broadcastUpdateState(next),
    });
    controllerService.setTriggerThreshold(configStore.get().triggerThreshold);
    stateMachine = new ControllerInputStateMachine(configStore.get());

    registerIpcHandlers();

    overlayWindow = createOverlayWindow();
    dashboardWindow = createDashboardWindow();

    tray = new Tray(loadAppIcon(32));
    tray.setToolTip(`LTC 控制器双拼输入法 v${app.getVersion()}`);
    tray.on('double-click', () => {
      openDashboardOnTab();
    });
    rebuildTrayMenu();

    startPollingLoop();

    if (configStore.get().autoCheckUpdates) {
      startupUpdateTimer = setTimeout(() => {
        startupUpdateTimer = null;
        void updateService.checkForUpdates();
      }, 6000);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (startupUpdateTimer) {
      clearTimeout(startupUpdateTimer);
      startupUpdateTimer = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    updateService?.dispose();
    win32Input?.dispose();
    gamepadInterceptor?.dispose();
    controllerService?.dispose();
  });
}
