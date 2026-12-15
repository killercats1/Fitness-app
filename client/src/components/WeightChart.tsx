import { useMemo, useRef, useState } from "react";
import type { Units } from "../types";
import { prettyDate } from "../api";
import { fmtWeight, weightValue } from "../units";

interface Point {
  date: string;
  weight_kg: number;
}

const W = 640;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 44 };

/**
 * Single-series weight trend line with an optional dashed goal reference line,
 * a crosshair + tooltip on hover, and a table fallback for screen readers.
 */
export default function WeightChart({ points, goalKg, units }: { points: Point[]; goalKg?: number; units: Units }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (points.length === 0) return null;
    const times = points.map((p) => new Date(`${p.date}T12:00:00`).getTime());
    const values = points.map((p) => weightValue(p.weight_kg, units));
    // No goal line when goalKg is omitted (teens track weight without chasing a number).
    const goal = goalKg === undefined ? null : weightValue(goalKg, units);
    const range = goal === null ? values : [...values, goal];
    let lo = Math.min(...range);
    let hi = Math.max(...range);
    const padV = Math.max((hi - lo) * 0.1, 1);
    lo = Math.floor(lo - padV);
    hi = Math.ceil(hi + padV);
    const t0 = times[0];
    const t1 = Math.max(times[times.length - 1], t0 + 86400000);
    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
    const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
    const step = niceStep((hi - lo) / 4);
    const ticks: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 10) / 10);
    const xs = times.map(x);
    const ys = values.map(y);
    return { xs, ys, values, goalY: goal === null ? null : y(goal), ticks, y, single: points.length === 1 };
  }, [points, goalKg, units]);

  if (!geo) return <p className="muted">Log your weight to see your trend.</p>;

  const path = geo.xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${geo.ys[i].toFixed(1)}`).join(" ");
  const firstLabel = prettyDate(points[0].date);
  const lastLabel = prettyDate(points[points.length - 1].date);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg || !geo) return;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < geo.xs.length; i++) if (Math.abs(geo.xs[i] - px) < Math.abs(geo.xs[best] - px)) best = i;
    setHover(best);
  }

  const h = hover !== null ? { x: geo.xs[hover], y: geo.ys[hover], p: points[hover] } : null;

  return (
    <figure className="viz-root weight-chart">
      <div className="chart-box">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Weight trend from ${fmtWeight(points[0].weight_kg, units)} to ${fmtWeight(points[points.length - 1].weight_kg, units)}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {geo.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={geo.y(t)} y2={geo.y(t)} className="grid" />
              <text x={PAD.left - 8} y={geo.y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {t}
              </text>
            </g>
          ))}
          {geo.goalY !== null && (
            <>
              <line x1={PAD.left} x2={W - PAD.right} y1={geo.goalY} y2={geo.goalY} className="goal-line" />
              <text x={W - PAD.right} y={geo.goalY - 6} className="axis goal-label" textAnchor="end">
                Goal
              </text>
            </>
          )}
          <text x={PAD.left} y={H - 8} className="axis">{firstLabel}</text>
          {!geo.single && (
            <text x={W - PAD.right} y={H - 8} className="axis" textAnchor="end">{lastLabel}</text>
          )}
          {!geo.single && <path d={path} className="series-line" />}
          <circle cx={geo.xs[geo.xs.length - 1]} cy={geo.ys[geo.ys.length - 1]} r={5} className="series-dot" />
          {h && (
            <g pointerEvents="none">
              <line x1={h.x} x2={h.x} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
              <circle cx={h.x} cy={h.y} r={5} className="series-dot" />
            </g>
          )}
        </svg>
        {h && (
          <div
            className="tooltip"
            style={{ left: `${(h.x / W) * 100}%`, top: `${(h.y / H) * 100}%` }}
            role="status"
          >
            <strong>{fmtWeight(h.p.weight_kg, units)}</strong>
            <span>{prettyDate(h.p.date)}</span>
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr><th>Date</th><th>Weight</th></tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.date}><td>{p.date}</td><td>{fmtWeight(p.weight_kg, units)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 0.1)));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
