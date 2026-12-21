"use client";

import { useState, type FocusEvent, type MouseEvent } from "react";
import { compactDate, formatScore } from "@/lib/data";

/** A plotted point that can be tapped to temporarily reveal its score. */
interface TappablePoint {
  id: string;
  x: number;
  y: number;
  /** Score text shown on tap, e.g. "82 分" / "64.4%" / "1.28 分/分鐘". Score only, no name/date. */
  text: string;
  color: string;
}

/**
 * Pick the nearest point to a tap/click anywhere on the chart, so the
 * effective tap target is much larger than the small circle itself and
 * dense points still resolve to the closest one. Tapping far from every
 * point, or tapping the selected point again, clears the label.
 */
function handleChartTap(
  event: MouseEvent<SVGSVGElement>,
  candidates: TappablePoint[],
  width: number,
  height: number,
  selectedId: string | null,
  setSelectedId: (id: string | null) => void,
) {
  const rect = event.currentTarget.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = ((event.clientX - rect.left) / rect.width) * width;
  const y = ((event.clientY - rect.top) / rect.height) * height;
  let nearest: TappablePoint | null = null;
  let nearestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - x, candidate.y - y);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  if (!nearest || nearestDistance > 90 || nearest.id === selectedId) {
    setSelectedId(null);
    return;
  }
  setSelectedId(nearest.id);
}

/**
 * Reveal the score when a point receives keyboard focus (tabbing).
 * Mouse/touch clicks also focus the circle before the click event bubbles
 * to the chart's tap handler; selecting here too would make that handler
 * see the point as already selected and toggle it straight back off, so a
 * precise click on the circle center would never show the bubble. Only
 * keyboard-style focus (:focus-visible) selects here; pointer clicks are
 * handled solely by handleChartTap.
 */
function handlePointFocus(
  event: FocusEvent<SVGCircleElement>,
  id: string,
  setSelectedId: (id: string | null) => void,
) {
  let keyboardFocus = false;
  try {
    keyboardFocus = event.currentTarget.matches(":focus-visible");
  } catch {
    keyboardFocus = false;
  }
  if (keyboardFocus) setSelectedId(id);
}

/** Temporary score bubble above the tapped point, clamped inside the chart. */
function ScoreBubble({ point, width, height }: { point: TappablePoint; width: number; height: number }) {
  const bubbleWidth = Math.max(56, point.text.length * 12 + 24);
  const bubbleHeight = 36;
  const bubbleX = Math.min(Math.max(point.x - bubbleWidth / 2, 4), width - bubbleWidth - 4);
  let bubbleY = point.y - bubbleHeight - 16;
  if (bubbleY < 4) bubbleY = point.y + 16;
  bubbleY = Math.min(bubbleY, height - bubbleHeight - 4);
  return (
    <g pointerEvents="none">
      <rect x={bubbleX} y={bubbleY} width={bubbleWidth} height={bubbleHeight} rx={9} fill="#111827" opacity={0.92} />
      <text
        x={bubbleX + bubbleWidth / 2}
        y={bubbleY + bubbleHeight / 2 + 6}
        fill="#ffffff"
        fontFamily="var(--font-mono)"
        fontSize={17}
        fontWeight={700}
        textAnchor="middle"
      >
        {point.text}
      </text>
    </g>
  );
}

export interface TrendPoint {
  date: string;
  value: number;
  name?: string;
}

