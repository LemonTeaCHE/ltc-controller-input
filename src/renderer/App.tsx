import React, { useEffect, useState } from 'react';
import { AppConfig, OverlayViewState } from '@shared/types';
import { OverlayView } from './components/OverlayView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { DashboardView } from './components/DashboardView';

export const App: React.FC = () => {
  const isOverlay = window.location.hash === '#overlay';
  if (isOverlay) {
    return <OverlayView />;
  }

  return <DashboardContainer />;
};

const DashboardContainer: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [viewState, setViewState] = useState<OverlayViewState | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([window.ltcApi.getConfig(), window.ltcApi.getViewState()]).then(
      ([cfg, st]) => {
        if (mounted) {
          setConfig(cfg);
          setViewState(st);
        }
      },
    );
    const unsub = window.ltcApi.onViewState((next) => {
      setViewState(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  if (!config) {
    return (
      <div style={{ padding: 40, color: '#94a3b8' }}>
        正在初始化 LTC 控制器输入法...
      </div>
    );
  }

  const handleUpdateConfig = async (patch: Partial<AppConfig>) => {
    const updated = await window.ltcApi.updateConfig(patch);
    setConfig(updated);
  };

  const handleResetConfig = async () => {
    const reset = await window.ltcApi.resetConfig();
    setConfig(reset);
  };

  const handleImportScheme = async (jsonText: string) => {
    const res = await window.ltcApi.importCustomScheme(jsonText);
    if (res.ok) {
      setConfig(res.config);
      return { ok: true };
    }
    return { ok: false, error: res.error };
  };

  const handleDeleteScheme = async (schemeId: string) => {
    const updated = await window.ltcApi.deleteCustomScheme(schemeId);
    setConfig(updated);
  };

  if (!config.onboardingCompleted) {
    return (
      <OnboardingWizard
        config={config}
        viewState={viewState}
        onUpdateConfig={handleUpdateConfig}
        onImportScheme={handleImportScheme}
        onFinish={() => handleUpdateConfig({ onboardingCompleted: true })}
      />
    );
  }

  return (
    <DashboardView
      config={config}
      viewState={viewState}
      onUpdateConfig={handleUpdateConfig}
      onResetConfig={handleResetConfig}
      onImportScheme={handleImportScheme}
      onDeleteScheme={handleDeleteScheme}
    />
  );
};
