export type ControllerKind = 'xbox' | 'dualsense' | 'dualshock4' | 'unknown';

export type ThemePreference = 'auto' | 'xbox' | 'playstation';

export type ActiveTheme = 'xbox' | 'playstation';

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
  followCaret: boolean;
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
}

export interface CaretAnchor {
  x: number;
  y: number;
  source: 'caret' | 'fallback';
}
