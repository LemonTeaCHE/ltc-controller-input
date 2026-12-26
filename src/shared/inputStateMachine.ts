import {
  FINAL_GROUPS,
  FINAL_WHEEL_META,
  getInitialLabel,
  INITIAL_GROUPS,
  INITIAL_WHEEL_META,
  isValidSyllable,
  SYMBOL_GROUPS,
  SYMBOL_WHEEL_META,
} from './pinyinData';
import { resolveImeKeyMap } from './imePresets';
import {
  findSchemeById,
  getFinalHint,
  getInitialHint,
  resolveFinalKeys,
  resolveInitialKeys,
} from './shuangpinSchemes';
import {
  ActiveTheme,
  AppConfig,
  ControllerButtonName,
  ControllerSnapshot,
  KeyStrokeSpec,
  OverlayViewState,
  PinyinStep,
  SubMode,
  WheelSectorItem,
  WheelTrigger,
} from './types';

export type MachineEffect =
  | { type: 'emit_ascii'; text: string }
  | { type: 'emit_unicode'; text: string }
  | { type: 'emit_key'; spec: KeyStrokeSpec; repeatCount?: number }
  | { type: 'rumble'; intensity: 'tick' | 'confirm' | 'toggle' }
  | { type: 'lightbar'; state: 'inactive' | 'pinyin_initial' | 'pinyin_final' | 'symbol' }
  | { type: 'mode_toggled'; active: boolean };

const TRIGGERS: WheelTrigger[] = ['LB', 'LT', 'RB', 'RT'];

export function computeActiveTheme(config: AppConfig, snapshot: ControllerSnapshot): ActiveTheme {
  if (config.themePreference === 'xbox') return 'xbox';
  if (config.themePreference === 'playstation') return 'playstation';
  if (snapshot.kind === 'dualsense' || snapshot.kind === 'dualshock4') {
    return 'playstation';
  }
  return 'xbox';
}

export function pickSectorSlot(
  x: number,
  y: number,
  deadzone: number,
  sectors: WheelSectorItem[],
): number | null {
  const mag = Math.hypot(x, y);
  if (mag < deadzone || sectors.length === 0) {
    return null;
  }
  const total = sectors.length;
  let angle = Math.atan2(y, x) + Math.PI / 2;
  if (angle < 0) angle += Math.PI * 2;
  const sectorArc = (Math.PI * 2) / total;
  const rawIdx = Math.floor(((angle + sectorArc / 2) % (Math.PI * 2)) / sectorArc);
  const clampedIdx = ((rawIdx % total) + total) % total;
  const target = sectors[clampedIdx];
  if (!target || !target.visible) {
    return null;
  }
  return clampedIdx;
}

export class ControllerInputStateMachine {
  private config: AppConfig;
  private active = false;
  private subMode: SubMode = 'pinyin';
  private step: PinyinStep = 'initial';
  private pendingInitial: string | null = null;
  private pendingInitialEmittedCount = 0;

  private activeTrigger: WheelTrigger | null = null;
  private selectedSlotIndex: number | null = null;
  private lastEmitted = '';

  private prevButtons: Record<ControllerButtonName, boolean>;
  private comboHoldStart: number[] = [];
  private comboTriggered: boolean[] = [];
  private comboCooldownUntil = 0;

  private lastSnapshot: ControllerSnapshot;

  constructor(config: AppConfig) {
    this.config = config;
    this.prevButtons = this.emptyButtons();
    this.comboHoldStart = config.activationCombos.map(() => 0);
    this.comboTriggered = config.activationCombos.map(() => false);
    this.lastSnapshot = {
      connected: false,
      kind: 'unknown',
      name: '未检测到手柄',
      leftStickX: 0,
      leftStickY: 0,
      rightStickX: 0,
      rightStickY: 0,
      leftTrigger: 0,
      rightTrigger: 0,
      buttons: this.emptyButtons(),
      timestamp: 0,
    };
  }

