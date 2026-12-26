import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_IME_KEYS,
  IME_ACTION_LABELS,
} from '@shared/imePresets';
import {
  findSchemeById,
  getAllSchemes,
  resolveFullSyllableKeys,
} from '@shared/shuangpinSchemes';
import {
  AppConfig,
  ControllerButtonName,
  ImeActionId,
  InterceptionMode,
  OverlayViewState,
  ThemePreference,
  WheelTrigger,
} from '@shared/types';
import {
  ExternalLink,
  Gamepad2,
  Keyboard,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { RadialWheel } from './RadialWheel';

interface DashboardViewProps {
  config: AppConfig;
  viewState: OverlayViewState | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  onResetConfig: () => Promise<void>;
  onImportScheme: (jsonText: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteScheme: (schemeId: string) => Promise<void>;
}

type TabId = 'general' | 'keys' | 'appearance';

const ALL_BUTTONS: ControllerButtonName[] = [
  'A', 'B', 'X', 'Y', 'LB', 'LT', 'RB', 'RT', 'LS', 'RS',
  'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'VIEW', 'MENU', 'TOUCHPAD',
];

const KEY_CHOICES = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Backspace', 'Enter', 'Shift', 'Escape', 'Tab',
  '-', '=', '[', ']', ',', '.', 'PageUp', 'PageDown',
];

const Win11Toggle: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <label className="w11-switch">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span className="w11-switch-track" />
  </label>
);

