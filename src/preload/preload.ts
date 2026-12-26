import { contextBridge, ipcRenderer } from 'electron';
import {
  AppConfig,
  AppInfo,
  DriverSetupState,
  InterceptionStatus,
  OverlayViewState,
  ShuangpinScheme,
  UpdateState,
} from '../shared/types';

export interface ElectronApi {
  getConfig: () => Promise<AppConfig>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig>;
  resetConfig: () => Promise<AppConfig>;
  importCustomScheme: (
    jsonText: string,
  ) => Promise<{ ok: true; scheme: ShuangpinScheme; config: AppConfig } | { ok: false; error: string }>;
  deleteCustomScheme: (schemeId: string) => Promise<AppConfig>;
  getViewState: () => Promise<OverlayViewState>;
  onViewState: (listener: (state: OverlayViewState) => void) => () => void;
  setInputActive: (active: boolean) => Promise<boolean>;
  getInterceptionStatus: () => Promise<InterceptionStatus>;
  reprobeInterceptionDrivers: () => Promise<InterceptionStatus>;
  getDriverSetupState: () => Promise<DriverSetupState>;
  onDriverSetupState: (listener: (state: DriverSetupState) => void) => () => void;
  installFullInterception: () => Promise<DriverSetupState>;
  uninstallFullInterception: () => Promise<DriverSetupState>;
  refreshControllerTakeover: () => Promise<DriverSetupState>;
  commitFocusShieldText: (text: string) => Promise<void>;
  cancelFocusShield: () => Promise<void>;
  onFocusShieldFocus: (listener: () => void) => () => void;
  getAppInfo: () => Promise<AppInfo>;
  relaunchAsAdmin: () => Promise<{ ok: boolean; alreadyElevated?: boolean; error?: string }>;
  getUpdateState: () => Promise<UpdateState>;
  onUpdateState: (listener: (state: UpdateState) => void) => () => void;
  checkForUpdates: () => Promise<UpdateState>;
  downloadUpdate: () => Promise<UpdateState>;
  cancelUpdateDownload: () => Promise<UpdateState>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  openProjectLink: (target: 'repo' | 'releases' | 'latest_release') => Promise<void>;
  onNavigateTab: (listener: (tab: 'general' | 'keys' | 'appearance' | 'about') => void) => () => void;
  testRumble: (intensity: 'tick' | 'confirm' | 'toggle') => Promise<void>;
  simulateControllerAction: (action: {
    kind?: 'xbox' | 'dualsense' | 'dualshock4';
    trigger?: 'LB' | 'LT' | 'RB' | 'RT' | null;
    stickX?: number;
    stickY?: number;
    pressA?: boolean;
    pressB?: boolean;
    pressX?: boolean;
    pressY?: boolean;
  }) => Promise<void>;
  stopSimulation: () => Promise<void>;
  openDashboard: () => Promise<void>;
  quitApp: () => Promise<void>;
}

const api: ElectronApi = {
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch) => ipcRenderer.invoke('config:update', patch),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  importCustomScheme: (jsonText) => ipcRenderer.invoke('scheme:import', jsonText),
  deleteCustomScheme: (schemeId) => ipcRenderer.invoke('scheme:delete', schemeId),
  getViewState: () => ipcRenderer.invoke('state:get'),
  onViewState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: OverlayViewState) => {
      listener(state);
    };
    ipcRenderer.on('state:update', handler);
    return () => ipcRenderer.removeListener('state:update', handler);
  },
  setInputActive: (active) => ipcRenderer.invoke('input:setActive', active),
  getInterceptionStatus: () => ipcRenderer.invoke('interception:getStatus'),
  reprobeInterceptionDrivers: () => ipcRenderer.invoke('interception:reprobe'),
  getDriverSetupState: () => ipcRenderer.invoke('interception:getSetupState'),
  onDriverSetupState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: DriverSetupState) => {
      listener(state);
    };
    ipcRenderer.on('interception:setupState', handler);
    return () => ipcRenderer.removeListener('interception:setupState', handler);
  },
  installFullInterception: () => ipcRenderer.invoke('interception:install'),
  uninstallFullInterception: () => ipcRenderer.invoke('interception:uninstall'),
  refreshControllerTakeover: () => ipcRenderer.invoke('interception:refreshDevices'),
  commitFocusShieldText: (text) => ipcRenderer.invoke('focusShield:commit', text),
  cancelFocusShield: () => ipcRenderer.invoke('focusShield:cancel'),
  onFocusShieldFocus: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('focus-shield:focus', handler);
    return () => ipcRenderer.removeListener('focus-shield:focus', handler);
  },
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  relaunchAsAdmin: () => ipcRenderer.invoke('app:relaunchAsAdmin'),
  getUpdateState: () => ipcRenderer.invoke('update:getState'),
  onUpdateState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: UpdateState) => {
      listener(state);
    };
    ipcRenderer.on('update:state', handler);
    return () => ipcRenderer.removeListener('update:state', handler);
  },
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  cancelUpdateDownload: () => ipcRenderer.invoke('update:cancelDownload'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openProjectLink: (target) => ipcRenderer.invoke('app:openProjectLink', target),
  onNavigateTab: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      tab: 'general' | 'keys' | 'appearance' | 'about',
    ) => {
      listener(tab);
    };
    ipcRenderer.on('dashboard:navigate', handler);
    return () => ipcRenderer.removeListener('dashboard:navigate', handler);
  },
  testRumble: (intensity) => ipcRenderer.invoke('controller:testRumble', intensity),
  simulateControllerAction: (action) => ipcRenderer.invoke('controller:simulate', action),
  stopSimulation: () => ipcRenderer.invoke('controller:stopSimulate'),
  openDashboard: () => ipcRenderer.invoke('window:openDashboard'),
  quitApp: () => ipcRenderer.invoke('app:quit'),
};

contextBridge.exposeInMainWorld('ltcApi', api);
