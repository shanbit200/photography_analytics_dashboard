import { Card, ChartCard, Columns, Donut, Heatmap, MONTHS, Rows, ShareBars, fmt, monthLabel, monthLong } from "../charts.jsx";
import { Icon } from "../icons.jsx";
import { ISO_COLORS, ORIENT_COLORS } from "./Overview.jsx";

function PageHead({ title, text }) {
  return (
    <div className="page-head">
      <h2>{title}</h2>
      <p className="muted">{text}</p>
    </div>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="stat card">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value ?? "—"}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

export function CameraPage({ data }) {
  const k = data.kpis;
  const orientTotal = data.orientation.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <>
      <PageHead title="Camera Analytics" text="Which bodies and focal lengths you reach for. Google Photos does not share lens names, so lenses are shown as focal ranges." />
      <div className="stats">
        <Stat label="Cameras used" value={k.cameras} />
        <Stat label="Primary camera" value={k.top_camera} sub={k.top_camera_share != null && `${k.top_camera_share}% of photos`} />
        <Stat label="Most used focal length" value={k.top_focal ? `${k.top_focal}mm` : null} sub="As recorded by the camera" />
      </div>
      <div className="page-grid">
        <ChartCard icon={<Icon name="camera" />} title="Photos by camera" subtitle="Top 5, the rest grouped as Other" data={data.cameras}>
          <Rows data={data.cameras} labelWidth={140} />
        </ChartCard>
        <Card icon={<Icon name="lens" />} title="Focal Length Usage" subtitle="Share of photos by focal range">
          <ShareBars data={data.focal} limit={8} />
        </Card>
        <ChartCard icon={<Icon name="bars" />} title="Focal length" subtitle="Recorded focal length (not 35mm-equivalent)" data={data.focal}>
          <Columns data={data.focal} />
        </ChartCard>
        <ChartCard icon={<Icon name="image" />} title="Resolution" data={data.megapixels}>
          <Rows data={data.megapixels} />
        </ChartCard>
        <ChartCard icon={<Icon name="orientation" />} title="Photo Orientation" data={data.orientation}>
          <Donut data={data.orientation} colors={ORIENT_COLORS}
            center={`${Math.round((data.orientation[0].count / orientTotal) * 100)}%`} centerSub="Landscape" />
        </ChartCard>
      </div>
    </>
  );
}

export function ExposurePage({ data }) {
  const k = data.kpis;
  const iso = data.iso_groups;
  const topIso = iso.reduce((a, b) => (b.count > a.count ? b : a), iso[0]);
  return (
    <>
      <PageHead title="Exposure Analytics" text="How you balance aperture, shutter speed and ISO." />
      <div className="stats">
        <Stat label="Favourite aperture" value={k.top_aperture} sub={k.top_aperture_share != null && `${k.top_aperture_share}% of shots`} />
        <Stat label="Median ISO" value={k.median_iso ? fmt.format(k.median_iso) : null} />
        <Stat label="Go-to setting" value={data.top_settings[0]?.label} sub={data.top_settings[0] && `${data.top_settings[0].count} photos`} />
      </div>
      <div className="page-grid">
        <ChartCard icon={<Icon name="aperture" />} title="Aperture" subtitle="Rounded to the nearest full or half stop" data={data.aperture}>
          <Columns data={data.aperture} />
        </ChartCard>
        <ChartCard icon={<Icon name="clock" />} title="Shutter speed" data={data.shutter}>
          <Rows data={data.shutter} />
        </ChartCard>
        <ChartCard icon={<Icon name="sun" />} title="ISO" data={data.iso}>
          <Columns data={data.iso} />
        </ChartCard>
        <ChartCard icon={<Icon name="sun" />} title="ISO Distribution" data={iso}>
          <Donut data={iso} colors={ISO_COLORS} centerTop="ISO" center={topIso.label.replace("ISO ", "")} centerSub="Top ISO" />
        </ChartCard>
        <Card icon={<Icon name="sliders" />} title="Go-to exposure settings" subtitle="Most repeated aperture · shutter · ISO" className="span-2">
          <ol className="settings-list">
            {data.top_settings.map((s) => (
              <li key={s.label}><span className="mono">{s.label}</span><span className="muted">{fmt.format(s.count)} photos</span></li>
            ))}
            {data.top_settings.length === 0 && <li className="muted">No exposure data recorded.</li>}
          </ol>
        </Card>
      </div>
    </>
  );
}

export function TrendsPage({ data }) {
  return (
    <>
      <PageHead title="Timeline & Trends" text={`When you shoot, in your time zone (${data.timezone}).`} />
      <div className="page-grid">
        <ChartCard className="span-2" icon={<Icon name="bars" />} title="Photos per month" data={data.timeline} labelFormatter={monthLong}>
          <Columns data={data.timeline} height={260} highlightMax labelFormatter={monthLabel} tooltipLabel={monthLong} interval="preserveStartEnd" />
        </ChartCard>
        <ChartCard icon={<Icon name="calendar" />} title="By day of week" data={data.weekdays}>
          <Columns data={data.weekdays} />
        </ChartCard>
        <ChartCard icon={<Icon name="clock" />} title="By hour of day" data={data.hours} labelFormatter={(h) => `${h}:00`}>
          <Columns data={data.hours} interval={2} labelFormatter={(h) => `${Number(h)}h`} tooltipLabel={(h) => `${h}:00–${h}:59`} />
        </ChartCard>
        <ChartCard icon={<Icon name="sparkles" />} title="Ratings" subtitle="Rate photos in Photo Explorer" data={data.ratings}
          labelFormatter={(l) => (l === "Unrated" ? l : "★".repeat(Number(l)))}>
          <Columns data={data.ratings} labelFormatter={(l) => (l === "Unrated" ? "—" : `${l}★`)} />
        </ChartCard>
      </div>
    </>
  );
}

export function HeatmapPage({ data }) {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <>
      <PageHead title="Photography Heatmap" text={`Darker cells mean more photos. Times are in ${data.timezone}.`} />
      <div className="page-grid">
        <Card className="span-2" icon={<Icon name="clock" />} title="Weekday × hour of day">
          <Heatmap rows={data.heatmap.days} cols={hours} values={data.heatmap.values}
            colLabel={(h) => (h % 3 === 0 ? `${h}h` : "")}
            describe={({ r, c, v }) => `${data.heatmap.days[r]} ${String(c).padStart(2, "0")}:00 — ${fmt.format(v)} photos`} />
        </Card>
        <Card className="span-2" icon={<Icon name="calendar" />} title="Weekday × month">
          <Heatmap rows={data.heatmap_month.days} cols={MONTHS} values={data.heatmap_month.values}
            describe={({ r, c, v }) => `${MONTHS[c]} · ${data.heatmap_month.days[r]}s — ${fmt.format(v)} photos`} />
        </Card>
      </div>
    </>
  );
}
