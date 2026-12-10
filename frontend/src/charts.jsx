import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export const fmt = new Intl.NumberFormat();
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" });
const monthOnlyFmt = new Intl.DateTimeFormat(undefined, { month: "short" });
const monthLongFmt = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" });
export const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "2-digit", year: "numeric" });
export const MONTHS = Array.from({ length: 12 }, (_, i) => monthOnlyFmt.format(new Date(2024, i, 1)));

const ymDate = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1);
};
export const monthLabel = (ym) => monthFmt.format(ymDate(ym));
export const monthShort = (ym) => monthOnlyFmt.format(ymDate(ym));
export const monthLong = (ym) => monthLongFmt.format(ymDate(ym));
export const parseDay = (s) => (s ? new Date(s.length === 10 ? `${s}T00:00:00` : s) : null);

export function TooltipBox({ active, payload, label, labelFormatter, unit = "photos" }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tooltip">
      <div className="tooltip-label">{labelFormatter ? labelFormatter(label) : label}</div>
      <div className="tooltip-row">
        <span className="swatch" style={{ background: payload[0].payload?.fill || "var(--series-1)" }} />
        <span>{fmt.format(payload[0].value)} {unit}</span>
      </div>
    </div>
  );
}

export function Card({ title, subtitle, icon, action, className = "", children }) {
  return (
    <section className={`card panel ${className}`}>
      <header className="panel-head">
        {icon && <span className="panel-icon" aria-hidden="true">{icon}</span>}
        <div className="panel-titles">
          <h3>{title}</h3>
          {subtitle && <p className="panel-sub">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Card with a Chart / Table toggle so every chart has an accessible table view. */
export function ChartCard({ data, labelFormatter, children, ...props }) {
  const [table, setTable] = useState(false);
  return (
    <Card
      {...props}
      action={data && (
        <button className="btn ghost small" onClick={() => setTable(!table)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </button>
      )}
    >
      {table && data ? <DataTable data={data} title={props.title} labelFormatter={labelFormatter} /> : children}
    </Card>
  );
}

export function DataTable({ data, title, labelFormatter }) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>{title}</th><th className="num">Photos</th><th className="num">Share</th></tr></thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <td>{labelFormatter ? labelFormatter(d.label) : d.label}</td>
              <td className="num">{fmt.format(d.count)}</td>
              <td className="num">{Math.round((d.count / total) * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const axisTick = { fill: "var(--text-2)", fontSize: 12 };

/** Vertical bars. `highlightMax` darkens the tallest bar and annotates it. */
export function Columns({ data, height = 220, labelFormatter, tooltipLabel, interval = 0, highlightMax = false }) {
  const max = Math.max(0, ...data.map((d) => d.count));
  const peak = highlightMax && max > 0 ? data.findIndex((d) => d.count === max) : -1;
  const PeakLabel = ({ x, y, width, index }) => {
    if (index !== peak) return null;
    const text1 = tooltipLabel ? tooltipLabel(data[index].label) : data[index].label;
    const text2 = `${fmt.format(max)} photos`;
    const w = Math.max(text1.length, text2.length) * 6.6 + 18;
    const bx = Math.max(4, x + width / 2 - w / 2);
    return (
      <g pointerEvents="none">
        <rect x={bx} y={y - 50} width={w} height={40} rx={6} fill="var(--surface)" stroke="var(--border-strong)" />
        <text x={bx + w / 2} y={y - 34} textAnchor="middle" fontSize={11.5} fill="var(--text-1)">{text1}</text>
        <text x={bx + w / 2} y={y - 18} textAnchor="middle" fontSize={11.5} fill="var(--text-1)">{text2}</text>
        <circle cx={x + width / 2} cy={y} r={4} fill="var(--series-strong)" stroke="var(--surface)" strokeWidth={2} />
      </g>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: peak >= 0 ? 58 : 8, right: 8, bottom: 0, left: -6 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={axisTick}
          tickFormatter={labelFormatter} interval={interval} minTickGap={4} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={axisTick} width={46}
          tickFormatter={(v) => fmt.format(v)} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<TooltipBox labelFormatter={tooltipLabel || labelFormatter} />} />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={36} label={peak >= 0 ? <PeakLabel /> : false} isAnimationActive={false}>
          {data.map((d, i) => (
            <Cell key={d.label} fill={i === peak ? "var(--series-strong)" : "var(--series-1)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars with value labels. */
export function Rows({ data, labelWidth = 120 }) {
  const height = Math.max(110, data.length * 36 + 12);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 44, bottom: 4, left: 4 }} barCategoryGap={8}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={labelWidth} tickLine={false} axisLine={false}
          tick={{ fill: "var(--text-1)", fontSize: 12.5 }} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<TooltipBox />} />
        <Bar dataKey="count" fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}
          label={{ position: "right", fill: "var(--text-2)", fontSize: 12, formatter: (v) => fmt.format(v) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Progress-bar list: label, track, percentage (used for focal length usage). */
export function ShareBars({ data, limit = 5 }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const rows = [...data].filter((d) => d.count > 0).sort((a, b) => b.count - a.count).slice(0, limit);
  if (!total) return <p className="muted">No data recorded.</p>;
  return (
    <ul className="share-bars">
      {rows.map((d) => {
        const pct = Math.round((d.count / total) * 100);
        return (
          <li key={d.label} title={`${fmt.format(d.count)} photos`}>
            <span className="share-label">{d.label}</span>
            <span className="share-track"><span className="share-fill" style={{ width: `${pct}%` }} /></span>
            <span className="share-pct">{pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Donut with a centre label and a legend that carries name + share (identity never by colour alone). */
export function Donut({ data, colors, center, centerSub, centerTop }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const shown = data.filter((d) => d.count > 0);
  if (!total) return <p className="muted">No data recorded.</p>;
  return (
    <div className="donut">
      <div className="donut-chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown} dataKey="count" nameKey="label" innerRadius="70%" outerRadius="100%" paddingAngle={1.5}
              stroke="var(--surface)" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
              {shown.map((d) => <Cell key={d.label} fill={colors[data.indexOf(d)]} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => active && payload?.length ? (
              <div className="tooltip">
                <div className="tooltip-label">{payload[0].name}</div>
                <div className="tooltip-row">{fmt.format(payload[0].value)} photos · {Math.round((payload[0].value / total) * 100)}%</div>
              </div>
            ) : null} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          {centerTop && <span className="donut-top">{centerTop}</span>}
          <span className="donut-value">{center}</span>
          {centerSub && <span className="donut-sub">{centerSub}</span>}
        </div>
      </div>
      <ul className="legend">
        {data.map((d, i) => (
          <li key={d.label}>
            <span className="dot" style={{ background: colors[i] }} />
            <span className="legend-label">{d.label}</span>
            <span className="legend-pct">{Math.round((d.count / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const RAMP = ["var(--seq-0)", "var(--seq-1)", "var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)"];

/** Rows × columns grid on a one-hue sequential ramp. */
export function Heatmap({ rows, cols, values, colLabel = (c) => c, describe }) {
  const max = Math.max(1, ...values.flat());
  const [hover, setHover] = useState(null);
  return (
    <div className="heatmap" onMouseLeave={() => setHover(null)}>
      <div className="heat-grid" role="img" aria-label="Heatmap" style={{ "--cols": cols.length }}>
        {values.map((row, r) => (
          <div className="heat-row" key={r}>
            <span className="heat-day">{rows[r]}</span>
            {row.map((v, c) => {
              const step = v === 0 ? 0 : 1 + Math.min(4, Math.floor((v / max) * 5));
              return <span key={c} className="heat-cell" style={{ background: RAMP[step] }} onMouseEnter={() => setHover({ r, c, v })} />;
            })}
          </div>
        ))}
        <div className="heat-row heat-axis">
          <span className="heat-day" />
          {cols.map((c, i) => <span key={i} className="heat-col">{colLabel(c, i)}</span>)}
        </div>
      </div>
      <div className="heat-foot">
        <span className="muted">{hover ? describe(hover) : "Hover a cell for details"}</span>
        <span className="legend-ramp">
          <span className="muted">Fewer</span>
          {RAMP.slice(1).map((c) => <span key={c} className="ramp-step" style={{ background: c }} />)}
          <span className="muted">More</span>
        </span>
      </div>
    </div>
  );
}
