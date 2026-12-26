export type ControllerKind = 'xbox' | 'dualsense' | 'dualshock4' | 'unknown';

export type ThemePreference = 'auto' | 'xbox' | 'playstation';

export type ActiveTheme = 'xbox' | 'playstation';

export type InterceptionMode = 'auto' | 'driver' | 'focus_shield' | 'direct_only';

export type ActiveInterceptionLayer =
  | 'none'
  | 'driver_passthrough'
  | 'focus_shield'
  | 'vk_hook_only';

export interface DriverCapabilities {
  hidHideInstalled: boolean;
  vigemInstalled: boolean;
  hidHideAccessible: boolean;
  vigemConnected: boolean;
  selfWhitelisted: boolean;
  physicalCloaked: boolean;
  physicalStackAttached: boolean;
  virtualPluggedIn: boolean;
  virtualXInputSlot: number | null;
  lastError: string | null;
}

export interface InterceptionStatus {
  configuredMode: InterceptionMode;
  effectiveLayer: ActiveInterceptionLayer;
  vkHookActive: boolean;
  focusShieldActive: boolean;
  passthroughMuted: boolean;
  drivers: DriverCapabilities;
}

export type DriverSetupPhase =
  | 'idle'
  | 'fetching'
  | 'downloading'
  | 'installing'
  | 'activating'
  | 'uninstalling'
  | 'completed'
  | 'replug_required'
  | 'uninstalled'
  | 'reboot_required'
  | 'error';

export interface DriverSetupState {
  phase: DriverSetupPhase;
  progress: number;
  message: string;
  error: string | null;
}

export type AppDistributionKind = 'portable' | 'installed' | 'development';

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  size: number;
}

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  latestVersion: string | null;
  releaseName: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  asset: ReleaseAssetInfo | null;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadedFilePath: string | null;
  lastCheckedAt: number | null;
  error: string | null;
}

export interface AppInfo {
  name: string;
  version: string;
  distribution: AppDistributionKind;
  isElevated?: boolean;
  platform: string;
  arch: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
  repoUrl: string;
  releasesUrl: string;
  license: string;
}

export interface UipiBlockStatus {
  blocked: boolean;
  selfElevated: boolean;
  targetProcessName: string | null;
}

export type WheelTrigger = 'LB' | 'LT' | 'RB' | 'RT';

export type SubMode = 'pinyin' | 'symbol';

export type PinyinStep = 'initial' | 'final';

export type BuiltinSchemeId =
  | 'quanpin'
  | 'xiaohe'
  | 'microsoft'
  | 'ziranma'
  | 'sogou'
  | 'smartabc'
  | 'ziguang'
  | 'pinyinpp';

export type SchemeId = BuiltinSchemeId | string;

export type ControllerButtonName =
  | 'A'
  | 'B'
  | 'X'
  | 'Y'
  | 'LB'
  | 'RB'
  | 'LT'
  | 'RT'
  | 'LS'
  | 'RS'
  | 'DPAD_UP'
  | 'DPAD_DOWN'
  | 'DPAD_LEFT'
  | 'DPAD_RIGHT'
  | 'VIEW'
  | 'MENU'
  | 'TOUCHPAD';

export type ImeActionId =
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right'
  | 'commit_space'
  | 'backspace'
  | 'enter'
  | 'toggle_cn_en';

export interface KeyStrokeSpec {
  key: string;
  modifiers?: Array<'Ctrl' | 'Alt' | 'Shift'>;
}

export interface ShuangpinScheme {
  id: string;
  name: string;
  description: string;
  isQuanpin?: boolean;
  initials: Record<string, string>;
  finals: Record<string, string>;
  zeroInitial: Record<string, string>;
  pairFinalOverrides?: Record<string, string>;
}

export interface WheelSectorItem {
  id: string;
  label: string;
  hint?: string;
  slotIndex: number;
  visible: boolean;
  emitText?: string;
}

export interface WheelGroupMeta {
  trigger: WheelTrigger;
  title: string;
  shortLabel: string;
}

export interface ActivationComboConfig {
  buttons: ControllerButtonName[];
  holdMs: number;
  label?: string;
}

export interface ControllerBindings {
  toggleSubMode: ControllerButtonName;
  toggleCnEn: ControllerButtonName;
  commitSpace: ControllerButtonName;
  backspaceOrCancel: ControllerButtonName;
  enter: ControllerButtonName;
  dpadUp: ControllerButtonName;
  dpadDown: ControllerButtonName;
  dpadLeft: ControllerButtonName;
  dpadRight: ControllerButtonName;
}

export interface AppConfig {
  onboardingCompleted: boolean;
  schemeId: SchemeId;
  customSchemes: ShuangpinScheme[];
  imeKeys: Record<ImeActionId, KeyStrokeSpec>;
  activationCombos: ActivationComboConfig[];
  bindings: ControllerBindings;
  themePreference: ThemePreference;
  showKeyHints: boolean;
  enableRumble: boolean;
  enableLightbar: boolean;
  stickDeadzone: number;
  triggerThreshold: number;
  interceptionMode: InterceptionMode;
  focusShieldAutoEnter: boolean;
  autoCheckUpdates: boolean;
}

export interface ControllerSnapshot {
  connected: boolean;
  kind: ControllerKind;
  name: string;
  leftStickX: number;
  leftStickY: number;
  rightStickX: number;
  rightStickY: number;
  leftTrigger: number;
  rightTrigger: number;
  buttons: Record<ControllerButtonName, boolean>;
  timestamp: number;
}

export interface OverlayViewState {
  active: boolean;
  subMode: SubMode;
  step: PinyinStep;
  pendingInitial: string | null;
  pendingInitialLabel: string | null;
  activeTrigger: WheelTrigger | null;
  selectedSlotIndex: number | null;
  stickX: number;
  stickY: number;
  stickMagnitude: number;
  wheelTitle: string;
  sectors: WheelSectorItem[];
  triggerHints: Array<{
    trigger: WheelTrigger;
    title: string;
    availableCount: number;
  }>;
  lastEmitted: string;
  controllerKind: ControllerKind;
  controllerConnected: boolean;
  controllerName: string;
  pressedButtons: ControllerButtonName[];
  leftTrigger: number;
  rightTrigger: number;
  activeTheme: ActiveTheme;
  schemeName: string;
  showKeyHints: boolean;
  focusShieldActive?: boolean;
  effectiveInterceptionLayer?: ActiveInterceptionLayer;
  interceptionStatus?: InterceptionStatus;
  uipiStatus?: UipiBlockStatus;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
