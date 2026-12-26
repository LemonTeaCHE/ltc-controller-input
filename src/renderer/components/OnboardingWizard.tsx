import React, { useState } from 'react';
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
  ImeActionId,
  OverlayViewState,
} from '@shared/types';
import { RotateCcw, Upload } from 'lucide-react';

interface OnboardingWizardProps {
  config: AppConfig;
  viewState: OverlayViewState | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  onImportScheme: (jsonText: string) => Promise<{ ok: boolean; error?: string }>;
  onFinish: () => Promise<void>;
}

const KEY_CHOICES = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Backspace', 'Enter', 'Shift', 'Escape', 'Tab',
  '-', '=', '[', ']', ',', '.', 'PageUp', 'PageDown',
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  config,
  viewState,
  onUpdateConfig,
  onImportScheme,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showJson, setShowJson] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [importErr, setImportErr] = useState<string | null>(null);
  const [testText, setTestText] = useState('');

  const schemes = getAllSchemes(config.customSchemes);
  const currentScheme = findSchemeById(config.schemeId, config.customSchemes);

  const handleImport = async () => {
    setImportErr(null);
    const res = await onImportScheme(jsonInput);
    if (!res.ok) {
      setImportErr(res.error ?? '导入失败');
    } else {
      setShowJson(false);
      setJsonInput('');
    }
  };

  return (
    <div className="wizard-wrap">
      <div className="wizard-panel">
        <div className="wizard-step-bar">
          <div className={`wizard-step-dot ${step >= 1 ? 'active' : ''}`} />
          <div className={`wizard-step-dot ${step >= 2 ? 'active' : ''}`} />
          <div className={`wizard-step-dot ${step >= 3 ? 'active' : ''}`} />
        </div>

        {step === 1 && (
          <div>
            <h1 className="win11-page-title" style={{ fontSize: 18, marginBottom: 12 }}>
              选择本机输入方案
            </h1>
            <div className="scheme-grid">
              {schemes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`scheme-tile ${config.schemeId === s.id ? 'selected' : ''}`}
                  onClick={() => onUpdateConfig({ schemeId: s.id })}
                >
                  <div className="scheme-tile-name">{s.name}</div>
                  <div className="scheme-tile-meta">{s.description}</div>
                </button>
              ))}
            </div>

            <div className="win11-row" style={{ marginTop: 10 }}>
              <div className="chip-row">
                <span className="key-chip">
                  双拼 →{' '}
                  {resolveFullSyllableKeys(currentScheme, 'sh', 'uang') +
                    resolveFullSyllableKeys(currentScheme, 'p', 'in')}
                </span>
                <span className="key-chip">
                  昂 → {resolveFullSyllableKeys(currentScheme, 'zero', 'ang')}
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
              <div style={{ marginTop: 8 }}>
                <textarea
                  rows={5}
                  className="w11-textarea"
                  placeholder='{"name":"自定义","initials":{...},"finals":{...},"zeroInitial":{...}}'
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                />
                {importErr && <div className="error-text">{importErr}</div>}
                <div style={{ marginTop: 6 }}>
                  <button type="button" className="w11-btn w11-btn-accent w11-btn-sm" onClick={handleImport}>
                    导入
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h1 className="win11-page-title" style={{ fontSize: 18, margin: 0 }}>
                快捷键映射
              </h1>
              <button
                type="button"
                className="w11-btn w11-btn-sm"
                onClick={() => onUpdateConfig({ imeKeys: { ...DEFAULT_IME_KEYS } })}
              >
                <RotateCcw size={12} /> 默认
              </button>
            </div>

            <div className="key-grid">
              {(Object.keys(IME_ACTION_LABELS) as ImeActionId[]).map((actionId) => (
                <div key={actionId} className="win11-row">
                  <div>
                    <span className="win11-row-title">{IME_ACTION_LABELS[actionId].label}</span>
                    <span className="win11-row-sub" style={{ marginLeft: 6 }}>
                      {IME_ACTION_LABELS[actionId].buttonHint}
                    </span>
                  </div>
                  <select
                    className="w11-select"
                    style={{ width: 118 }}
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
        )}

        {step === 3 && (
          <div>
            <h1 className="win11-page-title" style={{ fontSize: 18, marginBottom: 12 }}>
              手柄检测与试打
            </h1>

            <div className="win11-row">
              <div className="win11-row-title">
                {viewState?.controllerConnected ? viewState.controllerName : '未检测到手柄'}
              </div>
              <button
                type="button"
                className={`w11-btn w11-btn-sm ${viewState?.active ? 'w11-btn-danger' : 'w11-btn-accent'}`}
                onClick={() => window.ltcApi.setInputActive(!viewState?.active)}
              >
                {viewState?.active ? '关闭悬浮窗' : '打开悬浮窗'}
              </button>
            </div>

            <div className="win11-row">
              <div className="win11-row-title">唤起组合键</div>
              <span className="key-chip">
                {config.activationCombos[0]?.buttons.join(' + ') ?? 'LB + LT + RS'}
              </span>
            </div>

            <div className="win11-row">
              <div className="win11-row-title">试打</div>
              <input
                type="text"
                className="w11-input"
                style={{ width: 320 }}
                placeholder="点此聚焦后用手柄试打..."
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="wizard-footer">
          <div>
            {step > 1 && (
              <button type="button" className="w11-btn" onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}>
                上一步
              </button>
            )}
          </div>
          <div>
            {step < 3 ? (
              <button type="button" className="w11-btn w11-btn-accent" onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}>
                下一步
              </button>
            ) : (
              <button type="button" className="w11-btn w11-btn-accent" onClick={onFinish}>
                完成
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
