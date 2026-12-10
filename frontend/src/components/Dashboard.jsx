import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api.js";
import { cleanFilters } from "./FilterBar.jsx";

const fmt = new Intl.NumberFormat();
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" });
const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

const monthLabel = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return monthFmt.format(new Date(y, m - 1, 1));
};

function TooltipBox({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tooltip">
      <div className="tooltip-label">{labelFormatter ? labelFormatter(label) : label}</div>
      <div className="tooltip-row">
        <span className="swatch" />
        <span>{fmt.format(payload[0].value)} photos</span>
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, data, labelFormatter, children, className = "" }) {
  const [table, setTable] = useState(false);
  return (
    <section className={`card chart-card ${className}`}>
      <header className="card-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="card-sub">{subtitle}</p>}
        </div>
        {data && (
          <button className="btn ghost small" onClick={() => setTable(!table)} aria-pressed={table}>
            {table ? "Chart" : "Table"}
          </button>
        )}
      </header>
      {table && data ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{title}</th><th className="num">Photos</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label}><td>{labelFormatter ? labelFormatter(d.label) : d.label}</td><td className="num">{fmt.format(d.count)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function Columns({ data, height = 220, labelFormatter, interval = 0 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fill: "var(--text-2)", fontSize: 11 }}
          tickFormatter={labelFormatter} interval={interval} minTickGap={4} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--text-2)", fontSize: 11 }} width={44} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<TooltipBox labelFormatter={labelFormatter} />} />
        <Bar dataKey="count" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Rows({ data }) {
  const height = Math.max(120, data.length * 34 + 16);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 4 }} barCategoryGap={6}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={110} tickLine={false} axisLine={false} tick={{ fill: "var(--text-1)", fontSize: 12 }} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<TooltipBox />} />
        <Bar dataKey="count" fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={22}
          label={{ position: "right", fill: "var(--text-2)", fontSize: 11, formatter: (v) => fmt.format(v) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const SEQ = ["var(--seq-0)", "var(--seq-1)", "var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)"];

function Heatmap({ heat }) {
  const max = Math.max(1, ...heat.values.flat());
  const [hover, setHover] = useState(null);
  return (
    <div className="heatmap" onMouseLeave={() => setHover(null)}>
      <div className="heat-grid" role="img" aria-label="Photos by weekday and hour">
        {heat.values.map((row, d) => (
          <div className="heat-row" key={d}>
            <span className="heat-day">{heat.days[d]}</span>
            {row.map((v, h) => {
              const step = v === 0 ? 0 : 1 + Math.min(4, Math.floor((v / max) * 5));
              return (
                <span key={h} className="heat-cell" style={{ background: SEQ[step] }}
                  onMouseEnter={() => setHover({ d, h, v })} />
              );
            })}
          </div>
        ))}
        <div className="heat-row heat-hours">
          <span className="heat-day" />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="heat-hour">{h % 6 === 0 ? `${h}h` : ""}</span>
          ))}
        </div>
      </div>
      <div className="heat-foot">
        <span className="muted">{hover ? `${heat.days[hover.d]} ${String(hover.h).padStart(2, "0")}:00 — ${fmt.format(hover.v)} photos` : "Hover a cell for details"}</span>
        <span className="legend-ramp">
          <span className="muted">Fewer</span>
          {SEQ.slice(1).map((c) => <span key={c} className="ramp-step" style={{ background: c }} />)}
          <span className="muted">More</span>
        </span>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub }) {
  return (
    <div className="kpi card">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value ?? "—"}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

export default function Dashboard({ filters, version }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    api.analytics(cleanFilters(filters)).then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [filters, version]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <div className="center muted">Crunching numbers…</div>;

  const k = data.kpis;
  if (k.photos === 0) return <div className="empty card"><h2>No photos match these filters</h2></div>;

  return (
    <div className="dashboard">
      <div className="kpis">
        <Kpi label="Photos" value={fmt.format(k.photos)} sub={k.first && `${dateFmt.format(new Date(k.first))} – ${dateFmt.format(new Date(k.last))}`} />
        <Kpi label="Cameras" value={k.cameras} sub={data.cameras[0] && `Most used: ${data.cameras[0].label}`} />
        <Kpi label="Favourite focal length" value={k.top_focal ? `${k.top_focal}mm` : null} sub="Most frequent, as recorded" />
        <Kpi label="Median ISO" value={k.median_iso ? fmt.format(k.median_iso) : null} />
        <Kpi label="Average rating" value={k.avg_rating ? `${k.avg_rating} ★` : null} sub={`${fmt.format(k.rated)} rated`} />
      </div>

      <div className="grid">
        <ChartCard className="span-2" title="Photos per month" subtitle="By capture date" data={data.timeline} labelFormatter={monthLabel}>
          <Columns data={data.timeline} labelFormatter={monthLabel} interval="preserveStartEnd" height={240} />
        </ChartCard>

        <ChartCard title="Cameras" subtitle="Top 5, the rest grouped as Other" data={data.cameras}>
          <Rows data={data.cameras} />
        </ChartCard>

        <ChartCard title="Focal length" subtitle="Recorded focal length (not 35mm-equivalent)" data={data.focal}>
          <Columns data={data.focal} />
        </ChartCard>

        <ChartCard title="Aperture" subtitle="Rounded to the nearest full or half stop" data={data.aperture}>
          <Columns data={data.aperture} />
        </ChartCard>

        <ChartCard title="ISO" data={data.iso}>
          <Columns data={data.iso} />
        </ChartCard>

        <ChartCard title="Shutter speed" data={data.shutter}>
          <Rows data={data.shutter} />
        </ChartCard>

        <ChartCard title="When you shoot" subtitle="Weekday × hour, from Google Photos capture time (UTC)">
          <Heatmap heat={data.heatmap} />
        </ChartCard>

        <ChartCard title="Orientation" data={data.orientation}>
          <Rows data={data.orientation} />
        </ChartCard>

        <ChartCard title="Resolution" data={data.megapixels}>
          <Rows data={data.megapixels} />
        </ChartCard>

        <ChartCard title="Ratings" subtitle="Rate photos in the gallery" data={data.ratings}
          labelFormatter={(l) => (l === "Unrated" ? l : "★".repeat(Number(l)))}>
          <Columns data={data.ratings} labelFormatter={(l) => (l === "Unrated" ? "—" : `${l}★`)} />
        </ChartCard>

        <section className="card chart-card">
          <header className="card-head"><div><h3>Go-to exposure settings</h3><p className="card-sub">Most repeated aperture · shutter · ISO</p></div></header>
          <ol className="settings-list">
            {data.top_settings.map((s) => (
              <li key={s.label}><span className="mono">{s.label}</span><span className="muted">{fmt.format(s.count)}</span></li>
            ))}
            {data.top_settings.length === 0 && <li className="muted">No exposure data recorded.</li>}
          </ol>
        </section>
      </div>
    </div>
  );
}
