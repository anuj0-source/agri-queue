import { useState } from 'react';

function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function TrendAreaChart({
  labels,
  currentSeries,
  previousSeries,
}: {
  labels: string[];
  currentSeries: number[];
  previousSeries: number[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 540;
  const height = 195;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const maxVal = Math.max(10, ...currentSeries, ...previousSeries) * 1.18;

  const toPoints = (series: number[]) =>
    series.map((v, i) => {
      const x =
        padLeft +
        (i * (width - padLeft - padRight)) / Math.max(1, series.length - 1);
      const y =
        height - padBottom - (v / maxVal) * (height - padTop - padBottom);
      return { x, y, v };
    });

  const currPts = toPoints(currentSeries);
  const prevPts = toPoints(previousSeries);
  const currLine = smoothPath(currPts);
  const prevLine = smoothPath(prevPts);
  const areaPath =
    currPts.length > 0
      ? `${currLine} L ${currPts[currPts.length - 1].x.toFixed(1)} ${
          height - padBottom
        } L ${currPts[0].x.toFixed(1)} ${height - padBottom} Z`
      : '';

  return (
    <div className="w-full relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
        <defs>
          <linearGradient id="trendAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = height - padBottom - frac * (height - padTop - padBottom);
          const tickVal = Math.round(frac * maxVal);
          return (
            <g key={frac}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray={frac === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[9px] font-medium"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#trendAreaFill)" />
        <path
          d={prevLine}
          fill="none"
          stroke="#93C5FD"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <path
          d={currLine}
          fill="none"
          stroke="#1D4ED8"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {currPts.map((p, i) => {
          const isHovered = hoveredIdx === i;
          return (
            <g
              key={i}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <line
                  x1={p.x}
                  x2={p.x}
                  y1={padTop}
                  y2={height - padBottom}
                  stroke="#BFDBFE"
                  strokeWidth="1.5"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 5.5 : 3.8}
                fill="#1D4ED8"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 text-[9px] font-semibold"
              >
                {labels[i]}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && currPts[hoveredIdx] && (
        <div className="mt-1 flex items-center justify-between rounded-lg bg-[#F4F8FF] border border-[#DCE6F5] px-3 py-1.5 text-[11px]">
          <span className="font-bold text-[#0B2A6B]">{labels[hoveredIdx]}</span>
          <span className="text-slate-600">
            Active: <strong className="text-blue-700">{currentSeries[hoveredIdx]}</strong> • Permitted:{' '}
            <strong className="text-slate-900">{previousSeries[hoveredIdx]}</strong>
          </span>
        </div>
      )}
    </div>
  );
}

const DONUT_COLORS = ['#1D4ED8', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1'];

export function DonutBreakdownChart({
  items,
}: {
  items: Array<{ label: string; value: number }>;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = Math.max(
    1,
    items.reduce((acc, it) => acc + it.value, 0)
  );
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const segments = items.reduce<
    Array<{ label: string; value: number; dash: number; offset: number; color: string }>
  >((acc, item, idx) => {
    const pct = item.value / total;
    const prevSum = acc.reduce((sum, seg) => sum + seg.value / total, 0);
    acc.push({
      label: item.label,
      value: item.value,
      dash: Math.max(0, pct * circumference - 2),
      offset: -prevSum * circumference,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#EEF4FB" strokeWidth="20" />
          {segments.map((seg, idx) => (
            <circle
              key={seg.label}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={hovered === idx ? '23' : '19'}
              strokeDasharray={`${seg.dash} ${circumference}`}
              strokeDashoffset={seg.offset}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="transition-all cursor-pointer"
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-lg font-extrabold text-slate-900 tabular-nums">
            {hovered !== null ? items[hovered]?.value : total}
          </span>
          <span className="text-[10px] font-semibold text-slate-500 max-w-[68px] truncate">
            {hovered !== null ? items[hovered]?.label : 'Total'}
          </span>
        </div>
      </div>

      <div className="flex-1 min-w-[140px] space-y-2">
        {items.map((item, idx) => {
          const pct = Math.round((item.value / total) * 100);
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between text-xs rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                hovered === idx ? 'bg-[#F4F8FF]' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                />
                <span className="font-medium text-slate-700 truncate max-w-[130px]">{item.label}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums">{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GroupedBarChart({
  items,
}: {
  items: Array<{ label: string; approved: number; enrolled: number }>;
}) {
  const maxVal = Math.max(1, ...items.flatMap((i) => [i.approved, i.enrolled]));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-4 text-[11px] font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-200" /> Permitted Seats
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-blue-700 to-sky-500" /> Active Enrolled
        </span>
      </div>

      <div className="relative rounded-xl bg-[#F8FBFF] border border-[#E6EEF9] p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 items-end h-44 pt-4">
          {items.map((item) => {
            const appH = Math.max(12, Math.round((item.approved / maxVal) * 124));
            const enrH = Math.max(8, Math.round((item.enrolled / maxVal) * 124));
            const isExcess = item.enrolled > item.approved;
            return (
              <div key={item.label} className="flex flex-col items-center gap-2">
                <div className="flex items-end gap-1.5 h-32">
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] font-semibold text-slate-500 mb-1 tabular-nums">
                      {item.approved}
                    </span>
                    <div
                      className="w-7 rounded-t-md bg-sky-200 transition-all"
                      style={{ height: `${appH}px` }}
                    />
                  </div>
                  <div className="flex flex-col items-center">
                    <span
                      className={`text-[10px] font-bold mb-1 tabular-nums ${
                        isExcess ? 'text-red-600' : 'text-blue-700'
                      }`}
                    >
                      {item.enrolled}
                    </span>
                    <div
                      className={`w-7 rounded-t-md transition-all ${
                        isExcess
                          ? 'bg-gradient-to-t from-red-600 to-rose-400'
                          : 'bg-gradient-to-t from-blue-700 to-sky-500'
                      }`}
                      style={{ height: `${enrH}px` }}
                    />
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-slate-700 text-center truncate w-full">
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function QualityGauge({
  score,
  rating,
}: {
  score: number;
  rating: string;
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dash = (Math.min(100, Math.max(0, score)) / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <defs>
            <linearGradient id="qualityGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={score >= 85 ? '#10B981' : score >= 65 ? '#F59E0B' : '#EF4444'} />
              <stop offset="100%" stopColor={score >= 85 ? '#06B6D4' : score >= 65 ? '#FBBF24' : '#F43F5E'} />
            </linearGradient>
          </defs>
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="13" />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="url(#qualityGrad)"
            strokeWidth="13"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold text-slate-900 tabular-nums">{score}%</span>
          <span className="mt-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
            {rating}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ForecastChart({
  points,
}: {
  points: Array<{
    academic_year: string;
    is_predicted: boolean;
    enrolments: number;
    lower_bound: number;
    upper_bound: number;
  }>;
}) {
  if (points.length === 0) return null;
  const width = 540;
  const height = 200;
  const padLeft = 38;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 28;
  const maxVal = Math.max(10, ...points.map((p) => p.upper_bound)) * 1.15;

  const coords = points.map((p, i) => {
    const x = padLeft + (i * (width - padLeft - padRight)) / Math.max(1, points.length - 1);
    const y = height - padBottom - (p.enrolments / maxVal) * (height - padTop - padBottom);
    const yLow = height - padBottom - (p.lower_bound / maxVal) * (height - padTop - padBottom);
    const yHigh = height - padBottom - (p.upper_bound / maxVal) * (height - padTop - padBottom);
    return { ...p, x, y, yLow, yHigh };
  });

  const actualCoords = coords.filter((c) => !c.is_predicted);
  const predictedCoords = coords.filter((c) => c.is_predicted);
  const bridge =
    actualCoords.length > 0 && predictedCoords.length > 0
      ? [actualCoords[actualCoords.length - 1], ...predictedCoords]
      : predictedCoords;

  const toLine = (arr: typeof coords) =>
    arr.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const bandPolygon =
    bridge.length >= 2
      ? [
          ...bridge.map((p) => `${p.x.toFixed(1)},${p.yHigh.toFixed(1)}`),
          ...[...bridge].reverse().map((p) => `${p.x.toFixed(1)},${p.yLow.toFixed(1)}`),
        ].join(' ')
      : '';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] font-semibold">
        <span className="inline-flex items-center gap-1.5 text-blue-700">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Actual Historical
        </span>
        <span className="inline-flex items-center gap-1.5 text-teal-700">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-teal-600 bg-white" /> Predicted Forecast
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-500">
          <span className="h-2.5 w-4 rounded bg-teal-100 border border-teal-200" /> Uncertainty Band
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = height - padBottom - frac * (height - padTop - padBottom);
          return (
            <g key={frac}>
              <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text x={padLeft - 8} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px]">
                {Math.round(frac * maxVal)}
              </text>
            </g>
          );
        })}

        {bandPolygon && <polygon points={bandPolygon} fill="#99F6E4" opacity="0.45" />}

        {actualCoords.length > 0 && (
          <path d={toLine(actualCoords)} fill="none" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" />
        )}
        {bridge.length > 1 && (
          <path
            d={toLine(bridge)}
            fill="none"
            stroke="#0D9488"
            strokeWidth="2.6"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
        )}

        {coords.map((p) => (
          <g key={p.academic_year}>
            <circle
              cx={p.x}
              cy={p.y}
              r="4.5"
              fill={p.is_predicted ? '#FFFFFF' : '#1D4ED8'}
              stroke={p.is_predicted ? '#0D9488' : '#FFFFFF'}
              strokeWidth="2.2"
            />
            <text x={p.x} y={p.y - 9} textAnchor="middle" className="fill-slate-700 text-[9px] font-bold">
              {p.enrolments}
            </text>
            <text x={p.x} y={height - 6} textAnchor="middle" className="fill-slate-500 text-[9px] font-semibold">
              {p.academic_year}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function HorizontalBarList({
  items,
  maxValue,
}: {
  items: Array<{ label: string; value: number; sub?: string; colorClass?: string }>;
  maxValue?: number;
}) {
  const max = maxValue ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.min(100, Math.round((item.value / Math.max(1, max)) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 truncate pr-2">{item.label}</span>
              <span className="font-bold text-slate-900 tabular-nums shrink-0">
                {item.value}
                {item.sub ? <span className="text-slate-400 font-medium ml-1">{item.sub}</span> : null}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  item.colorClass || 'bg-gradient-to-r from-blue-600 to-sky-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StackedRatioBar({
  segments,
}: {
  segments: Array<{ label: string; value: number; colorClass: string; dotClass: string }>;
}) {
  const total = Math.max(
    1,
    segments.reduce((sum, s) => sum + s.value, 0)
  );
  return (
    <div className="space-y-2.5">
      <div className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
        {segments.map((seg) => {
          if (seg.value <= 0) return null;
          const pct = (seg.value / total) * 100;
          return (
            <div
              key={seg.label}
              className={`h-full ${seg.colorClass} transition-all`}
              style={{ width: `${pct}%` }}
              title={`${seg.label}: ${seg.value}`}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        {segments.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
            <span>{seg.label}:</span>
            <strong className="text-slate-900 tabular-nums">{seg.value}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export function MiniScoreRing({ score }: { score: number }) {
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const dash = (Math.min(100, Math.max(0, score)) / 100) * circumference;
  const stroke = score >= 85 ? '#10B981' : score >= 65 ? '#F59E0B' : '#EF4444';

  return (
    <div className="inline-flex items-center gap-2">
      <svg viewBox="0 0 36 36" className="h-8 w-8 -rotate-90 shrink-0">
        <circle cx="18" cy="18" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="4" />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <span className="font-mono font-extrabold text-slate-900 tabular-nums">{score}%</span>
    </div>
  );
}
