import { Card, ChartCard, Columns, Donut, Heatmap, MONTHS, ShareBars, dateFmt, fmt, monthLabel, monthLong, monthShort, parseDay } from "../charts.jsx";
import { GooglePhotosLogo, Icon } from "../icons.jsx";
import { shutterLabel } from "./Gallery.jsx";

export const ISO_COLORS = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)"];
export const ORIENT_COLORS = ["var(--cat-1)", "var(--cat-4)", "var(--cat-3)"];

function Change({ value, label }) {
  if (value == null || !label) return null;
  const up = value >= 0;
  return (
    <span className={up ? "change up" : "change down"}>
      <Icon name={up ? "arrowUp" : "arrowDown"} size={14} strokeWidth={2.2} />
      {up ? "+" : ""}{value}% vs {label}
    </span>
  );
}

function Kpi({ tone, icon, label, value, text, children }) {
  return (
    <div className={`kpi tone-${tone}`}>
      <span className="kpi-icon"><Icon name={icon} size={24} /></span>
      <div className="kpi-body">
        <div className="kpi-label">{label}</div>
        <div className={text ? "kpi-value text" : "kpi-value"} title={typeof value === "string" ? value : undefined}>{value ?? "—"}</div>
        <div className="kpi-sub">{children}</div>
      </div>
    </div>
  );
}

function insights(data) {
  const k = data.kpis;
  const out = [];
  const months = data.timeline.filter((m) => m.count > 0);
  if (months.length > 1) {
    const peak = months.reduce((a, b) => (b.count > a.count ? b : a));
    const avg = months.reduce((s, m) => s + m.count, 0) / months.length;
    out.push({
      icon: "bars",
      title: `${monthShort(peak.label)} is your busiest month`,
      text: `${fmt.format(peak.count)} photos in ${monthLong(peak.label)}, ${Math.round((peak.count / avg - 1) * 100)}% above your monthly average.`,
    });
  }
  const focalTotal = data.focal.reduce((s, d) => s + d.count, 0);
  if (focalTotal) {
    const top = data.focal.reduce((a, b) => (b.count > a.count ? b : a));
    out.push({
      icon: "lens",
      title: `${top.label} is your most used focal range`,
      text: `${Math.round((top.count / focalTotal) * 100)}% of photos with focal length data.`,
    });
  }
  if (k.golden_share != null) {
    out.push({
      icon: "sun",
      title: k.golden_share >= 20 ? "Golden hour favourite" : "Golden hour",
      text: `${k.golden_share}% of your photos are taken around sunrise or sunset (6–8 am, 5–7 pm).`,
    });
  }
  return out;
}

