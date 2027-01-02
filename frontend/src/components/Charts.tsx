import { useState } from 'react';

const DONUT_COLORS = ['#1c6758', '#d39a60', '#438876', '#d5a254', '#668d9d'];

export function DonutBreakdownChart({
  items,
}: {
  items: Array<{ label: string; value: number }>;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = items.reduce((acc, it) => acc + it.value, 0);
  const fraction = (value: number) => total > 0 ? value / total : 0;
  const selected = hovered === null ? undefined : items[hovered];
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const segments = items.reduce<
    Array<{ label: string; value: number; dash: number; offset: number; color: string }>
  >((acc, item, idx) => {
    const pct = fraction(item.value);
    const prevSum = acc.reduce((sum, seg) => sum + fraction(seg.value), 0);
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
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#f2f5f2" strokeWidth="20" />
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
            {selected?.value ?? total}
          </span>
          <span className="text-[10px] font-semibold text-slate-500 max-w-[68px] truncate">
            {selected?.label ?? 'Total'}
          </span>
        </div>
      </div>

      <div className="flex-1 min-w-[140px] space-y-2">
        {items.map((item, idx) => {
          const pct = Math.round(fraction(item.value) * 100);
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between text-xs rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                hovered === idx ? 'bg-[#f5f8f5]' : ''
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
              <stop offset="0%" stopColor={score >= 85 ? '#438876' : score >= 65 ? '#d5a254' : '#EF4444'} />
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
                  item.colorClass || 'bg-blue-600'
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
  const stroke = score >= 85 ? '#438876' : score >= 65 ? '#d5a254' : '#EF4444';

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