export function TrendChart({
  points,
  color = "var(--color-primary)",
  emptyMessage = "至少新增 1 筆有效資料後才會顯示圖表。",
  yAxisMin,
  yAxisMax,
  referenceLine,
  size = "default",
  valueSuffix = "",
  valueDecimals,
  axisValueSuffix,
}: {
  points: TrendPoint[];
  color?: string;
  emptyMessage?: string;
  yAxisMin?: number;
  yAxisMax?: number;
  referenceLine?: { value: number; label: string };
  size?: "default" | "large";
  valueSuffix?: string;
  /** Fixed decimal places for axis/tooltip values (e.g. 2 for 分/分鐘). Defaults to formatScore. */
  valueDecimals?: number;
  /** Suffix for Y-axis labels; defaults to valueSuffix. Pass "" when the unit is in the heading. */
  axisValueSuffix?: string;
}) {
  const formatValue = (value: number) =>
    valueDecimals !== undefined ? value.toFixed(valueDecimals) : formatScore(value);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (!points.length) {
    return (
      <div className="mobile-chart grid min-h-[320px] place-items-center border border-line bg-white p-5 text-center text-muted">
        {emptyMessage}
      </div>
    );
  }

  const width = 800;
  const height = size === "large" ? 380 : 320;
  const padding = { top: 30, right: 32, bottom: 52, left: 58 };
  const values = points.map((p) => p.value);
  const minValue = yAxisMin ?? Math.min(...values);
  const maxValue = yAxisMax ?? Math.max(...values);
  const range = maxValue - minValue || 1;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const plotted = points.map((point, index) => {
    const x = padding.left + (points.length === 1 ? innerWidth / 2 : (innerWidth * index) / (points.length - 1));
    const y = padding.top + innerHeight - ((point.value - minValue) / range) * innerHeight;
    return { x, y, point };
  });

  const gridSteps = [0, 1, 2, 3, 4];
  const dateLabelInterval = Math.max(1, Math.ceil(points.length / 8));
  const yFor = (value: number) => padding.top + innerHeight - ((value - minValue) / range) * innerHeight;
  const tappable: TappablePoint[] = plotted.map((p, index) => ({
    id: String(index),
    x: p.x,
    y: p.y,
    text: `${formatValue(p.point.value)}${valueSuffix || " 分"}`,
    color,
  }));
  const selected = tappable.find((p) => p.id === selectedId) ?? null;

  return (
    <div className={`mobile-chart trend-chart${size === "large" ? " trend-chart-large" : ""}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="成長曲線，點選任一點顯示分數"
        className="block h-auto w-full cursor-pointer"
        style={{ touchAction: "manipulation" }}
        onClick={(event) => handleChartTap(event, tappable, width, height, selectedId, setSelectedId)}
      >
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="var(--color-outline)" strokeWidth={1} />
        <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="var(--color-outline)" strokeWidth={1} />
        {gridSteps.map((step) => {
          const y = padding.top + innerHeight - (innerHeight * step) / 4;
          const value = minValue + (range * step) / 4;
          return (
            <g key={step}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="var(--color-chart-grid)" strokeWidth={1} />
              <text x={padding.left - 10} y={y + 5} fill="var(--color-muted)" fontFamily="var(--font-mono)" fontSize={size === "large" ? 13 : 12} textAnchor="end">
                {formatValue(value)}{axisValueSuffix ?? valueSuffix}
              </text>
            </g>
          );
        })}
        {referenceLine && referenceLine.value >= minValue && referenceLine.value <= maxValue && (
          <g>
            <line
              x1={padding.left}
              y1={yFor(referenceLine.value)}
              x2={width - padding.right}
              y2={yFor(referenceLine.value)}
              stroke="var(--color-outline)"
              strokeWidth={1.5}
              strokeDasharray="5 5"
            />
            <text x={width - padding.right - 4} y={yFor(referenceLine.value) - 7} fill="var(--color-muted)" fontFamily="var(--font-mono)" fontSize={12} textAnchor="end">
              {referenceLine.label}
            </text>
          </g>
        )}
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={plotted.map((p) => `${p.x},${p.y}`).join(" ")}
        />
        {plotted.map((p, index) => (
          <g key={index}>
            <circle cx={p.x} cy={p.y} r={24} fill="transparent" />
            <circle
              cx={p.x}
              cy={p.y}
              r={selectedId === String(index) ? 9 : size === "large" ? 7 : 5.5}
              fill={selectedId === String(index) ? color : "#ffffff"}
              stroke={color}
              strokeWidth={3}
              tabIndex={0}
              aria-label={tappable[index].text}
              onFocus={(event) => handlePointFocus(event, String(index), setSelectedId)}
            >
              <title>{tappable[index].text}</title>
            </circle>
            {(index % dateLabelInterval === 0 || index === points.length - 1) && (
              <text x={p.x} y={height - padding.bottom + 24} fill="var(--color-muted)" fontSize={12} textAnchor="middle">
                {compactDate(p.point.date)}
              </text>
            )}
          </g>
        ))}
        {selected && <ScoreBubble point={selected} width={width} height={height} />}
      </svg>
    </div>
  );
}

export interface MultiSeries {
  key: string;
  color: string;
  points: TrendPoint[];
  /** Human-readable series name, used in point tooltips/aria labels. */
  label?: string;
}

export interface ReferenceLine {
  value: number;
  label: string;
  color: string;
}

export function MultiTrendChart({
  series,
  emptyMessage = "目前沒有資料可顯示。",
  yAxisMin,
  yAxisMax,
  referenceLines = [],
  ariaLabel = "英文練習總分成長曲線與各類型最高成績",
  valueSuffix = " 分",
  alignByDate = false,
}: {
  series: MultiSeries[];
  emptyMessage?: string;
  /** Fixed Y axis lower bound (e.g. 0). Falls back to the data's min value when omitted. */
  yAxisMin?: number;
  /** Fixed Y axis upper bound (e.g. 80 for 妙妙卷, 28 for 克漏字). Falls back to the data's max value when omitted. */
  yAxisMax?: number;
  /** Reference lines used to compare the current best score for each practice type. */
  referenceLines?: ReferenceLine[];
  /** Accessible name for the chart. */
  ariaLabel?: string;
  /** Unit suffix shown in point tooltips (e.g. " 分"). */
  valueSuffix?: string;
  /**
   * Align X positions by calendar date shared across series, so points from
   * the same record/date line up vertically (e.g. 自然四科分數）. When false,
   * points are spread by their order in the combined timeline (legacy).
   */
  alignByDate?: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const allValues = series.flatMap((s) => s.points.map((p) => p.value));
  if (!allValues.length) {
    return (
      <div className="mobile-chart grid min-h-[320px] place-items-center border border-line bg-white p-5 text-center text-muted">
        {emptyMessage}
      </div>
    );
  }

  const width = 800;
  const height = 320;
  const padding = { top: 36, right: 28, bottom: 48, left: 58 };
  const minValue = Math.min(...allValues);
  const maxValue = Math.max(...allValues);
  const timeline = series
    .flatMap((s, seriesIndex) =>
      s.points.map((point, pointIndex) => ({ point, seriesIndex, pointIndex }))
    )
    .sort(
      (a, b) =>
        a.point.date.localeCompare(b.point.date) ||
        a.seriesIndex - b.seriesIndex ||
        a.pointIndex - b.pointIndex
    );
  const pointIndices = new Map(timeline.map(({ point }, index) => [point, index]));
  const axisMin = yAxisMin ?? minValue;
  const axisMax = yAxisMax ?? maxValue;
  const range = Math.max(axisMax - axisMin, 10);
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const uniqueDates = [...new Set(timeline.map(({ point }) => point.date))].sort();
  const dateIndices = new Map(uniqueDates.map((date, index) => [date, index]));
  const dateLabelInterval = Math.max(1, Math.ceil((alignByDate ? uniqueDates.length : timeline.length) / 8));
  const gridSteps = [0, 1, 2, 3, 4];
  const yFor = (value: number) => padding.top + innerHeight - ((value - axisMin) / range) * innerHeight;
  const xFor = (point: TrendPoint) => {
    if (alignByDate) {
      const index = dateIndices.get(point.date) ?? 0;
      const position = uniqueDates.length === 1 ? 0.5 : index / (uniqueDates.length - 1);
      return padding.left + innerWidth * position;
    }
    const index = pointIndices.get(point) ?? 0;
    const position = timeline.length === 1 ? 0.5 : index / (timeline.length - 1);
    return padding.left + innerWidth * position;
  };
  const xForDate = (date: string) => {
    const index = dateIndices.get(date) ?? 0;
    const position = uniqueDates.length === 1 ? 0.5 : index / (uniqueDates.length - 1);
    return padding.left + innerWidth * position;
  };
  const plottedSeries = series.map((s) => ({
    series: s,
    plotted: s.points.map((point, index) => ({
      x: xFor(point),
      y: yFor(point.value),
      point,
      id: `${s.key}-${index}`,
      text: `${formatScore(point.value)}${valueSuffix}`,
    })),
  }));
  const tappable: TappablePoint[] = plottedSeries.flatMap(({ series: s, plotted }) =>
    plotted.map((p) => ({ id: p.id, x: p.x, y: p.y, text: p.text, color: s.color })),
  );
  const selected = tappable.find((p) => p.id === selectedId) ?? null;
  return (
    <div className="mobile-chart border border-line bg-white">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${ariaLabel}，點選任一點顯示分數`}
        className="block h-auto w-full cursor-pointer"
        style={{ touchAction: "manipulation" }}
        onClick={(event) => handleChartTap(event, tappable, width, height, selectedId, setSelectedId)}
      >
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="var(--color-outline)" strokeWidth={1} />
        <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="var(--color-outline)" strokeWidth={1} />
        {gridSteps.map((step) => {
          const y = padding.top + innerHeight - (innerHeight * step) / 4;
          const value = axisMin + (range * step) / 4;
          return (
            <g key={step}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="var(--color-chart-grid)" strokeWidth={1} />
              <text x={padding.left - 10} y={y + 5} fill="var(--color-muted)" fontFamily="var(--font-mono)" fontSize={12} textAnchor="end">
                {formatScore(value)}
              </text>
            </g>
          );
        })}
        {referenceLines.map((line, index) => (
          <g key={`${line.label}-${line.value}`}>
            <line
              x1={padding.left}
              y1={yFor(line.value)}
              x2={width - padding.right}
              y2={yFor(line.value)}
              stroke={line.color}
              strokeWidth={1.5}
              strokeDasharray="2 4"
            />
            <text
              x={index === 0 ? padding.left + 5 : width - padding.right - 5}
              y={yFor(line.value) - 8}
              fill={line.color}
              fontSize={12}
              fontWeight={700}
              textAnchor={index === 0 ? "start" : "end"}
            >
              {line.label}
            </text>
          </g>
        ))}
        {plottedSeries.map(({ series: s, plotted }) => {
          if (!plotted.length) return null;
          return (
            <g key={s.key}>
              {plotted.length > 1 && (
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={plotted.map((p) => `${p.x},${p.y}`).join(" ")}
                />
              )}
              {plotted.map((p) => (
                <g key={p.id}>
                  <circle cx={p.x} cy={p.y} r={24} fill="transparent" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={selectedId === p.id ? 9 : 5.5}
                    fill={selectedId === p.id ? s.color : "#ffffff"}
                    stroke={s.color}
                    strokeWidth={3}
                    tabIndex={0}
                    aria-label={p.text}
                    onFocus={(event) => handlePointFocus(event, p.id, setSelectedId)}
                  >
                    <title>{p.text}</title>
                  </circle>
                  {!alignByDate && (pointIndices.get(p.point) ?? 0) % dateLabelInterval === 0 && (
                    <text x={p.x} y={height - padding.bottom + 22} fill="var(--color-muted)" fontSize={12} textAnchor="middle">
                      {compactDate(p.point.date)}
                    </text>
                  )}
                </g>
              ))}
            </g>
          );
        })}
        {alignByDate &&
          uniqueDates.map((date, index) =>
            index % dateLabelInterval === 0 || index === uniqueDates.length - 1 ? (
              <text key={date} x={xForDate(date)} y={height - padding.bottom + 22} fill="var(--color-muted)" fontSize={12} textAnchor="middle">
                {compactDate(date)}
              </text>
            ) : null,
          )}
        {selected && <ScoreBubble point={selected} width={width} height={height} />}
      </svg>
    </div>
  );
}