  private emptyButtons(): Record<ControllerButtonName, boolean> {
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

  public updateConfig(nextConfig: AppConfig): void {
    this.config = nextConfig;
    this.comboHoldStart = nextConfig.activationCombos.map(() => 0);
    this.comboTriggered = nextConfig.activationCombos.map(() => false);
  }

  public setActive(nextActive: boolean): MachineEffect[] {
    if (this.active === nextActive) return [];
    this.active = nextActive;
    this.activeTrigger = null;
    this.selectedSlotIndex = null;
    if (!nextActive) {
      this.step = 'initial';
      this.pendingInitial = null;
      this.pendingInitialEmittedCount = 0;
    }
    const effects: MachineEffect[] = [
      { type: 'mode_toggled', active: nextActive },
      { type: 'rumble', intensity: 'toggle' },
      { type: 'lightbar', state: this.computeLightbarState() },
    ];
    return effects;
  }

  public isActive(): boolean {
    return this.active;
  }

  private computeLightbarState(): 'inactive' | 'pinyin_initial' | 'pinyin_final' | 'symbol' {
    if (!this.active) return 'inactive';
    if (this.subMode === 'symbol') return 'symbol';
    return this.step === 'final' ? 'pinyin_final' : 'pinyin_initial';
  }

  public getSectorsForTrigger(trigger: WheelTrigger): {
    title: string;
    sectors: WheelSectorItem[];
  } {
    const scheme = findSchemeById(this.config.schemeId, this.config.customSchemes);

    if (this.subMode === 'symbol') {
      const items = SYMBOL_GROUPS[trigger];
      return {
        title: SYMBOL_WHEEL_META[trigger].title,
        sectors: items.map((item, idx) => ({
          id: item.id,
          label: item.label,
          hint: item.hint,
          slotIndex: idx,
          visible: true,
          emitText: item.emitText,
        })),
      };
    }

    if (this.step === 'initial') {
      const items = INITIAL_GROUPS[trigger];
      return {
        title: INITIAL_WHEEL_META[trigger].title,
        sectors: items.map((item, idx) => ({
          id: item.id,
          label: item.label,
          hint: this.config.showKeyHints ? getInitialHint(scheme, item.id) : undefined,
          slotIndex: idx,
          visible: true,
        })),
      };
    }

    const items = FINAL_GROUPS[trigger];
    const initialId = this.pendingInitial ?? 'zero';
    return {
      title: FINAL_WHEEL_META[trigger].title,
      sectors: items.map((item, idx) => ({
        id: item.id,
        label: item.label,
        hint: this.config.showKeyHints ? getFinalHint(scheme, initialId, item.id) : undefined,
        slotIndex: idx,
        visible: isValidSyllable(initialId, item.id),
      })),
    };
  }

  public processSnapshot(snapshot: ControllerSnapshot): MachineEffect[] {
    this.lastSnapshot = snapshot;
    const effects: MachineEffect[] = [];

    const toggledByCombo = this.checkActivationCombos(snapshot);
    if (toggledByCombo !== null) {
      effects.push(...this.setActive(toggledByCombo));
      this.prevButtons = { ...snapshot.buttons };
      return effects;
    }

    if (!this.active) {
      this.prevButtons = { ...snapshot.buttons };
      return effects;
    }

    const justPressed = (btn: ControllerButtonName): boolean =>
      snapshot.buttons[btn] && !this.prevButtons[btn];

    const heldTriggers = TRIGGERS.filter((t) => snapshot.buttons[t]);
    if (heldTriggers.length === 0) {
      this.activeTrigger = null;
      this.selectedSlotIndex = null;
    } else if (!this.activeTrigger || !snapshot.buttons[this.activeTrigger]) {
      const newlyPressed = heldTriggers.find((t) => !this.prevButtons[t]);
      this.activeTrigger = newlyPressed ?? heldTriggers[0];
      this.selectedSlotIndex = null;
    }

    if (this.activeTrigger) {
      const { sectors } = this.getSectorsForTrigger(this.activeTrigger);
      const nextSlot = pickSectorSlot(
        snapshot.leftStickX,
        snapshot.leftStickY,
        this.config.stickDeadzone,
        sectors,
      );
      if (nextSlot !== this.selectedSlotIndex) {
        this.selectedSlotIndex = nextSlot;
        if (nextSlot !== null) {
          effects.push({ type: 'rumble', intensity: 'tick' });
        }
      }

      if (justPressed('A') && this.selectedSlotIndex !== null) {
        const chosen = sectors[this.selectedSlotIndex];
        if (chosen && chosen.visible) {
          effects.push(...this.confirmSector(chosen));
        }
      }
    }

    const bindings = this.config.bindings;
    if (justPressed(bindings.toggleSubMode)) {
      this.subMode = this.subMode === 'pinyin' ? 'symbol' : 'pinyin';
      this.step = 'initial';
      this.pendingInitial = null;
      this.pendingInitialEmittedCount = 0;
      this.selectedSlotIndex = null;
      effects.push({ type: 'rumble', intensity: 'confirm' });
      effects.push({ type: 'lightbar', state: this.computeLightbarState() });
    }

    const imeKeys = resolveImeKeyMap(this.config.imeKeys);

    if (justPressed(bindings.backspaceOrCancel)) {
      if (this.subMode === 'pinyin' && this.step === 'final') {
        const count = this.pendingInitialEmittedCount;
        this.step = 'initial';
        this.pendingInitial = null;
        this.pendingInitialEmittedCount = 0;
        this.selectedSlotIndex = null;
        if (count > 0) {
          effects.push({ type: 'emit_key', spec: imeKeys.backspace, repeatCount: count });
        }
        effects.push({ type: 'rumble', intensity: 'tick' });
        effects.push({ type: 'lightbar', state: this.computeLightbarState() });
      } else {
        effects.push({ type: 'emit_key', spec: imeKeys.backspace });
        effects.push({ type: 'rumble', intensity: 'tick' });
      }
    }

    if (justPressed(bindings.commitSpace)) {
      this.resetPendingStep();
      effects.push({ type: 'emit_key', spec: imeKeys.commit_space });
      effects.push({ type: 'rumble', intensity: 'confirm' });
      effects.push({ type: 'lightbar', state: this.computeLightbarState() });
    }

    if (justPressed(bindings.enter)) {
      this.resetPendingStep();
      effects.push({ type: 'emit_key', spec: imeKeys.enter });
      effects.push({ type: 'rumble', intensity: 'confirm' });
      effects.push({ type: 'lightbar', state: this.computeLightbarState() });
    }

    if (justPressed(bindings.toggleCnEn)) {
      this.resetPendingStep();
      effects.push({ type: 'emit_key', spec: imeKeys.toggle_cn_en });
      effects.push({ type: 'rumble', intensity: 'tick' });
    }

    if (justPressed(bindings.dpadUp)) {
      effects.push({ type: 'emit_key', spec: imeKeys.dpad_up });
    }
    if (justPressed(bindings.dpadDown)) {
      effects.push({ type: 'emit_key', spec: imeKeys.dpad_down });
    }
    if (justPressed(bindings.dpadLeft)) {
      effects.push({ type: 'emit_key', spec: imeKeys.dpad_left });
    }
    if (justPressed(bindings.dpadRight)) {
      effects.push({ type: 'emit_key', spec: imeKeys.dpad_right });
    }

    this.prevButtons = { ...snapshot.buttons };
    return effects;
  }

  private resetPendingStep(): void {
    this.step = 'initial';
    this.pendingInitial = null;
    this.pendingInitialEmittedCount = 0;
  }

  private confirmSector(sector: WheelSectorItem): MachineEffect[] {
    const effects: MachineEffect[] = [];
    const scheme = findSchemeById(this.config.schemeId, this.config.customSchemes);

    if (this.subMode === 'symbol') {
      const text = sector.emitText ?? sector.label;
      this.lastEmitted = text;
      effects.push({ type: 'emit_unicode', text });
      effects.push({ type: 'rumble', intensity: 'confirm' });
      return effects;
    }

    if (this.step === 'initial') {
      const initialId = sector.id;
      const immediateKeys = resolveInitialKeys(scheme, initialId);
      this.pendingInitial = initialId;
      this.step = 'final';
      this.selectedSlotIndex = null;

      if (immediateKeys) {
        this.pendingInitialEmittedCount = immediateKeys.length;
        this.lastEmitted = immediateKeys;
        effects.push({ type: 'emit_ascii', text: immediateKeys });
      } else {
        this.pendingInitialEmittedCount = 0;
      }

      effects.push({ type: 'rumble', intensity: 'confirm' });
      effects.push({ type: 'lightbar', state: this.computeLightbarState() });
      return effects;
    }

    const initialId = this.pendingInitial ?? 'zero';
    const finalKeys = resolveFinalKeys(scheme, initialId, sector.id);
    this.lastEmitted = finalKeys;
    this.step = 'initial';
    this.pendingInitial = null;
    this.pendingInitialEmittedCount = 0;
    this.selectedSlotIndex = null;

    effects.push({ type: 'emit_ascii', text: finalKeys });
    effects.push({ type: 'rumble', intensity: 'confirm' });
    effects.push({ type: 'lightbar', state: this.computeLightbarState() });
    return effects;
  }

  private checkActivationCombos(snapshot: ControllerSnapshot): boolean | null {
    const now = snapshot.timestamp || Date.now();
    for (let i = 0; i < this.config.activationCombos.length; i++) {
      const combo = this.config.activationCombos[i];
      if (!combo.buttons || combo.buttons.length === 0) continue;
      const allDown = combo.buttons.every((b) => snapshot.buttons[b]);
      if (allDown) {
        if (now < this.comboCooldownUntil) {
          continue;
        }
        if (this.comboHoldStart[i] === 0) {
          this.comboHoldStart[i] = now;
        }
        const requiredHold = Math.max(0, combo.holdMs ?? 60);
        if (!this.comboTriggered[i] && now - this.comboHoldStart[i] >= requiredHold) {
          this.comboTriggered[i] = true;
          this.comboCooldownUntil = now + 450;
          return !this.active;
        }
      } else {
        this.comboHoldStart[i] = 0;
        this.comboTriggered[i] = false;
      }
    }
    return null;
  }

  public getViewState(): OverlayViewState {
    const scheme = findSchemeById(this.config.schemeId, this.config.customSchemes);
    const activeTrigger = this.activeTrigger;
    let wheelTitle = '';
    let sectors: WheelSectorItem[] = [];

    if (activeTrigger) {
      const data = this.getSectorsForTrigger(activeTrigger);
      wheelTitle = data.title;
      sectors = data.sectors;
    }

    const triggerHints = TRIGGERS.map((trigger) => {
      const data = this.getSectorsForTrigger(trigger);
      const availableCount = data.sectors.filter((s) => s.visible).length;
      const meta =
        this.subMode === 'symbol'
          ? SYMBOL_WHEEL_META[trigger]
          : this.step === 'initial'
            ? INITIAL_WHEEL_META[trigger]
            : FINAL_WHEEL_META[trigger];
      return {
        trigger,
        title: meta.title,
        availableCount,
      };
    });

    return {
      active: this.active,
      subMode: this.subMode,
      step: this.step,
      pendingInitial: this.pendingInitial,
      pendingInitialLabel: this.pendingInitial ? getInitialLabel(this.pendingInitial) : null,
      activeTrigger,
      selectedSlotIndex: this.selectedSlotIndex,
      stickX: this.lastSnapshot.leftStickX,
      stickY: this.lastSnapshot.leftStickY,
      stickMagnitude: Math.min(1, Math.hypot(this.lastSnapshot.leftStickX, this.lastSnapshot.leftStickY)),
      wheelTitle,
      sectors,
      triggerHints,
      lastEmitted: this.lastEmitted,
      controllerKind: this.lastSnapshot.kind,
      controllerConnected: this.lastSnapshot.connected,
      controllerName: this.lastSnapshot.name,
      pressedButtons: (Object.keys(this.lastSnapshot.buttons) as ControllerButtonName[]).filter(
        (btn) => this.lastSnapshot.buttons[btn],
      ),
      leftTrigger: this.lastSnapshot.leftTrigger,
      rightTrigger: this.lastSnapshot.rightTrigger,
      activeTheme: computeActiveTheme(this.config, this.lastSnapshot),
      schemeName: scheme.name,
      showKeyHints: this.config.showKeyHints,
    };
  }
}
