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
  AppInfo,
  ControllerButtonName,
  DriverSetupState,
  ImeActionId,
  OverlayViewState,
  ThemePreference,
  UpdateState,
  WheelTrigger,
} from '@shared/types';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  Info,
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
import appIconUrl from '../assets/app-icon.svg';

interface DashboardViewProps {
  config: AppConfig;
  viewState: OverlayViewState | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  onResetConfig: () => Promise<void>;
  onImportScheme: (jsonText: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteScheme: (schemeId: string) => Promise<void>;
}

type TabId = 'general' | 'keys' | 'appearance' | 'about';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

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

const InfoTip: React.FC<{
  heading?: string;
  placement?: 'top' | 'bottom';
  ariaLabel?: string;
  children: React.ReactNode;
}> = ({ heading, placement = 'top', ariaLabel = '说明', children }) => (
  <span className="info-tip-wrap" tabIndex={0} aria-label={ariaLabel}>
    <AlertCircle size={13} className="info-tip-icon" />
    <div className={`info-tip-popover ${placement === 'bottom' ? 'place-bottom' : ''}`}>
      {heading && <div className="info-tip-heading">{heading}</div>}
      {children}
    </div>
  </span>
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
  const [driverSetup, setDriverSetup] = useState<DriverSetupState | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [adminRelaunchError, setAdminRelaunchError] = useState<string | null>(null);
  const [copiedInfo, setCopiedInfo] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      window.ltcApi.getAppInfo(),
      window.ltcApi.getUpdateState(),
      window.ltcApi.getDriverSetupState(),
    ]).then(([info, upd, setup]) => {
      if (mounted) {
        setAppInfo(info);
        setUpdateState(upd);
        setDriverSetup(setup);
      }
    });
    const unsubUpdate = window.ltcApi.onUpdateState((next) => {
      setUpdateState(next);
    });
    const unsubSetup = window.ltcApi.onDriverSetupState((next) => {
      setDriverSetup(next);
    });
    const unsubNav = window.ltcApi.onNavigateTab((nextTab) => {
      setTab(nextTab);
    });
    return () => {
      mounted = false;
      unsubUpdate();
      unsubSetup();
      unsubNav();
    };
  }, []);

  const hasUpdateBadge = Boolean(
    updateState &&
      (updateState.phase === 'available' ||
        updateState.phase === 'downloading' ||
        updateState.phase === 'downloaded'),
  );

  const handleInstallUpdate = async () => {
    setInstallError(null);
    const res = await window.ltcApi.installUpdate();
    if (!res.ok && res.error) {
      setInstallError(res.error);
    }
  };

  const handleRelaunchAsAdmin = async () => {
    setAdminRelaunchError(null);
    const res = await window.ltcApi.relaunchAsAdmin();
    if (!res.ok && res.error) {
      setAdminRelaunchError(res.error);
    }
  };

  const handleCopyDiagnosticInfo = async () => {
    const lines = [
      `App: ${appInfo?.name ?? 'LTC Controller Input'} v${appInfo?.version ?? '0.2.0'} (${appInfo?.distribution ?? 'unknown'})`,
      `Runtime: Electron ${appInfo?.electronVersion ?? '-'} / Chromium ${appInfo?.chromeVersion ?? '-'} / Node ${appInfo?.nodeVersion ?? '-'}`,
      `OS: ${appInfo?.platform ?? 'win32'} (${appInfo?.arch ?? 'x64'}), Elevated: ${Boolean(appInfo?.isElevated ?? viewState?.uipiStatus?.selfElevated)}`,
      `Controller: ${viewState?.controllerConnected ? `${viewState.controllerName} (${viewState.controllerKind})` : 'disconnected'}`,
      `Interception: mode=${config.interceptionMode}, effective=${interception?.effectiveLayer ?? 'unknown'}, hidHide=${Boolean(interception?.drivers.hidHideAccessible)}, vigem=${Boolean(interception?.drivers.vigemInstalled)}, stackAttached=${Boolean(interception?.drivers.physicalStackAttached)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedInfo(true);
      setTimeout(() => setCopiedInfo(false), 1800);
    } catch {
    }
  };

  const isElevated = Boolean(appInfo?.isElevated ?? viewState?.uipiStatus?.selfElevated);
  const interception = viewState?.interceptionStatus;
  const interceptionEnabled = config.interceptionMode !== 'direct_only';
  const driversInstalled = Boolean(
    interception?.drivers.hidHideAccessible && interception?.drivers.vigemInstalled,
  );
  const fullInterceptionActive = Boolean(
    interception?.effectiveLayer === 'driver_passthrough',
  );
  const needsControllerReplug = Boolean(
    interceptionEnabled &&
      driversInstalled &&
      viewState?.controllerConnected &&
      !interception?.drivers.physicalStackAttached,
  );
  const setupRunning = Boolean(
    driverSetup &&
      (driverSetup.phase === 'fetching' ||
        driverSetup.phase === 'downloading' ||
        driverSetup.phase === 'installing' ||
        driverSetup.phase === 'activating' ||
        driverSetup.phase === 'uninstalling'),
  );
  const hasAnyDriverInstalled = Boolean(
    interception?.drivers.hidHideAccessible || interception?.drivers.vigemInstalled,
  );
  const shieldStatusTag = !interceptionEnabled
    ? '已关闭'
    : fullInterceptionActive
      ? '全游戏生效'
      : needsControllerReplug
        ? '需重插手柄'
        : driversInstalled
          ? '等待手柄'
          : '基础拦截';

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
        <button
          type="button"
          className={`win11-nav-item ${tab === 'about' ? 'active' : ''}`}
          onClick={() => setTab('about')}
        >
          <Info size={16} />
          <span>关于</span>
          {hasUpdateBadge && <span className="nav-update-dot" title="有可用新版本" />}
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
                <span className="win11-section-label">防误触拦截</span>
                <span
                  className={`shield-pill ${
                    !interceptionEnabled
                      ? ''
                      : fullInterceptionActive
                        ? 'strong'
                        : needsControllerReplug
                          ? 'warn'
                          : 'active'
                  }`}
                >
                  {shieldStatusTag}
                </span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">输入时屏蔽游戏操控</span>
                    <InfoTip heading="输入时屏蔽游戏操控">
                      <p className="info-tip-desc">
                        开启后，唤起输入悬浮窗时自动阻断手柄操作传入游戏或桌面窗口，避免打字时误操作角色或菜单。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={interceptionEnabled}
                    onChange={(v) =>
                      onUpdateConfig({ interceptionMode: v ? 'auto' : 'direct_only' })
                    }
                  />
                </div>

                {(interceptionEnabled || hasAnyDriverInstalled) && (
                  <>
                    <div className={`win11-row ${setupRunning ? 'has-progress' : ''}`}>
                      <div className="win11-row-col">
                        <div className="title-with-tip">
                          <span className="win11-row-title">全游戏深度屏蔽</span>
                          <InfoTip heading="防误触拦截技术说明" ariaLabel="技术原理与组件状态">
                            <p className="info-tip-desc">
                              基于微软 WHQL 签名的开源驱动 <strong>ViGEmBus</strong> 与{' '}
                              <strong>HidHide</strong>：隔离物理手柄并透传虚拟 XInput 手柄，支持后台读手柄的 3A 游戏与全屏模式，不注入游戏进程、兼容反作弊。
                            </p>
                            <p className="info-tip-desc">
                              未启用时自动回退至 <strong>WH_KEYBOARD_LL</strong> 键码过滤与前台焦点拦截；启用或卸载需确认 1 次 UAC 管理员授权，并自动通过 <code>pnputil</code> 刷新手柄节点。
                            </p>
                            <div className="info-tip-status-grid">
                              <span>
                                当前层级：
                                <strong>
                                  {interception?.effectiveLayer === 'driver_passthrough'
                                    ? '驱动级透传'
                                    : interception?.effectiveLayer === 'focus_shield'
                                      ? '焦点拦截'
                                      : '键码过滤'}
                                </strong>
                              </span>
                              <span>
                                HidHide：
                                <strong>{interception?.drivers.hidHideAccessible ? '已就绪' : '未安装'}</strong>
                              </span>
                              <span>
                                ViGEmBus：
                                <strong>{interception?.drivers.vigemInstalled ? '已就绪' : '未安装'}</strong>
                              </span>
                              {interception?.drivers.virtualPluggedIn && (
                                <span>
                                  虚拟槽位：
                                  <strong>
                                    {interception.drivers.virtualXInputSlot !== null
                                      ? `XInput #${interception.drivers.virtualXInputSlot + 1}`
                                      : '已挂载'}
                                  </strong>
                                </span>
                              )}
                            </div>
                          </InfoTip>
                        </div>
                        {(setupRunning ||
                          needsControllerReplug ||
                          driverSetup?.phase === 'reboot_required' ||
                          driverSetup?.phase === 'replug_required' ||
                          driverSetup?.phase === 'uninstalled' ||
                          driverSetup?.error) && (
                          <span className={driverSetup?.error ? 'error-text' : 'win11-row-sub'}>
                            {setupRunning
                              ? driverSetup?.message
                              : needsControllerReplug
                                ? '请重新插拔一次手柄（或重启无线手柄）以完成接管'
                                : driverSetup?.phase === 'reboot_required' ||
                                    driverSetup?.phase === 'replug_required' ||
                                    driverSetup?.phase === 'uninstalled'
                                  ? driverSetup.message
                                  : driverSetup?.error}
                          </span>
                        )}
                      </div>

                      <div className="chip-row">
                        {!driversInstalled && interceptionEnabled && (
                          <button
                            type="button"
                            className="w11-btn w11-btn-accent w11-btn-sm"
                            disabled={setupRunning}
                            onClick={() => window.ltcApi.installFullInterception()}
                          >
                            {setupRunning ? `${driverSetup?.progress ?? 0}%` : '一键启用'}
                          </button>
                        )}
                        {driversInstalled && needsControllerReplug && (
                          <button
                            type="button"
                            className="w11-btn w11-btn-accent w11-btn-sm"
                            disabled={setupRunning}
                            onClick={() => window.ltcApi.refreshControllerTakeover()}
                          >
                            <RefreshCw size={12} /> 刷新接管
                          </button>
                        )}
                        {driversInstalled && !needsControllerReplug && interceptionEnabled && (
                          <button
                            type="button"
                            className="w11-btn w11-btn-sm"
                            style={{ padding: '0 8px' }}
                            title="若游戏早于本程序启动，点击刷新手柄接管"
                            disabled={setupRunning}
                            onClick={() => window.ltcApi.refreshControllerTakeover()}
                          >
                            <RefreshCw size={12} />
                          </button>
                        )}
                        {(driversInstalled || (!interceptionEnabled && hasAnyDriverInstalled)) && (
                          <button
                            type="button"
                            className="w11-btn w11-btn-danger w11-btn-sm"
                            disabled={setupRunning}
                            onClick={() => window.ltcApi.uninstallFullInterception()}
                          >
                            <Trash2 size={12} />
                            {driverSetup?.phase === 'uninstalling' ? '卸载中...' : '一键卸载'}
                          </button>
                        )}
                      </div>
                    </div>
                    {setupRunning && (
                      <div className="update-progress-wrap">
                        <div className="update-progress-track">
                          <div
                            className="update-progress-fill"
                            style={{ width: `${Math.max(4, driverSetup?.progress ?? 0)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {interceptionEnabled && !driversInstalled && (
                  <div className="win11-row">
                    <div className="title-with-tip">
                      <span className="win11-row-title">发送后回车</span>
                      <InfoTip heading="发送后回车">
                        <p className="info-tip-desc">
                          在焦点拦截模式下，将缓冲文字提交到目标窗口后自动追加一次回车键，适合游戏聊天框直接发送。
                        </p>
                      </InfoTip>
                    </div>
                    <Win11Toggle
                      checked={config.focusShieldAutoEnter}
                      onChange={(v) => onUpdateConfig({ focusShieldAutoEnter: v })}
                    />
                  </div>
                )}
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">系统权限</span>
                <span className={`shield-pill ${isElevated ? 'strong' : ''}`}>
                  {isElevated ? '管理员权限' : '普通权限'}
                </span>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <div className="win11-row-col">
                    <div className="title-with-tip">
                      <span className="win11-row-title">向管理员窗口输入</span>
                      <InfoTip heading="Windows UIPI 权限隔离说明">
                        <p className="info-tip-desc">
                          Windows <strong>UIPI</strong> 会拦截普通权限进程向管理员权限窗口（如 Listary、任务管理器、提权游戏）发送键盘输入。
                        </p>
                        <p className="info-tip-desc">
                          {isElevated
                            ? '当前已以管理员身份运行，可正常向管理员权限窗口输入。'
                            : '点击右侧「以管理员身份重启」即可兼容提权窗口，或在目标软件中关闭“以管理员身份运行”。'}
                        </p>
                      </InfoTip>
                    </div>
                    {adminRelaunchError && (
                      <span className="error-text" style={{ marginTop: 2 }}>
                        {adminRelaunchError}
                      </span>
                    )}
                  </div>
                  {!isElevated && (
                    <button
                      type="button"
                      className="w11-btn w11-btn-sm"
                      onClick={() => void handleRelaunchAsAdmin()}
                    >
                      <Shield size={13} /> 以管理员身份重启
                    </button>
                  )}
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
                  <div className="title-with-tip">
                    <span className="win11-row-title">按住触发时长</span>
                    <InfoTip heading="按住触发时长" placement="bottom">
                      <p className="info-tip-desc">
                        同时按住组合键达到该时长后才会唤起或关闭输入模式，适当调大可避免游戏中误触。
                      </p>
                    </InfoTip>
                  </div>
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
                  <div className="title-with-tip">
                    <span className="win11-row-title">扇区双拼键位角标</span>
                    <InfoTip heading="扇区双拼键位角标" placement="bottom">
                      <p className="info-tip-desc">
                        在轮盘各扇区下方显示当前方案实际派发的按键字母，方便熟悉双拼键位。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={config.showKeyHints}
                    onChange={(v) => onUpdateConfig({ showKeyHints: v })}
                  />
                </div>
                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">跟随输入光标</span>
                    <InfoTip heading="跟随输入光标" placement="bottom">
                      <p className="info-tip-desc">
                        优先通过 <strong>Win32</strong> 与 <strong>Windows UI Automation</strong> 获取当前输入光标（支持浏览器、Electron、VS Code、QQ/微信与 WinUI 等现代应用）。
                      </p>
                      <p className="info-tip-desc">
                        无法读取光标或关闭本选项时，自动落在<strong>前台窗口所在屏幕</strong>底部居中，不受鼠标所在屏影响。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={config.followCaret}
                    onChange={(v) => onUpdateConfig({ followCaret: v })}
                  />
                </div>
                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">震动反馈</span>
                    <InfoTip heading="震动反馈" placement="bottom">
                      <p className="info-tip-desc">
                        切换扇区、确认选音与开关输入模式时提供轻触手柄震动反馈。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={config.enableRumble}
                    onChange={(v) => onUpdateConfig({ enableRumble: v })}
                  />
                </div>
                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">PlayStation 灯条状态</span>
                    <InfoTip heading="PlayStation 灯条状态" placement="bottom">
                      <p className="info-tip-desc">
                        连接 DualSense / DualShock 4 时，通过手柄灯条颜色区分休眠、拼音输入与标点模式。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={config.enableLightbar}
                    onChange={(v) => onUpdateConfig({ enableLightbar: v })}
                  />
                </div>
                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">摇杆死区</span>
                    <InfoTip heading="摇杆死区">
                      <p className="info-tip-desc">
                        左摇杆推离中心超过该阈值后才开始选中扇区；若摇杆存在轻微漂移可适当调大。
                      </p>
                    </InfoTip>
                  </div>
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

          {tab === 'about' && (
            <div>
              <h1 className="win11-page-title">关于</h1>

              <div className="win11-card win11-card-pad about-hero">
                <div className="about-hero-left">
                  <div className="about-logo" aria-hidden="true">
                    <img src={appIconUrl} width={44} height={44} alt="LTC Controller Input" />
                  </div>
                  <div className="about-hero-meta">
                    <div className="about-title-line">
                      <span className="about-app-name">{appInfo?.name ?? 'LTC Controller Input'}</span>
                      <span className="key-chip lit">v{appInfo?.version ?? '0.2.0'}</span>
                      <span className="key-chip">
                        {appInfo?.distribution === 'portable'
                          ? '便携版'
                          : appInfo?.distribution === 'installed'
                            ? '安装版'
                            : '开发模式'}
                      </span>
                    </div>
                    <div className="win11-row-sub">
                      基于双拼两步轮盘的 Windows 手柄中文输入工具 · 直驱本机输入法
                    </div>
                  </div>
                </div>
                <div className="chip-row">
                  <button
                    type="button"
                    className="w11-btn w11-btn-sm"
                    onClick={() => window.ltcApi.openProjectLink('repo')}
                  >
                    <ExternalLink size={12} /> GitHub 仓库
                  </button>
                  <button
                    type="button"
                    className="w11-btn w11-btn-sm"
                    onClick={() => window.ltcApi.openProjectLink('releases')}
                  >
                    <ExternalLink size={12} /> Releases
                  </button>
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">软件更新</span>
              </div>
              <div className="win11-card">
                <div className={`win11-row ${updateState?.phase === 'downloading' ? 'has-progress' : ''}`}>
                  <div className="win11-row-col">
                    <div className="title-with-tip">
                      <span className="win11-row-title">
                        {updateState?.phase === 'checking' && '正在检查 GitHub 最新版本...'}
                        {updateState?.phase === 'up_to_date' && '当前已是最新版本'}
                        {updateState?.phase === 'available' &&
                          `发现新版本 v${updateState.latestVersion}`}
                        {updateState?.phase === 'downloading' &&
                          `正在下载 v${updateState.latestVersion} (${updateState.downloadProgress}%)`}
                        {updateState?.phase === 'downloaded' &&
                          `v${updateState.latestVersion} 已下载完成`}
                        {updateState?.phase === 'installing' && '正在启动更新程序...'}
                        {updateState?.phase === 'error' && '检查或下载更新时出错'}
                        {(!updateState || updateState.phase === 'idle') && '通过 GitHub Releases 获取更新'}
                      </span>
                      <InfoTip heading="更新说明">
                        <p className="info-tip-desc">
                          自动匹配当前运行形态（便携版 / 安装版）对应的 GitHub Releases 安装包，下载完成后可一键替换或启动安装。
                        </p>
                      </InfoTip>
                    </div>
                    {(updateState?.phase === 'downloading' ||
                      (updateState?.phase === 'available' && updateState.asset) ||
                      updateState?.lastCheckedAt) && (
                      <span className="win11-row-sub">
                        {updateState?.phase === 'downloading'
                          ? `${formatBytes(updateState.downloadedBytes)} / ${formatBytes(updateState.totalBytes)}`
                          : updateState?.phase === 'available' && updateState.asset
                            ? `匹配安装包：${updateState.asset.name} (${formatBytes(updateState.asset.size)})`
                            : `上次检查：${new Date(updateState!.lastCheckedAt!).toLocaleString()}`}
                      </span>
                    )}
                  </div>

                  <div className="chip-row">
                    {updateState?.phase === 'available' && (
                      <>
                        {updateState.asset && (
                          <button
                            type="button"
                            className="w11-btn w11-btn-accent w11-btn-sm"
                            onClick={() => window.ltcApi.downloadUpdate()}
                          >
                            <Download size={12} /> 下载更新
                          </button>
                        )}
                        <button
                          type="button"
                          className="w11-btn w11-btn-sm"
                          onClick={() => window.ltcApi.openProjectLink('latest_release')}
                        >
                          <ExternalLink size={12} /> 发布页
                        </button>
                        <button
                          type="button"
                          className="w11-btn w11-btn-sm"
                          title="重新检查更新"
                          onClick={() => window.ltcApi.checkForUpdates()}
                        >
                          <RefreshCw size={12} />
                        </button>
                      </>
                    )}

                    {updateState?.phase === 'downloading' && (
                      <button
                        type="button"
                        className="w11-btn w11-btn-danger w11-btn-sm"
                        onClick={() => window.ltcApi.cancelUpdateDownload()}
                      >
                        取消下载
                      </button>
                    )}

                    {updateState?.phase === 'downloaded' && (
                      <>
                        <button
                          type="button"
                          className="w11-btn w11-btn-accent w11-btn-sm"
                          onClick={handleInstallUpdate}
                        >
                          <CheckCircle2 size={12} />
                          {appInfo?.distribution === 'portable' ? '替换并重启' : '立即安装并重启'}
                        </button>
                        <button
                          type="button"
                          className="w11-btn w11-btn-sm"
                          title="重新检查更新"
                          onClick={() => window.ltcApi.checkForUpdates()}
                        >
                          <RefreshCw size={12} />
                        </button>
                      </>
                    )}

                    {(updateState?.phase === 'idle' ||
                      updateState?.phase === 'up_to_date' ||
                      updateState?.phase === 'error' ||
                      updateState?.phase === 'checking' ||
                      !updateState) && (
                      <button
                        type="button"
                        className="w11-btn w11-btn-accent w11-btn-sm"
                        disabled={updateState?.phase === 'checking'}
                        onClick={() => window.ltcApi.checkForUpdates()}
                      >
                        <RefreshCw size={12} />
                        {updateState?.phase === 'checking' ? '检查中...' : '检查更新'}
                      </button>
                    )}
                  </div>
                </div>

                {updateState?.phase === 'downloading' && (
                  <div className="update-progress-wrap">
                    <div className="update-progress-track">
                      <div
                        className="update-progress-fill"
                        style={{ width: `${Math.max(2, updateState.downloadProgress)}%` }}
                      />
                    </div>
                  </div>
                )}

                {(updateState?.error || installError) && (
                  <div className="update-error-row">
                    <span className="error-text" style={{ marginTop: 0 }}>
                      {installError ?? updateState?.error}
                    </span>
                  </div>
                )}

                {updateState?.releaseNotes &&
                  (updateState.phase === 'available' ||
                    updateState.phase === 'downloading' ||
                    updateState.phase === 'downloaded') && (
                    <div className="update-notes-box">
                      <div className="update-notes-title">
                        <span>
                          更新说明（{updateState.releaseName ?? `v${updateState.latestVersion}`}）
                        </span>
                        {updateState.publishedAt && (
                          <span className="win11-row-sub">
                            {new Date(updateState.publishedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <pre className="update-notes-body">{updateState.releaseNotes}</pre>
                    </div>
                  )}

                <div className="win11-row">
                  <div className="title-with-tip">
                    <span className="win11-row-title">启动时自动检查更新</span>
                    <InfoTip heading="启动时自动检查更新">
                      <p className="info-tip-desc">
                        应用启动约 6 秒后静默检查一次 GitHub Releases 是否有新版本，不会自动下载或打断当前操作。
                      </p>
                    </InfoTip>
                  </div>
                  <Win11Toggle
                    checked={config.autoCheckUpdates}
                    onChange={(v) => onUpdateConfig({ autoCheckUpdates: v })}
                  />
                </div>
              </div>

              <div className="win11-section-head">
                <span className="win11-section-label">版本与环境信息</span>
                <button
                  type="button"
                  className="w11-btn w11-btn-sm"
                  onClick={handleCopyDiagnosticInfo}
                >
                  {copiedInfo ? <Check size={12} /> : <Copy size={12} />}
                  {copiedInfo ? '已复制' : '复制环境信息'}
                </button>
              </div>
              <div className="win11-card">
                <div className="win11-row">
                  <span className="win11-row-title">当前版本</span>
                  <span className="win11-row-sub">v{appInfo?.version ?? '0.2.0'}</span>
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">运行环境</span>
                  <span className="win11-row-sub">
                    Electron {appInfo?.electronVersion ?? '-'} · Chromium {appInfo?.chromeVersion ?? '-'} · Node {appInfo?.nodeVersion ?? '-'}
                  </span>
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">系统架构</span>
                  <span className="win11-row-sub">
                    {appInfo?.platform ?? 'win32'} ({appInfo?.arch ?? 'x64'})
                  </span>
                </div>
                <div className="win11-row">
                  <span className="win11-row-title">开源协议</span>
                  <span className="win11-row-sub">{appInfo?.license ?? 'MIT'} License</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