export default function Overview({ data, imports, featured, go, year }) {
  const k = data.kpis;
  const singleYear = year && year !== "all";
  const iso = data.iso_groups;
  const topIso = iso.reduce((a, b) => (b.count > a.count ? b : a), iso[0]);
  const orientTotal = data.orientation.reduce((s, d) => s + d.count, 0);
  const landscapePct = orientTotal ? Math.round((data.orientation[0].count / orientTotal) * 100) : 0;
  const latest = featured[0];

  return (
    <div className="overview">
      <div className="ov-main">
        <div className="kpis card">
          <Kpi tone="green" icon="image" label="Total Photographs" value={fmt.format(k.photos)}>
            <Change value={k.photos_change} label={k.compare_label} />
            {k.photos_change == null && k.first && <span>{dateFmt.format(parseDay(k.first))} – {dateFmt.format(parseDay(k.last))}</span>}
          </Kpi>
          <Kpi tone="violet" icon="calendar" label="Photography Days" value={fmt.format(k.days)}>
            <Change value={k.days_change} label={k.compare_label} />
            {k.days_change == null && <span>Days with at least one photo</span>}
          </Kpi>
          <Kpi tone="blue" icon="camera" label="Primary Camera" value={k.top_camera} text={(k.top_camera || "").length > 9}>
            {k.top_camera_share != null && <span>{k.top_camera_share}% of all photos</span>}
          </Kpi>
          <Kpi tone="amber" icon="aperture" label="Favourite Aperture" value={k.top_aperture}>
            {k.top_aperture_share != null && <span>({k.top_aperture_share}% of shots)</span>}
          </Kpi>
        </div>

        <div className="ov-row two">
          <ChartCard icon={<Icon name="bars" />} title="Photography Activity" subtitle="Monthly photo count"
            data={data.timeline} labelFormatter={monthLong} className="activity">
            <Columns data={data.timeline} height={250} highlightMax interval="preserveStartEnd"
              labelFormatter={singleYear ? monthShort : monthLabel} tooltipLabel={monthLong} />
          </ChartCard>
          <Card icon={<Icon name="lens" />} title="Focal Length Usage" subtitle="Share of photos by focal range"
            action={<a className="link" href="#/cameras" onClick={() => go("cameras")}>Details</a>}>
            <ShareBars data={data.focal} />
          </Card>
        </div>

        <div className="ov-row three">
          <ChartCard icon={<Icon name="sun" />} title="ISO Distribution" data={iso}>
            <Donut data={iso} colors={ISO_COLORS} centerTop="ISO" center={topIso.label.replace("ISO ", "")} centerSub="Top ISO" />
          </ChartCard>
          <ChartCard icon={<Icon name="orientation" />} title="Photo Orientation" data={data.orientation}>
            <Donut data={data.orientation} colors={ORIENT_COLORS} center={`${landscapePct}%`} centerSub="Landscape" />
          </ChartCard>
          <Card icon={<Icon name="grid" />} title="Photography Heatmap" subtitle={`Weekday × month · ${data.timezone}`}>
            <Heatmap rows={data.heatmap_month.days} cols={MONTHS} values={data.heatmap_month.values}
              colLabel={(m) => m}
              describe={({ r, c, v }) => `${MONTHS[c]} · ${data.heatmap_month.days[r]}s — ${fmt.format(v)} photos`} />
          </Card>
        </div>

        {featured.length > 0 && (
          <Card icon={<Icon name="image" />} title="Featured Photos" subtitle="Your highest-rated shots"
            action={<a className="link" href="#/explorer" onClick={() => go("explorer")}>View all photos <Icon name="arrowRight" size={16} /></a>}>
            <div className="featured">
              {featured.slice(0, 3).map((p) => (
                <a key={p.id} className="feature-card" href="#/explorer" onClick={() => go("explorer")}>
                  <img src={p.image_url} alt="" loading="lazy" />
                  <span className="feature-caption">
                    <Icon name="image" size={18} />
                    <span>
                      <strong>{[p.camera_make, p.camera_model].filter(Boolean).join(" ").replace(/^(\w+) \1/, "$1") || p.filename}</strong>
                      <small>
                        {[p.taken_at && dateFmt.format(new Date(p.taken_at)), p.focal_length && `${Math.round(p.focal_length)}mm`,
                          p.aperture && `f/${p.aperture}`, shutterLabel(p.exposure_time)].filter(Boolean).join(" • ")}
                      </small>
                    </span>
                  </span>
                </a>
              ))}
            </div>
          </Card>
        )}
      </div>

      <aside className="ov-side">
        {latest && (
          <a className="hero-card" href="#/explorer" onClick={() => go("explorer")}>
            <img src={latest.image_url} alt="" />
            <span className="feature-caption">
              <Icon name="image" size={18} />
              <span>
                <strong>Top pick</strong>
                <small>{latest.rating ? `${"★".repeat(latest.rating)} • ` : ""}{latest.filename}</small>
              </span>
            </span>
          </a>
        )}

        <Card icon={<Icon name="upload" />} title="Recent Imports">
          <ul className="imports">
            {imports.map((imp) => (
              <li key={imp.date}>
                <a href="#/explorer" onClick={() => go("explorer")}>
                  <Icon name="check" className="ok" size={20} />
                  <span className="grow">
                    <strong>{dateFmt.format(parseDay(imp.date))}</strong>
                    <small>{fmt.format(imp.count)} photos</small>
                  </span>
                  <Icon name="chevronRight" size={18} />
                </a>
              </li>
            ))}
            {imports.length === 0 && <li className="muted">No imports yet.</li>}
          </ul>
          <a className="btn block" href="#/import" onClick={() => go("import")}>
            <GooglePhotosLogo size={20} /> Import from Google Photos
          </a>
        </Card>

        <Card icon={<Icon name="sparkles" />} title="Photography Insights" className="insights">
          <ul className="insight-list">
            {insights(data).map((i) => (
              <li key={i.title}>
                <span className="insight-icon"><Icon name={i.icon} /></span>
                <span><strong>{i.title}</strong><small>{i.text}</small></span>
              </li>
            ))}
          </ul>
        </Card>
      </aside>
    </div>
  );
}
