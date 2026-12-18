'use client';

import React, { useState } from 'react';
import type { ChartBucketPoint } from '@/modules/iot/service';

interface Props {
  buckets: ChartBucketPoint[];
  limits: {
    criticalMin: number | null;
    criticalMax: number | null;
    warningMin: number | null;
    warningMax: number | null;
    unit: string;
  } | null;
  title?: string;
}

export default function TimeSeriesChart({ buckets, limits, title }: Props) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (buckets.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
        Tanlangan oraliqda o‘lchov nuqtalari topilmadi
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const padL = 52;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = buckets.flatMap((b) => [b.minVal, b.maxVal, b.avgVal]);
  if (limits?.criticalMin != null) allVals.push(limits.criticalMin);
  if (limits?.criticalMax != null) allVals.push(limits.criticalMax);

  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = Math.max(rawMax - rawMin, 1);
  const yMin = rawMin - span * 0.12;
  const yMax = rawMax + span * 0.12;

  const xAt = (i: number) =>
    buckets.length === 1 ? padL + plotW / 2 : padL + (i / (buckets.length - 1)) * plotW;
  const yAt = (v: number) => padT + ((yMax - v) / (yMax - yMin)) * plotH;

  const avgPath = buckets
    .map((b, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(b.avgVal).toFixed(1)}`)
    .join(' ');

  // Shaded min-max envelope polygon
  const topEdge = buckets.map((b, i) => `${xAt(i).toFixed(1)},${yAt(b.maxVal).toFixed(1)}`);
  const botEdge = [...buckets]
    .reverse()
    .map((b, revI) => {
      const i = buckets.length - 1 - revI;
      return `${xAt(i).toFixed(1)},${yAt(b.minVal).toFixed(1)}`;
    });
  const bandPoints = [...topEdge, ...botEdge].join(' ');

  const hovered = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + (yMax - yMin) * t);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      {title && <div className="mb-2 text-sm font-semibold text-slate-800">{title}</div>}
      <div className="relative overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-64 w-full min-w-[520px]">
          {/* Horizontal grid & Y axis labels */}
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={idx}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="currentColor" className="text-slate-200 dark:text-zinc-700" strokeOpacity={0.6} strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="currentColor" className="text-slate-500">
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Critical limit lines */}
          {limits?.criticalMax != null && (
            <g>
              <line
                x1={padL}
                y1={yAt(limits.criticalMax)}
                x2={width - padR}
                y2={yAt(limits.criticalMax)}
                stroke="#dc2626"
                strokeDasharray="6 4"
                strokeWidth={1.5}
              />
              <text x={width - padR - 4} y={yAt(limits.criticalMax) - 4} textAnchor="end" fontSize={10} fill="#dc2626">
                Max limit: {limits.criticalMax} {limits.unit}
              </text>
            </g>
          )}
          {limits?.criticalMin != null && (
            <g>
              <line
                x1={padL}
                y1={yAt(limits.criticalMin)}
                x2={width - padR}
                y2={yAt(limits.criticalMin)}
                stroke="#dc2626"
                strokeDasharray="6 4"
                strokeWidth={1.5}
              />
              <text x={width - padR - 4} y={yAt(limits.criticalMin) + 12} textAnchor="end" fontSize={10} fill="#dc2626">
                Min limit: {limits.criticalMin} {limits.unit}
              </text>
            </g>
          )}

          {/* Min-Max Envelope */}
          {buckets.length > 1 && <polygon points={bandPoints} fill="#bfdbfe" opacity={0.35} />}

          {/* Average Line */}
          <path d={avgPath} fill="none" stroke="#3b82f6" strokeWidth={2.4} />

          {/* Critical Spike Markers & Interactive Points */}
          {buckets.map((b, i) => {
            const cx = xAt(i);
            const cy = yAt(b.avgVal);
            const hasCrit = b.criticalCount > 0;
            const hasWarn = b.warningCount > 0;
            return (
              <g key={b.bucketTime}>
                {hasCrit && (
                  <circle
                    cx={cx}
                    cy={yAt(b.minVal)}
                    r={5.5}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
                {!hasCrit && hasWarn && (
                  <circle cx={cx} cy={cy} r={4} fill="#d97706" stroke="#ffffff" strokeWidth={1} />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={8}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}

          {/* X Axis Start / Mid / End labels */}
          {[0, Math.floor(buckets.length / 2), buckets.length - 1]
            .filter((v, idx, arr) => arr.indexOf(v) === idx)
            .map((i) => (
              <text
                key={i}
                x={xAt(i)}
                y={height - 10}
                textAnchor="middle"
                fontSize={10}
                fill="#64748b"
              >
                {new Date(buckets[i].bucketTime).toLocaleTimeString('uz-UZ', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </text>
            ))}
        </svg>

        {hovered && (
          <div className="mt-2 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <span>
              <strong>Vaqt:</strong> {new Date(hovered.bucketTime).toLocaleString('uz-UZ')}
            </span>
            <span>
              <strong>O‘rtacha:</strong> {hovered.avgVal} {limits?.unit}
            </span>
            <span>
              <strong>Min / Max:</strong> {hovered.minVal} .. {hovered.maxVal} {limits?.unit}
            </span>
            <span>
              <strong>Nuqtalar:</strong> {hovered.sampleCount} ta
            </span>
            {hovered.criticalCount > 0 && (
              <span className="font-semibold text-rose-700">
                Kritik og‘ishlar: {hovered.criticalCount} ta
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
