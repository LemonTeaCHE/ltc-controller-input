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

function pointAlong(
  a: { x: number; y: number },
  b: { x: number; y: number },
  dist: number,
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const t = dist / len;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

function describeParallelGapSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number,
  gapPx: number,
  cornerRadius: number,
): string {
  const halfGap = gapPx / 2;
  const outerPad = Math.asin(Math.min(0.95, halfGap / outerR));
  const innerPad = Math.asin(Math.min(0.95, halfGap / innerR));

  const aOut1 = startAngle + outerPad;
  const aOut2 = endAngle - outerPad;
  const aIn1 = startAngle + innerPad;
  const aIn2 = endAngle - innerPad;

  if (aOut2 <= aOut1 || aIn2 <= aIn1) {
    return '';
  }

  const cr = Math.min(cornerRadius, (outerR - innerR) * 0.25);
  const dOut = cr / outerR;
  const dIn = cr / innerR;

  const oStart = polarToCartesian(cx, cy, outerR, aOut1);
  const oArcStart = polarToCartesian(cx, cy, outerR, aOut1 + dOut);
  const oArcEnd = polarToCartesian(cx, cy, outerR, aOut2 - dOut);
  const oEnd = polarToCartesian(cx, cy, outerR, aOut2);

  const iEnd = polarToCartesian(cx, cy, innerR, aIn2);
  const iArcEnd = polarToCartesian(cx, cy, innerR, aIn2 - dIn);
  const iArcStart = polarToCartesian(cx, cy, innerR, aIn1 + dIn);
  const iStart = polarToCartesian(cx, cy, innerR, aIn1);

  const oSideEnd = pointAlong(oEnd, iEnd, cr);
  const iSideEnd = pointAlong(iEnd, oEnd, cr);
  const iSideStart = pointAlong(iStart, oStart, cr);
  const oSideStart = pointAlong(oStart, iStart, cr);

  const largeArc = aOut2 - aOut1 > Math.PI ? 1 : 0;

  return [
    `M ${oArcStart.x.toFixed(3)} ${oArcStart.y.toFixed(3)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${oArcEnd.x.toFixed(3)} ${oArcEnd.y.toFixed(3)}`,
    `Q ${oEnd.x.toFixed(3)} ${oEnd.y.toFixed(3)} ${oSideEnd.x.toFixed(3)} ${oSideEnd.y.toFixed(3)}`,
    `L ${iSideEnd.x.toFixed(3)} ${iSideEnd.y.toFixed(3)}`,
    `Q ${iEnd.x.toFixed(3)} ${iEnd.y.toFixed(3)} ${iArcEnd.x.toFixed(3)} ${iArcEnd.y.toFixed(3)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${iArcStart.x.toFixed(3)} ${iArcStart.y.toFixed(3)}`,
    `Q ${iStart.x.toFixed(3)} ${iStart.y.toFixed(3)} ${iSideStart.x.toFixed(3)} ${iSideStart.y.toFixed(3)}`,
    `L ${oSideStart.x.toFixed(3)} ${oSideStart.y.toFixed(3)}`,
    `Q ${oStart.x.toFixed(3)} ${oStart.y.toFixed(3)} ${oArcStart.x.toFixed(3)} ${oArcStart.y.toFixed(3)}`,
    'Z',
  ].join(' ');
}

