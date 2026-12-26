import path from 'path';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from 'electron';
import { ConfigStore } from './configStore';
import { ControllerService } from './controllerService';
import { buildFallbackAnchor, Win32InputBridge } from './win32Input';
import { ControllerInputStateMachine, MachineEffect } from '../shared/inputStateMachine';
import { validateCustomSchemeJson } from '../shared/shuangpinSchemes';
import {
  AppConfig,
  ControllerButtonName,
  ControllerKind,
  ControllerSnapshot,
  OverlayViewState,
  WheelTrigger,
} from '../shared/types';

const OVERLAY_WIDTH = 412;
const OVERLAY_HEIGHT = 356;

let overlayWindow: BrowserWindow | null = null;
let dashboardWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

let configStore: ConfigStore;
let win32Input: Win32InputBridge;
let controllerService: ControllerService;
let stateMachine: ControllerInputStateMachine;
let pollTimer: NodeJS.Timeout | null = null;
let lastBroadcastHash = '';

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

function createTrayIcon(): Electron.NativeImage {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#0d1322"/>
    <circle cx="16" cy="16" r="10.5" fill="none" stroke="#38bdf8" stroke-width="3"/>
    <circle cx="16" cy="16" r="4" fill="#10b981"/>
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

function positionOverlayNearCaretOrFallback(): void {
  if (!overlayWindow) return;
  const config = configStore.get();
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const workArea = display.workArea;

  let targetX: number;
  let targetY: number;

  const caretPhysical = config.followCaret ? win32Input.getForegroundCaretScreenPos() : null;
  if (caretPhysical) {
    const caretDip = screen.screenToDipPoint(caretPhysical);
    const targetDisplay = screen.getDisplayNearestPoint(caretDip);
    const wa = targetDisplay.workArea;
    targetX = Math.round(caretDip.x - OVERLAY_WIDTH / 2);
    targetY = Math.round(caretDip.y + 18);
    if (targetY + OVERLAY_HEIGHT > wa.y + wa.height - 8) {
      targetY = Math.round(caretDip.y - OVERLAY_HEIGHT - 28);
    }
    targetX = Math.max(wa.x + 8, Math.min(wa.x + wa.width - OVERLAY_WIDTH - 8, targetX));
    targetY = Math.max(wa.y + 8, Math.min(wa.y + wa.height - OVERLAY_HEIGHT - 8, targetY));
  } else {
    const fallback = buildFallbackAnchor(workArea, OVERLAY_WIDTH, OVERLAY_HEIGHT);
    targetX = fallback.x;
    targetY = fallback.y;
  }

  overlayWindow.setBounds(
    {
      x: targetX,
      y: targetY,
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT,
    },
    false,
  );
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
          positionOverlayNearCaretOrFallback();
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            win32Input.makeWindowNonActivating(overlayWindow.getNativeWindowHandle());
            overlayWindow.showInactive();
            overlayWindow.setAlwaysOnTop(true, 'screen-saver');
            overlayWindow.moveTop();
          }
        } else {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.hide();
          }
        }
        rebuildTrayMenu();
        broadcastState(true);
        break;
    }
  }
}

function broadcastState(force = false): void {
  const state: OverlayViewState = stateMachine.getViewState();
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
    broadcastState(false);
  }, 10);
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const active = stateMachine.isActive();
  const config = configStore.get();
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
      click: () => {
        if (dashboardWindow) {
          dashboardWindow.show();
          dashboardWindow.focus();
          broadcastState(true);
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

  ipcMain.handle('state:get', () => stateMachine.getViewState());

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
    if (dashboardWindow) {
      dashboardWindow.show();
      dashboardWindow.focus();
    }
  });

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
    controllerService = new ControllerService();
    controllerService.setTriggerThreshold(configStore.get().triggerThreshold);
    stateMachine = new ControllerInputStateMachine(configStore.get());

    registerIpcHandlers();

    overlayWindow = createOverlayWindow();
    dashboardWindow = createDashboardWindow();

    tray = new Tray(createTrayIcon());
    tray.setToolTip('LTC 控制器双拼输入法');
    tray.on('double-click', () => {
      dashboardWindow?.show();
      dashboardWindow?.focus();
    });
    rebuildTrayMenu();

    startPollingLoop();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    controllerService?.dispose();
  });
}
