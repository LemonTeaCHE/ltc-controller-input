import React, { useEffect, useRef, useState } from 'react';
import { OverlayViewState } from '@shared/types';
import { RadialWheel } from './RadialWheel';

export const OverlayView: React.FC = () => {
  const [state, setState] = useState<OverlayViewState | null>(null);
  const [bufferText, setBufferText] = useState('');
  const [isComposing, setIsComposing] = useState(false);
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
      setIsComposing(false);
      composingRef.current = false;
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
      setIsComposing(false);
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
  const showBufferBar = isFocusShield && (bufferText.length > 0 || isComposing);
  const isPS = state.activeTheme === 'playstation';
  const themeClass = isPS ? 'theme-ps' : 'theme-xbox';
  const sendButtonHint = isPS ? 'Options' : 'Menu';

  const handleCommit = () => {
    const textToSend = bufferText;
    setBufferText('');
    setIsComposing(false);
    composingRef.current = false;
    window.ltcApi.commitFocusShieldText(textToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setBufferText('');
      setIsComposing(false);
      composingRef.current = false;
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
      <div className="overlay-stage">
        {isFocusShield && (
          <div className={`focus-shield-bar ${themeClass} ${showBufferBar ? 'is-visible' : 'is-idle'}`}>
            <input
              ref={inputRef}
              type="text"
              className="focus-shield-input"
              value={bufferText}
              onChange={(e) => setBufferText(e.target.value)}
              onCompositionStart={() => {
                composingRef.current = true;
                setIsComposing(true);
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
                setIsComposing(false);
              }}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              tabIndex={-1}
              className="focus-shield-send"
              onClick={handleCommit}
              title={`按 ${sendButtonHint} 发送`}
            >
              {sendButtonHint}
            </button>
          </div>
        )}
        <RadialWheel state={state} />
      </div>
    </div>
  );
};
