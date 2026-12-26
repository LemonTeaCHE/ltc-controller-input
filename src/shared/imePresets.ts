import { AppConfig, ImeActionId, KeyStrokeSpec } from './types';

export const IME_ACTION_LABELS: Record<
  ImeActionId,
  { label: string; buttonHint: string; description: string }
> = {
  dpad_up: { label: '十字键 上', buttonHint: '↑', description: '' },
  dpad_down: { label: '十字键 下', buttonHint: '↓', description: '' },
  dpad_left: { label: '十字键 左', buttonHint: '←', description: '' },
  dpad_right: { label: '十字键 右', buttonHint: '→', description: '' },
  commit_space: { label: '上屏', buttonHint: 'X / □', description: '' },
  backspace: { label: '退格 / 撤回', buttonHint: 'B / ○', description: '' },
  enter: { label: '回车', buttonHint: 'Menu', description: '' },
  toggle_cn_en: { label: '中英切换', buttonHint: 'View', description: '' },
};

export const DEFAULT_IME_KEYS: Record<ImeActionId, KeyStrokeSpec> = {
  dpad_up: { key: 'ArrowUp' },
  dpad_down: { key: 'ArrowDown' },
  dpad_left: { key: 'ArrowLeft' },
  dpad_right: { key: 'ArrowRight' },
  commit_space: { key: 'Space' },
  backspace: { key: 'Backspace' },
  enter: { key: 'Enter' },
  toggle_cn_en: { key: 'Shift' },
};

export function resolveImeKeyMap(
  imeKeys?: Partial<Record<ImeActionId, KeyStrokeSpec>>,
): Record<ImeActionId, KeyStrokeSpec> {
  return {
    ...DEFAULT_IME_KEYS,
    ...(imeKeys ?? {}),
  };
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  onboardingCompleted: false,
  schemeId: 'xiaohe',
  customSchemes: [],
  imeKeys: { ...DEFAULT_IME_KEYS },
  activationCombos: [
    {
      buttons: ['LB', 'LT', 'RS'],
      holdMs: 60,
      label: 'LB + LT + RS',
    },
    {
      buttons: ['RB', 'RT', 'LS'],
      holdMs: 60,
      label: 'RB + RT + LS',
    },
  ],
  bindings: {
    toggleSubMode: 'Y',
    toggleCnEn: 'VIEW',
    commitSpace: 'X',
    backspaceOrCancel: 'B',
    enter: 'MENU',
    dpadUp: 'DPAD_UP',
    dpadDown: 'DPAD_DOWN',
    dpadLeft: 'DPAD_LEFT',
    dpadRight: 'DPAD_RIGHT',
  },
  themePreference: 'auto',
  showKeyHints: true,
  enableRumble: true,
  enableLightbar: true,
  stickDeadzone: 0.32,
  triggerThreshold: 0.45,
  followCaret: true,
  interceptionMode: 'auto',
  focusShieldAutoEnter: false,
  autoCheckUpdates: true,
};
