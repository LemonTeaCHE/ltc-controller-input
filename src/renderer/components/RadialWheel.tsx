import React from 'react';
import { OverlayViewState, WheelSectorItem, WheelTrigger } from '@shared/types';
import { ButtonGlyph, getTriggerLabel } from './ControllerGlyphs';

interface RadialWheelProps {
  state: OverlayViewState;
  compactPreview?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, endAngle);
  const p3 = polarToCartesian(cx, cy, innerR, endAngle);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const RadialWheel: React.FC<RadialWheelProps> = ({ state, compactPreview = false }) => {
  const isPS = state.activeTheme === 'playstation';
  const themeClass = isPS ? 'theme-ps' : 'theme-xbox';

  const sectors = state.sectors;
  const totalSlots = sectors.length;
  const wheelOpen = state.activeTrigger !== null && totalSlots > 0;

  const hintMap = new Map(state.triggerHints.map((h) => [h.trigger, h]));
  const getHint = (t: WheelTrigger) => hintMap.get(t);

  const stepLabel =
    state.subMode === 'symbol'
      ? '标点'
      : state.step === 'initial'
        ? '声母'
        : `${state.pendingInitialLabel ?? ''}_`;

  if (wheelOpen) {
    const size = compactPreview ? 248 : 284;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = compactPreview ? 114 : 132;
    const innerR = compactPreview ? 44 : 50;
    const labelR = (outerR + innerR) / 2;

    const selectedSector: WheelSectorItem | null =
      state.selectedSlotIndex !== null && sectors[state.selectedSlotIndex]?.visible
        ? sectors[state.selectedSlotIndex]
        : null;

    const stickPointerLen = Math.min(innerR - 9, state.stickMagnitude * (innerR - 7));
    const stickAngle = Math.atan2(state.stickY, state.stickX);
    const stickTip = polarToCartesian(cx, cy, stickPointerLen, stickAngle);

    return (
      <div className={`wheel-only-stage ${themeClass}`}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="wheel-svg">
          <defs>
            <filter id="psFocusHalo" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#ffffff" floodOpacity="0.38" />
            </filter>
            <filter id="xbFocusHalo" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#107c10" floodOpacity="0.55" />
            </filter>
          </defs>

          <circle
            cx={cx}
            cy={cy}
            r={outerR + 2}
            fill={isPS ? 'rgba(18, 18, 22, 0.91)' : 'rgba(24, 26, 26, 0.93)'}
            stroke={isPS ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.12)'}
            strokeWidth="1.2"
          />

          {sectors.map((sector, idx) => {
            if (!sector.visible) return null;
            const arc = (Math.PI * 2) / totalSlots;
            const centerAngle = -Math.PI / 2 + idx * arc;
            const gap = totalSlots <= 4 ? 0.036 : 0.022;
            const startA = centerAngle - arc / 2 + gap;
            const endA = centerAngle + arc / 2 - gap;
            const isSelected = state.selectedSlotIndex === idx;

            const pathD = describeAnnularSector(
              cx,
              cy,
              innerR + 4,
              isSelected ? outerR - 2 : outerR - 5,
              startA,
              endA,
            );
            const textPos = polarToCartesian(cx, cy, labelR + (isSelected ? 1 : 0), centerAngle);

            const fill = isSelected
              ? isPS
                ? '#f4f4f6'
                : '#107c10'
              : isPS
                ? 'rgba(255, 255, 255, 0.055)'
                : 'rgba(255, 255, 255, 0.05)';

            const stroke = isSelected
              ? isPS
                ? '#ffffff'
                : '#52d152'
              : 'rgba(255, 255, 255, 0.08)';

            const mainTextColor = isSelected
              ? isPS
                ? '#111115'
                : '#ffffff'
              : '#f1f1f4';

            const hintColor = isSelected
              ? isPS
                ? '#52525b'
                : 'rgba(255, 255, 255, 0.85)'
              : 'rgba(255, 255, 255, 0.45)';

            return (
              <g key={sector.id}>
                <path
                  d={pathD}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? 1.8 : 0.9}
                  filter={isSelected ? (isPS ? 'url(#psFocusHalo)' : 'url(#xbFocusHalo)') : undefined}
                />
                <text
                  x={textPos.x}
                  y={textPos.y + (sector.hint ? -2 : 5)}
                  textAnchor="middle"
                  fill={mainTextColor}
                  fontSize={sector.label.length >= 4 ? 14 : sector.label.length >= 3 ? 16 : 18.5}
                  fontWeight={isSelected ? 700 : 500}
                  fontFamily="Segoe UI Variable, Segoe UI, Microsoft YaHei UI, sans-serif"
                >
                  {sector.label}
                </text>
                {sector.hint && (
                  <text
                    x={textPos.x}
                    y={textPos.y + 13}
                    textAnchor="middle"
                    fill={hintColor}
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="Consolas, monospace"
                  >
                    {sector.hint}
                  </text>
                )}
              </g>
            );
          })}

          <circle
            cx={cx}
            cy={cy}
            r={innerR}
            fill={isPS ? '#121216' : '#161818'}
            stroke={
              isPS
                ? state.step === 'final'
                  ? '#0070d1'
                  : 'rgba(255, 255, 255, 0.16)'
                : state.step === 'final'
                  ? '#107c10'
                  : 'rgba(255, 255, 255, 0.14)'
            }
            strokeWidth="1.6"
          />

          {state.stickMagnitude > 0.15 && (
            <circle
              cx={stickTip.x}
              cy={stickTip.y}
              r="3"
              fill={isPS ? '#ffffff' : '#52d152'}
              opacity="0.8"
            />
          )}

          <text
            x={cx}
            y={cy - 13}
            textAnchor="middle"
            fill="rgba(255, 255, 255, 0.55)"
            fontSize="10.5"
            fontWeight="600"
            letterSpacing="0.4"
          >
            {state.activeTrigger ? getTriggerLabel(state.activeTrigger, state.activeTheme) : ''}
          </text>

          <text
            x={cx}
            y={cy + 9}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={selectedSector ? '18' : '15'}
            fontWeight="700"
            fontFamily="Segoe UI Variable, Segoe UI, Microsoft YaHei UI, sans-serif"
          >
            {selectedSector
              ? state.subMode === 'pinyin' &&
                state.step === 'final' &&
                state.pendingInitial &&
                state.pendingInitial !== 'zero'
                ? `${state.pendingInitialLabel}${selectedSector.label}`
                : selectedSector.label
              : stepLabel}
          </text>
        </svg>
      </div>
    );
  }

  const renderShoulderKey = (trigger: WheelTrigger, positionClass: string) => {
    const info = getHint(trigger);
    const empty = !info || info.availableCount === 0;
    return (
      <div className={`shoulder-key ${positionClass} ${empty ? 'is-empty' : ''}`}>
        <span className="shoulder-badge">{getTriggerLabel(trigger, state.activeTheme)}</span>
        <span className="shoulder-title">{info?.title ?? ''}</span>
      </div>
    );
  };

  return (
    <div className={`compact-dock ${themeClass}`}>
      <div className="shoulder-layout">
        {renderShoulderKey('LT', 'pos-lt')}
        <div className={`dock-center-pill ${state.step === 'final' ? 'is-final' : state.subMode === 'symbol' ? 'is-symbol' : ''}`}>
          {stepLabel}
        </div>
        {renderShoulderKey('RT', 'pos-rt')}

        {renderShoulderKey('LB', 'pos-lb')}
        <div className="dock-center-spacer" />
        {renderShoulderKey('RB', 'pos-rb')}
      </div>

      <div className="dock-footer">
        <span className="dock-action">
          <ButtonGlyph button="A" theme={state.activeTheme} size={15} /> 选定
        </span>
        <span className="dock-action">
          <ButtonGlyph button="B" theme={state.activeTheme} size={15} /> {state.step === 'final' ? '撤回' : '退格'}
        </span>
        <span className="dock-action">
          <ButtonGlyph button="X" theme={state.activeTheme} size={15} /> 空格
        </span>
        <span className="dock-action">
          <ButtonGlyph button="Y" theme={state.activeTheme} size={15} /> {state.subMode === 'pinyin' ? '标点' : '拼音'}
        </span>
      </div>
    </div>
  );
};