export const DashboardView: React.FC<DashboardViewProps> = ({
  config,
  viewState,
  onUpdateConfig,
  onResetConfig,
  onImportScheme,
  onDeleteScheme,
}) => {
  const [tab, setTab] = useState<TabId>('general');
  const [testText, setTestText] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [importErr, setImportErr] = useState<string | null>(null);

  const [comboBtn1, setComboBtn1] = useState<ControllerButtonName>(
    config.activationCombos[0]?.buttons[0] ?? 'LB',
  );
  const [comboBtn2, setComboBtn2] = useState<ControllerButtonName>(
    config.activationCombos[0]?.buttons[1] ?? 'LT',
  );
  const [comboBtn3, setComboBtn3] = useState<ControllerButtonName | 'NONE'>(
    config.activationCombos[0]?.buttons[2] ?? 'RS',
  );
  const [comboHoldMs, setComboHoldMs] = useState<number>(
    config.activationCombos[0]?.holdMs ?? 60,
  );
  const [recordingCombo, setRecordingCombo] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [previewTheme, setPreviewTheme] = useState<'playstation' | 'xbox'>('playstation');
  const [previewTrigger, setPreviewTrigger] = useState<WheelTrigger | null>('LB');
  const [reprobingDrivers, setReprobingDrivers] = useState(false);

  const handleReprobeDrivers = async () => {
    setReprobingDrivers(true);
    try {
      await window.ltcApi.reprobeInterceptionDrivers();
    } finally {
      setReprobingDrivers(false);
    }
  };

  const interception = viewState?.interceptionStatus;
  const effectiveLayerLabel =
    interception?.effectiveLayer === 'driver_passthrough'
      ? '驱动级完全拦截（HidHide + ViGEmBus 虚拟手柄转发）'
      : interception?.effectiveLayer === 'focus_shield'
        ? '焦点拦截暂存 + 键码过滤（零驱动，适配终端与前台游戏）'
        : '仅轻量键码拦截（不抢焦点）';

  useEffect(() => {
    const primary = config.activationCombos[0];
    if (primary) {
      setComboBtn1(primary.buttons[0] ?? 'LB');
      setComboBtn2(primary.buttons[1] ?? 'LT');
      setComboBtn3(primary.buttons[2] ?? 'NONE');
      setComboHoldMs(primary.holdMs ?? 60);
    }
  }, [config.activationCombos]);

  useEffect(() => {
    if (!recordingCombo || !viewState) return;
    const pressed = viewState.pressedButtons;
    if (pressed.length >= 2) {
      const captured = pressed.slice(0, 3);
      setComboBtn1(captured[0]);
      setComboBtn2(captured[1]);
      setComboBtn3(captured[2] ?? 'NONE');
      if (captured.length >= 3) {
        setRecordingCombo(false);
      }
    }
  }, [recordingCombo, viewState]);

  const schemes = useMemo(() => getAllSchemes(config.customSchemes), [config.customSchemes]);
  const currentScheme = findSchemeById(config.schemeId, config.customSchemes);

  const handleImportJson = async () => {
    setImportErr(null);
    const res = await onImportScheme(jsonInput);
    if (res.ok) {
      setJsonInput('');
      setShowJson(false);
    } else {
      setImportErr(res.error ?? '导入失败');
    }
  };

  const handleSavePrimaryCombo = async (
    customBtns?: ControllerButtonName[],
    customHold?: number,
  ) => {
    const rawList = customBtns ?? [
      comboBtn1,
      comboBtn2,
      ...(comboBtn3 === 'NONE' ? [] : [comboBtn3]),
    ];
    const uniqueBtns = Array.from(new Set(rawList));
    const holdMs = customHold ?? comboHoldMs;
    const nextCombos = [
      { buttons: uniqueBtns, holdMs, label: uniqueBtns.join(' + ') },
      ...config.activationCombos.slice(1).map((c) => ({ ...c, holdMs })),
    ];
    await onUpdateConfig({ activationCombos: nextCombos });
    setRecordingCombo(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const previewOverlayState: OverlayViewState | null = viewState
    ? {
        ...viewState,
        active: true,
        activeTheme: previewTheme,
        activeTrigger: previewTrigger,
        wheelTitle: previewTrigger === 'LB' ? '唇音舌尖' : '',
        sectors:
          previewTrigger === 'LB'
            ? ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l'].map((id, i) => ({
                id,
                label: id,
                hint: config.showKeyHints ? id.toUpperCase() : undefined,
                slotIndex: i,
                visible: true,
              }))
            : [],
        selectedSlotIndex: previewTrigger ? 6 : null,
        stickX: previewTrigger ? -0.9 : 0,
        stickY: 0,
        stickMagnitude: previewTrigger ? 0.9 : 0,
      }
    : null;

  return (
    <div className="win11-shell">
      <aside className="win11-nav">
        <div className="win11-brand">LTC 控制器输入法</div>

        <button
          type="button"
          className={`win11-nav-item ${tab === 'general' ? 'active' : ''}`}
          onClick={() => setTab('general')}
        >
          <Gamepad2 size={16} /> 常规
        </button>
        <button
          type="button"
          className={`win11-nav-item ${tab === 'keys' ? 'active' : ''}`}
          onClick={() => setTab('keys')}
        >
          <Keyboard size={16} /> 按键
        </button>
        <button
          type="button"
          className={`win11-nav-item ${tab === 'appearance' ? 'active' : ''}`}
          onClick={() => setTab('appearance')}
        >
          <Palette size={16} /> 外观
        </button>

        <div className="win11-nav-footer">
          <div className="win11-status-line">
            <span className={`win11-dot ${viewState?.controllerConnected ? 'on' : ''}`} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {viewState?.controllerConnected ? viewState.controllerName : '未连接手柄'}
            </span>
          </div>
          <button
            type="button"
            className={`w11-btn ${viewState?.active ? 'w11-btn-danger' : 'w11-btn-accent'}`}
            onClick={() => window.ltcApi.setInputActive(!viewState?.active)}
          >
            <Power size={14} />
            {viewState?.active ? '关闭悬浮窗' : '打开悬浮窗'}
          </button>
        </div>
      </aside>

      <main className="win11-content">
        <div className="win11-inner">
          {tab === 'general' && (
            <div>
              <h1 className="win11-page-title">常规</h1>

              <div className="win11-section-head first">
                <span className="win11-section-label">双拼 / 全拼方案</span>
              </div>
              <div className="win11-card win11-card-pad">
                <div className="scheme-grid">
                  {schemes.map((s) => {
                    const isCustom = config.customSchemes.some((cs) => cs.id === s.id);
                    return (
                      <div
                        key={s.id}
                        className={`scheme-tile ${config.schemeId === s.id ? 'selected' : ''}`}
                        onClick={() => onUpdateConfig({ schemeId: s.id })}
                      >
                        <div className="scheme-tile-head">
                          <span className="scheme-tile-name">{s.name}</span>
                          {isCustom && (
                            <button
                              type="button"
                              className="w11-btn w11-btn-danger w11-btn-sm"
                              style={{ height: 20, padding: '0 5px' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteScheme(s.id);
                              }}
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                        <div className="scheme-tile-meta">{s.description}</div>
                      </div>
                    );
                  })}
                </div>

                <div className="scheme-footer">
                  <div className="chip-row">
                    <span className="key-chip">
                      双拼 →{' '}
                      {resolveFullSyllableKeys(currentScheme, 'sh', 'uang') +
                        resolveFullSyllableKeys(currentScheme, 'p', 'in')}
                    </span>
                    <span className="key-chip">
                      昂 → {resolveFullSyllableKeys(currentScheme, 'zero', 'ang')}
                    </span>
                    <span className="key-chip">
                      女 → {resolveFullSyllableKeys(currentScheme, 'n', 'v')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="w11-btn w11-btn-sm"
                    onClick={() => setShowJson((v) => !v)}
                  >
                    <Upload size={13} /> 导入 JSON
                  </button>
                </div>

                {showJson && (
                  <div style={{ marginTop: 12 }}>
                    <textarea
                      rows={5}
                      className="w11-textarea"
                      placeholder='{"name":"自定义","initials":{...},"finals":{...},"zeroInitial":{...}}'
                      value={jsonInput}
                      onChange={(e) => setJsonInput(e.target.value)}
                    />
                    {importErr && <div className="error-text">{importErr}</div>}
                    <div style={{ marginTop: 8 }}>
                      <button type="button" className="w11-btn w11-btn-accent w11-btn-sm" onClick={handleImportJson}>
                        导入
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">手柄输入拦截（防游戏 / 终端误触）</span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <div className="key-label-group">
                    <span className="win11-row-title">拦截策略</span>
                    <span className="win11-row-sub">
                      面板打开时阻止底层窗口响应手柄操作
                    </span>
                  </div>
                  <select
                    className="w11-select"
                    style={{ width: 224 }}
                    value={config.interceptionMode}
                    onChange={(e) =>
                      onUpdateConfig({ interceptionMode: e.target.value as InterceptionMode })
                    }
                  >
                    <option value="auto">自动最佳（推荐）</option>
                    <option value="focus_shield">焦点拦截暂存（零驱动）</option>
                    <option value="driver">驱动级完全拦截（HidHide + ViGEmBus）</option>
                    <option value="direct_only">仅轻量拦截（不抢焦点）</option>
                  </select>
                </div>

                <div className="win11-row">
                  <div className="key-label-group">
                    <span className="win11-row-title">当前生效层级</span>
                    <span className="win11-row-sub">{effectiveLayerLabel}</span>
                  </div>
                  <span
                    className={`shield-pill ${
                      interception?.effectiveLayer === 'driver_passthrough'
                        ? 'strong'
                        : interception?.effectiveLayer === 'focus_shield'
                          ? 'active'
                          : ''
                    }`}
                  >
                    <Shield size={12} />
                    {interception?.effectiveLayer === 'driver_passthrough'
                      ? '驱动级'
                      : interception?.effectiveLayer === 'focus_shield'
                        ? '焦点拦截'
                        : '轻量'}
                  </span>
                </div>

                {config.interceptionMode !== 'direct_only' && (
                  <div className="win11-row">
                    <div className="key-label-group">
                      <span className="win11-row-title">暂存发送后自动回车</span>
                      <span className="win11-row-sub">
                        在焦点拦截模式下，按 Menu 发送文本后自动追加 Enter
                      </span>
                    </div>
                    <Win11Toggle
                      checked={config.focusShieldAutoEnter}
                      onChange={(v) => onUpdateConfig({ focusShieldAutoEnter: v })}
                    />
                  </div>
                )}

                <div className="win11-row">
                  <div className="key-label-group">
                    <span className="win11-row-title">进阶：内核级完全屏蔽（兼容后台轮询 XInput / 独占全屏游戏）</span>
                    <span className="win11-row-sub">
                      {interception?.drivers.lastError
                        ? interception.drivers.lastError
                        : '安装 HidHide 与 ViGEmBus 后自动接管物理手柄并静默转发，无需抢焦点'}
                    </span>
                  </div>
                  <div className="chip-row">
                    <span
                      className={`key-chip ${interception?.drivers.hidHideAccessible ? 'lit' : ''}`}
                    >
                      HidHide: {interception?.drivers.hidHideAccessible ? '已就绪' : '未安装'}
                    </span>
                    <span
                      className={`key-chip ${interception?.drivers.vigemInstalled ? 'lit' : ''}`}
                    >
                      ViGEmBus: {interception?.drivers.vigemInstalled ? '已就绪' : '未安装'}
                    </span>
                  </div>
                </div>

                <div className="win11-row">
                  <span className="win11-row-sub">驱动管理与检测</span>
                  <div className="chip-row">
                    {!interception?.drivers.hidHideAccessible && (
                      <button
                        type="button"
                        className="w11-btn w11-btn-sm"
                        onClick={() => window.ltcApi.openDriverDownload('hidhide')}
                      >
                        <ExternalLink size={12} /> 获取 HidHide
                      </button>
                    )}
                    {!interception?.drivers.vigemInstalled && (
                      <button
                        type="button"
                        className="w11-btn w11-btn-sm"
                        onClick={() => window.ltcApi.openDriverDownload('vigem')}
                      >
                        <ExternalLink size={12} /> 获取 ViGEmBus
                      </button>
                    )}
                    <button
                      type="button"
                      className="w11-btn w11-btn-sm"
                      disabled={reprobingDrivers}
                      onClick={handleReprobeDrivers}
                    >
                      <RefreshCw size={12} /> {reprobingDrivers ? '检测中...' : '重新检测'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">测试</span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <span className="win11-row-title">试打</span>
                  <input
                    type="text"
                    className="w11-input"
                    style={{ width: 280 }}
                    placeholder="聚焦后用手柄输入..."
                    value={testText}
                    onChange={(e) => setTestText(e.target.value)}
                  />
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">当前按下</span>
                  <div className="chip-row">
                    {viewState && viewState.pressedButtons.length > 0 ? (
                      viewState.pressedButtons.map((b) => (
                        <span key={b} className="key-chip lit">{b}</span>
                      ))
                    ) : (
                      <span className="win11-row-sub">无</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'keys' && (
            <div>
              <h1 className="win11-page-title">按键</h1>

              <div className="win11-section-head first">
                <span className="win11-section-label">唤起 / 关闭组合键</span>
              </div>
              <div className="win11-card win11-card-pad">
                <div className="combo-preset-bar">
                  <div className="chip-row">
                    {[
                      { label: 'LB+LT+R3', btns: ['LB', 'LT', 'RS'] as ControllerButtonName[] },
                      { label: 'RB+RT+L3', btns: ['RB', 'RT', 'LS'] as ControllerButtonName[] },
                      { label: 'LB+L3+R3', btns: ['LB', 'LS', 'RS'] as ControllerButtonName[] },
                      { label: 'L3+R3', btns: ['LS', 'RS'] as ControllerButtonName[] },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="w11-btn w11-btn-sm"
                        onClick={() => handleSavePrimaryCombo(preset.btns)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`w11-btn w11-btn-sm ${recordingCombo ? 'w11-btn-danger' : ''}`}
                    onClick={() => setRecordingCombo((r) => !r)}
                  >
                    {recordingCombo ? '请同时按键...' : '手柄录制'}
                  </button>
                </div>

                <div className="combo-editor-bar">
                  <select
                    className="w11-select combo-select"
                    value={comboBtn1}
                    onChange={(e) => setComboBtn1(e.target.value as ControllerButtonName)}
                  >
                    {ALL_BUTTONS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <span className="combo-plus">+</span>
                  <select
                    className="w11-select combo-select"
                    value={comboBtn2}
                    onChange={(e) => setComboBtn2(e.target.value as ControllerButtonName)}
                  >
                    {ALL_BUTTONS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <span className="combo-plus">+</span>
                  <select
                    className="w11-select combo-select"
                    value={comboBtn3}
                    onChange={(e) => setComboBtn3(e.target.value as ControllerButtonName | 'NONE')}
                  >
                    <option value="NONE">无</option>
                    {ALL_BUTTONS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <button
                    type="button"
                    className="w11-btn w11-btn-accent combo-save-btn"
                    onClick={() => handleSavePrimaryCombo()}
                  >
                    {savedNotice ? '已保存' : '保存'}
                  </button>
                </div>

                <div className="combo-hold-row">
                  <span className="win11-row-title">按住触发时长</span>
                  <div className="w11-range-wrap">
                    <input
                      type="range"
                      className="w11-range"
                      min={0}
                      max={400}
                      step={20}
                      value={comboHoldMs}
                      onChange={(e) => setComboHoldMs(parseInt(e.target.value, 10))}
                    />
                    <span className="w11-range-val">{comboHoldMs} ms</span>
                  </div>
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">键盘映射</span>
                <button
                  type="button"
                  className="w11-btn w11-btn-sm"
                  onClick={() => onUpdateConfig({ imeKeys: { ...DEFAULT_IME_KEYS } })}
                >
                  <RotateCcw size={12} /> 恢复默认
                </button>
              </div>
              <div className="win11-card">
                <div className="key-grid">
                  {(Object.keys(IME_ACTION_LABELS) as ImeActionId[]).map((actionId) => (
                    <div key={actionId} className="win11-row">
                      <div className="key-label-group">
                        <span className="win11-row-title">{IME_ACTION_LABELS[actionId].label}</span>
                        <span className="win11-row-sub">{IME_ACTION_LABELS[actionId].buttonHint}</span>
                      </div>
                      <select
                        className="w11-select"
                        style={{ width: 124 }}
                        value={config.imeKeys[actionId]?.key ?? DEFAULT_IME_KEYS[actionId].key}
                        onChange={(e) =>
                          onUpdateConfig({
                            imeKeys: {
                              ...config.imeKeys,
                              [actionId]: { key: e.target.value },
                            },
                          })
                        }
                      >
                        {KEY_CHOICES.map((k) => (
                          <option key={k} value={k}>{k}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div>
              <h1 className="win11-page-title">外观</h1>

              <div className="win11-section-head first">
                <span className="win11-section-label">显示与反馈</span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <span className="win11-row-title">主题</span>
                  <select
                    className="w11-select"
                    style={{ width: 168 }}
                    value={config.themePreference}
                    onChange={(e) =>
                      onUpdateConfig({ themePreference: e.target.value as ThemePreference })
                    }
                  >
                    <option value="auto">自动识别手柄</option>
                    <option value="playstation">PlayStation 5</option>
                    <option value="xbox">Xbox</option>
                  </select>
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">扇区双拼键位角标</span>
                  <Win11Toggle
                    checked={config.showKeyHints}
                    onChange={(v) => onUpdateConfig({ showKeyHints: v })}
                  />
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">跟随输入光标</span>
                  <Win11Toggle
                    checked={config.followCaret}
                    onChange={(v) => onUpdateConfig({ followCaret: v })}
                  />
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">震动反馈</span>
                  <Win11Toggle
                    checked={config.enableRumble}
                    onChange={(v) => onUpdateConfig({ enableRumble: v })}
                  />
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">PlayStation 灯条状态</span>
                  <Win11Toggle
                    checked={config.enableLightbar}
                    onChange={(v) => onUpdateConfig({ enableLightbar: v })}
                  />
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">摇杆死区</span>
                  <div className="w11-range-wrap">
                    <input
                      type="range"
                      className="w11-range"
                      min={0.18}
                      max={0.65}
                      step={0.02}
                      value={config.stickDeadzone}
                      onChange={(e) => onUpdateConfig({ stickDeadzone: parseFloat(e.target.value) })}
                    />
                    <span className="w11-range-val">{Math.round(config.stickDeadzone * 100)}%</span>
                  </div>
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">样式预览</span>
              </div>
              <div className="preview-box">
                <div className="preview-toolbar">
                  <div className="segmented-group">
                    <button
                      type="button"
                      className={`segmented-btn ${previewTheme === 'playstation' ? 'active' : ''}`}
                      onClick={() => setPreviewTheme('playstation')}
                    >
                      PlayStation 5
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${previewTheme === 'xbox' ? 'active' : ''}`}
                      onClick={() => setPreviewTheme('xbox')}
                    >
                      Xbox
                    </button>
                  </div>
                  <div className="segmented-group">
                    <button
                      type="button"
                      className={`segmented-btn ${previewTrigger === null ? 'active' : ''}`}
                      onClick={() => setPreviewTrigger(null)}
                    >
                      待机态
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${previewTrigger === 'LB' ? 'active' : ''}`}
                      onClick={() => setPreviewTrigger('LB')}
                    >
                      轮盘展开
                    </button>
                  </div>
                </div>
                <div className="preview-stage">
                  {previewOverlayState && <RadialWheel state={previewOverlayState} compactPreview />}
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">其他</span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <span className="win11-row-title">初始化与重置</span>
                  <div className="chip-row">
                    <button
                      type="button"
                      className="w11-btn w11-btn-sm"
                      onClick={() => onUpdateConfig({ onboardingCompleted: false })}
                    >
                      重新引导
                    </button>
                    <button
                      type="button"
                      className="w11-btn w11-btn-danger w11-btn-sm"
                      onClick={onResetConfig}
                    >
                      恢复默认
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
