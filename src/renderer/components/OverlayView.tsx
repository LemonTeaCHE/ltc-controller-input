import React, { useEffect, useState } from 'react';
import { OverlayViewState } from '@shared/types';
import { RadialWheel } from './RadialWheel';

export const OverlayView: React.FC = () => {
  const [state, setState] = useState<OverlayViewState | null>(null);

  useEffect(() => {
    document.body.classList.add('overlay-body');
    let mounted = true;
    window.ltcApi.getViewState().then((initial) => {
      if (mounted) setState(initial);
    });
    const unsub = window.ltcApi.onViewState((next) => {
      setState(next);
    });
    return () => {
      mounted = false;
      unsub();
      document.body.classList.remove('overlay-body');
    };
  }, []);

  if (!state || !state.active) {
    return null;
  }

  return (
    <div className="overlay-root">
      <RadialWheel state={state} />
    </div>
  );
};
