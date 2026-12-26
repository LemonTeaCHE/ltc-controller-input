import React, { useEffect, useRef, useState } from 'react';
import { OverlayViewState } from '@shared/types';
import { Shield } from 'lucide-react';
import { RadialWheel } from './RadialWheel';

export const OverlayView: React.FC = () => {
  const [state, setState] = useState<OverlayViewState | null>(null);
  const [bufferText, setBufferText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);

  useEffect(() => {
    document.body.classList.add('overlay-body');
    let mounted = true;
    window.ltcApi.getViewState().then((initial) => {
      if (mounted) setState(initial);
    });
    const unsubState = window.ltcApi.onViewState((next) => {
      setState(next);
    });
    const unsubFocus = window.ltcApi.onFocusShieldFocus(() => {
      setBufferText('');
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    });
    return () => {
      mounted = false;
      unsubState();
      unsubFocus();
    };
  }, []);

  useEffect(() => {
    if (!state?.active) {
      setBufferText('');
      composingRef.current = false;
      return;
    }
    if (state.focusShieldActive) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [state?.active, state?.focusShieldActive]);

  if (!state || !state.active) {
    return null;
  }

  const isFocusShield = Boolean(state.focusShieldActive);
  const isPS = state.activeTheme === 'playstation';
  const themeClass = isPS ? 'theme-ps' : 'theme-xbox';
  const sendButtonHint = isPS ? 'Options' : 'Menu';

  const handleCommit = () => {
    const textToSend = bufferText;
    setBufferText('');
    window.ltcApi.commitFocusShieldText(textToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setBufferText('');
      window.ltcApi.cancelFocusShield();
      return;
    }
    if (
      e.key === 'Enter' &&
      !e.nativeEvent.isComposing &&
      !composingRef.current &&
      e.keyCode !== 229
    ) {
      e.preventDefault();
      handleCommit();
    }
  };

  return (
    <div className={`overlay-root ${isFocusShield ? 'focus-shield-mode' : ''}`}>
      <div className="overlay-stack">
        {isFocusShield && (
          <div className={`focus-shield-bar ${themeClass}`}>
            <span className="focus-shield-badge" title="已启用焦点拦截，阻止底层窗口响应手柄">
              <Shield size={12} />
            </span>
            <input
              ref={inputRef}
              type="text"
              className="focus-shield-input"
              value={bufferText}
              onChange={(e) => setBufferText(e.target.value)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
              }}
              onKeyDown={handleKeyDown}
              placeholder={`输入后按 ${sendButtonHint} 发送至目标窗口`}
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              tabIndex={-1}
              className="focus-shield-send"
              onClick={handleCommit}
              title={`按 ${sendButtonHint} 或点击发送到目标窗口`}
            >
              {sendButtonHint} 发送
            </button>
          </div>
        )}
        <RadialWheel state={state} />
      </div>
    </div>
  );
};
