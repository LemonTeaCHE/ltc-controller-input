import React from 'react';
import { ActiveTheme, ControllerButtonName, WheelTrigger } from '@shared/types';

interface ButtonGlyphProps {
  button: ControllerButtonName;
  theme: ActiveTheme;
  size?: number;
}

export function getTriggerLabel(trigger: WheelTrigger, theme: ActiveTheme): string {
  if (theme === 'playstation') {
    const map: Record<WheelTrigger, string> = { LB: 'L1', LT: 'L2', RB: 'R1', RT: 'R2' };
    return map[trigger];
  }
  return trigger;
}

export function getButtonTextName(button: ControllerButtonName, theme: ActiveTheme): string {
  if (theme === 'playstation') {
    const ps: Record<ControllerButtonName, string> = {
      A: '✕',
      B: '○',
      X: '□',
      Y: '△',
      LB: 'L1',
      RB: 'R1',
      LT: 'L2',
      RT: 'R2',
      LS: 'L3',
      RS: 'R3',
      DPAD_UP: '↑',
      DPAD_DOWN: '↓',
      DPAD_LEFT: '←',
      DPAD_RIGHT: '→',
      VIEW: 'Create',
      MENU: 'Options',
      TOUCHPAD: 'Pad',
    };
    return ps[button];
  }
  const xb: Record<ControllerButtonName, string> = {
    A: 'A',
    B: 'B',
    X: 'X',
    Y: 'Y',
    LB: 'LB',
    RB: 'RB',
    LT: 'LT',
    RT: 'RT',
    LS: 'L3',
    RS: 'R3',
    DPAD_UP: '↑',
    DPAD_DOWN: '↓',
    DPAD_LEFT: '←',
    DPAD_RIGHT: '→',
    VIEW: 'View',
    MENU: 'Menu',
    TOUCHPAD: 'Pad',
  };
  return xb[button];
}

export const ButtonGlyph: React.FC<ButtonGlyphProps> = ({ button, theme, size = 18 }) => {
  if (theme === 'playstation') {
    if (button === 'A') {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className="glyph-svg">
          <circle cx="12" cy="12" r="10.2" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.68)" strokeWidth="1.25" />
          <path d="M8.5 8.5L15.5 15.5M15.5 8.5L8.5 15.5" stroke="#f4f4f6" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    }
    if (button === 'B') {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className="glyph-svg">
          <circle cx="12" cy="12" r="10.2" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.68)" strokeWidth="1.25" />
          <circle cx="12" cy="12" r="4.6" fill="none" stroke="#f4f4f6" strokeWidth="1.8" />
        </svg>
      );
    }
    if (button === 'X') {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className="glyph-svg">
          <circle cx="12" cy="12" r="10.2" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.68)" strokeWidth="1.25" />
          <rect x="8" y="8" width="8" height="8" rx="0.8" fill="none" stroke="#f4f4f6" strokeWidth="1.8" />
        </svg>
      );
    }
    if (button === 'Y') {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className="glyph-svg">
          <circle cx="12" cy="12" r="10.2" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.68)" strokeWidth="1.25" />
          <polygon points="12,7.2 16.6,15.3 7.4,15.3" fill="none" stroke="#f4f4f6" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    }
    return <span className="glyph-pill glyph-pill-ps">{getButtonTextName(button, 'playstation')}</span>;
  }

  const xboxFaceColors: Partial<Record<ControllerButtonName, { bg: string; fg: string }>> = {
    A: { bg: '#107c10', fg: '#ffffff' },
    B: { bg: '#c42b1c', fg: '#ffffff' },
    X: { bg: '#0067c0', fg: '#ffffff' },
    Y: { bg: '#c18a00', fg: '#111111' },
  };
  const face = xboxFaceColors[button];
  if (face) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className="glyph-svg">
        <circle cx="12" cy="12" r="10.2" fill={face.bg} />
        <text
          x="12"
          y="15.8"
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="700"
          fill={face.fg}
          fontFamily="Segoe UI Variable, Segoe UI, sans-serif"
        >
          {button}
        </text>
      </svg>
    );
  }

  return <span className="glyph-pill glyph-pill-xbox">{getButtonTextName(button, 'xbox')}</span>;
};