function describeArcPath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const p1 = polarToCartesian(cx, cy, r, startAngle);
  const p2 = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${p1.x.toFixed(3)} ${p1.y.toFixed(3)} A ${r} ${r} 0 ${largeArc} 1 ${p2.x.toFixed(3)} ${p2.y.toFixed(3)}`;
}

function computeSectorCentroidRadius(innerR: number, outerR: number, arcRad: number): number {
  const half = arcRad / 2;
  const sinc = half > 0.001 ? Math.sin(half) / half : 1;
  const r3 = Math.pow(outerR, 3) - Math.pow(innerR, 3);
  const r2 = Math.pow(outerR, 2) - Math.pow(innerR, 2);
  return (2 / 3) * sinc * (r3 / r2);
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
    const size = compactPreview ? 256 : 292;
    const cx = size / 2;
    const cy = size / 2;
    const gapPx = compactPreview ? 2.8 : 3.2;
    const discR = compactPreview ? 120 : 138;
    const outerR = discR - gapPx;
    const hubR = compactPreview ? 42 : 48;
    const innerR = hubR + gapPx;
    const cornerR = isPS ? 5 : 3.5;

    const arc = (Math.PI * 2) / totalSlots;
    const centroidR = computeSectorCentroidRadius(innerR, outerR, arc);

    const selectedSector: WheelSectorItem | null =
      state.selectedSlotIndex !== null && sectors[state.selectedSlotIndex]?.visible
        ? sectors[state.selectedSlotIndex]
        : null;

    const stickAngle = Math.atan2(state.stickY, state.stickX);
    const stickArcSpan = 0.42;

    return (
      <div className={`wheel-only-stage ${themeClass}`}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="wheel-svg">
          <defs>
            <filter id="psFocusHalo" x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#ffffff" floodOpacity="0.34" />
            </filter>
            <filter id="xbFocusHalo" x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#107c10" floodOpacity="0.52" />
            </filter>
          </defs>

          <circle
            cx={cx}
            cy={cy}
            r={discR}
            fill={isPS ? 'rgba(18, 18, 22, 0.92)' : 'rgba(22, 24, 24, 0.94)'}
            stroke={isPS ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.12)'}
            strokeWidth="1"
          />

          {sectors.map((sector, idx) => {
            if (!sector.visible) return null;
            const centerAngle = -Math.PI / 2 + idx * arc;
            const startA = centerAngle - arc / 2;
            const endA = centerAngle + arc / 2;
            const isSelected = state.selectedSlotIndex === idx;

            const pathD = describeParallelGapSector(
              cx,
              cy,
              innerR,
              outerR,
              startA,
              endA,
              gapPx,
              cornerR,
            );

            const pos = polarToCartesian(cx, cy, centroidR, centerAngle);

            const fill = isSelected
              ? isPS
                ? '#f4f4f6'
                : '#107c10'
              : isPS
                ? 'rgba(255, 255, 255, 0.052)'
                : 'rgba(255, 255, 255, 0.048)';

            const stroke = isSelected
              ? isPS
                ? '#ffffff'
                : '#4fd14f'
              : 'rgba(255, 255, 255, 0.075)';

            const mainTextColor = isSelected
              ? isPS
                ? '#111115'
                : '#ffffff'
              : '#f1f1f4';

            const hintColor = isSelected
              ? isPS
                ? '#52525b'
                : 'rgba(255, 255, 255, 0.85)'
              : 'rgba(255, 255, 255, 0.44)';

            const fontSize =
              sector.label.length >= 4 ? 13.5 : sector.label.length >= 3 ? 15.5 : 18;

            return (
              <g key={sector.id}>
                <path
                  d={pathD}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? 1.5 : 0.9}
                  filter={isSelected ? (isPS ? 'url(#psFocusHalo)' : 'url(#xbFocusHalo)') : undefined}
                />
                <text
                  x={pos.x}
                  y={sector.hint ? pos.y - 6.5 : pos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={mainTextColor}
                  fontSize={fontSize}
                  fontWeight={isSelected ? 700 : 500}
                  fontFamily="Segoe UI Variable, Segoe UI, Microsoft YaHei UI, sans-serif"
                >
                  {sector.label}
                </text>
                {sector.hint && (
                  <text
                    x={pos.x}
                    y={pos.y + 10.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={hintColor}
                    fontSize="9.5"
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
            r={hubR}
            fill={isPS ? '#121216' : '#161818'}
            stroke={
              isPS
                ? state.step === 'final'
                  ? '#0070d1'
                  : 'rgba(255, 255, 255, 0.14)'
                : state.step === 'final'
                  ? '#107c10'
                  : 'rgba(255, 255, 255, 0.12)'
            }
            strokeWidth="1.4"
          />

          {state.stickMagnitude > 0.16 && (
            <path
              d={describeArcPath(cx, cy, hubR - 3.5, stickAngle - stickArcSpan, stickAngle + stickArcSpan)}
              fill="none"
              stroke={isPS ? '#ffffff' : '#4fd14f'}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}

          <text
            x={cx}
            y={cy - 13}
            textAnchor="middle"
            dominantBaseline="central"
            fill="rgba(255, 255, 255, 0.52)"
            fontSize="10"
            fontWeight="600"
            letterSpacing="0.5"
          >
            {state.activeTrigger ? getTriggerLabel(state.activeTrigger, state.activeTheme) : ''}
          </text>

          <text
            x={cx}
            y={cy + 6}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize={selectedSector ? '17.5' : '14.5'}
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
        <div
          className={`dock-center-pill ${
            state.step === 'final' ? 'is-final' : state.subMode === 'symbol' ? 'is-symbol' : ''
          }`}
        >
          {stepLabel}
        </div>
        {renderShoulderKey('RT', 'pos-rt')}

        {renderShoulderKey('LB', 'pos-lb')}
        <div className="dock-center-spacer" />
        {renderShoulderKey('RB', 'pos-rb')}
      </div>

      <div className="dock-footer">
        <span className="dock-action">
          <ButtonGlyph button="A" theme={state.activeTheme} size={15} />
          <span>选定</span>
        </span>
        <span className="dock-action">
          <ButtonGlyph button="B" theme={state.activeTheme} size={15} />
          <span>{state.step === 'final' ? '撤回' : '退格'}</span>
        </span>
        <span className="dock-action">
          <ButtonGlyph button="X" theme={state.activeTheme} size={15} />
          <span>空格</span>
        </span>
        <span className="dock-action">
          <ButtonGlyph button="Y" theme={state.activeTheme} size={15} />
          <span>{state.subMode === 'pinyin' ? '标点' : '拼音'}</span>
        </span>
      </div>
    </div>
  );
};
