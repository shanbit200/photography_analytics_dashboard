import { useCallback, useEffect, useMemo, useState } from "react";
import { publicApi } from "../api.js";
import { Card, Columns, Donut, Rows, ShareBars, dateFmt, fmt, parseDay } from "../charts.jsx";
import { Icon } from "../icons.jsx";
import { shutterLabel } from "./Gallery.jsx";

const ISO_COLORS = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)"];
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let memoryVisitor = null;
function visitorId() {
  let id = store.get("pad_visitor");
  if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
    id = memoryVisitor || (crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`);
    memoryVisitor = id;
    store.set("pad_visitor", id);
  }
  return id;
}
const settingsLine = (p) => [p.focal_length && `${Math.round(p.focal_length)}mm`, p.aperture && `f/${p.aperture}`,
  shutterLabel(p.exposure_time), p.iso && `ISO ${p.iso}`].filter(Boolean).join(" · ");

function Heart({ on, count, onClick, size = "md" }) {
  return (
    <button className={`heart ${size}${on ? " on" : ""}`} onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-pressed={on} aria-label={on ? "Remove from favourites" : "Add to favourites"}>
      <svg viewBox="0 0 24 24" width={size === "lg" ? 22 : 18} height={size === "lg" ? 22 : 18} aria-hidden="true">
        <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"
          fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      {count > 0 && <span>{count}</span>}
    </button>
  );
}

function Viewer({ slug, photo, photographer, onClose, onPrev, onNext, onFavorite }) {
  const vid = visitorId();
  const [notes, setNotes] = useState([]);
  const [name, setName] = useState(store.get("pad_name") || "");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState(null);

  useEffect(() => {
    setStatus(null);
    publicApi.notes(slug, photo.id, vid).then(setNotes).catch(() => setNotes([]));
  }, [slug, photo.id, vid]);

  useEffect(() => {
    const onKey = (e) => {
      if (["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onPrev();
      if (e.key === "ArrowRight") onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const send = async (e) => {
    e.preventDefault();
    setStatus({ busy: true });
    try {
      await publicApi.addNote(slug, photo.id, { visitor_id: vid, name: name.trim(), body: body.trim() });
      store.set("pad_name", name.trim());
      setNotes((n) => [...n, { name: name.trim(), body: body.trim(), created_at: new Date().toISOString() }]);
      setBody("");
      setStatus({ ok: true });
    } catch (err) {
      setStatus({ error: err.message });
    }
  };

  const details = [
    ["Camera", photo.camera],
    ["Settings", settingsLine(photo)],
    ["Taken", photo.taken_at && dateFmt.format(new Date(photo.taken_at))],
  ].filter(([, v]) => v);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={onClose}>
      <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-img">
          <img src={photo.image_url} alt="" />
          <button className="lb-nav prev" onClick={onPrev} aria-label="Previous">‹</button>
          <button className="lb-nav next" onClick={onNext} aria-label="Next">›</button>
        </div>
        <aside className="lightbox-meta">
          <div className="lb-head">
            <Heart on={photo.favorited} count={photo.favorites} onClick={() => onFavorite(photo)} size="lg" />
            <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <dl>{details.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

          <form className="note-form" onSubmit={send}>
            <h4>Leave a note for {photographer}</h4>
            <p className="muted small-text">Only {photographer} can read your note.</p>
            <input placeholder="Your name" value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} aria-label="Your name" />
            <textarea placeholder="e.g. Can I order this as a print?" rows={3} value={body} maxLength={1000} required
              onChange={(e) => setBody(e.target.value)} aria-label="Note" />
            <button className="btn primary" disabled={status?.busy || !name.trim() || !body.trim()}>
              <Icon name="message" size={18} /> Send note
            </button>
            {status?.ok && <span className="success">Sent. Thank you!</span>}
            {status?.error && <span className="error">{status.error}</span>}
          </form>

          {notes.length > 0 && (
            <div className="my-notes">
              <h4>Your notes on this photo</h4>
              {notes.map((n, i) => <p key={i}><strong>{n.name}:</strong> {n.body}</p>)}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Stats({ stats }) {
  const iso = stats.iso_groups;
  const topIso = iso.reduce((a, b) => (b.count > a.count ? b : a), iso[0]);
  const aperture = stats.aperture.filter((a) => a.count > 0);
  return (
    <div className="client-stats">
      <div className="stats four">
        <div className="stat card"><span className="stat-label">Photos</span><span className="stat-value">{fmt.format(stats.photos)}</span></div>
        <div className="stat card"><span className="stat-label">Cameras</span><span className="stat-value">{stats.cameras.length}</span></div>
        <div className="stat card"><span className="stat-label">Taken between</span>
          <span className="stat-value small">{stats.first ? `${dateFmt.format(parseDay(stats.first))} – ${dateFmt.format(parseDay(stats.last))}` : "—"}</span></div>
        <div className="stat card"><span className="stat-label">Favourites from visitors</span><span className="stat-value">{fmt.format(stats.favorites)}</span></div>
      </div>
      <div className="page-grid">
        <Card icon={<Icon name="camera" />} title="Cameras used"><Rows data={stats.cameras} labelWidth={140} /></Card>
        <Card icon={<Icon name="lens" />} title="Focal lengths" subtitle="Share of photos by focal range"><ShareBars data={stats.focal} limit={6} /></Card>
        <Card icon={<Icon name="sun" />} title="ISO">
          <Donut data={iso} colors={ISO_COLORS} centerTop="ISO" center={topIso.label.replace("ISO ", "")} centerSub="Most used" />
        </Card>
        <Card icon={<Icon name="aperture" />} title="Apertures"><Columns data={aperture.length ? aperture : stats.aperture} /></Card>
      </div>
    </div>
  );
}

export default function ClientPortfolio({ slug }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("gallery");
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [open, setOpen] = useState(null); // photo id

  useEffect(() => {
    publicApi.portfolio(slug, visitorId())
      .then((d) => { setData(d); document.title = `${d.title} · ${d.photographer}`; })
      .catch((e) => setError(e.status === 404 ? "This portfolio isn't available." : e.message));
  }, [slug]);

  const photos = useMemo(() => (data ? data.photos.filter((p) => !onlyFavs || p.favorited) : []), [data, onlyFavs]);
  const myFavs = data ? data.photos.filter((p) => p.favorited).length : 0;
  const cover = data && ([...data.photos].sort((a, b) => b.favorites - a.favorites).find((p) => (p.width || 1) >= (p.height || 1)) || data.photos[0]);

  const favorite = useCallback(async (photo) => {
    const want = !photo.favorited;
    const update = (fav, count) => setData((d) => {
      const photos = d.photos.map((p) => (p.id === photo.id ? { ...p, favorited: fav, favorites: count } : p));
      return { ...d, photos, stats: { ...d.stats, favorites: photos.reduce((s, p) => s + p.favorites, 0) } };
    });
    update(want, photo.favorites + (want ? 1 : -1)); // optimistic
    try {
      const r = await publicApi.favorite(slug, photo.id, visitorId(), want);
      update(r.favorited, r.favorites);
    } catch {
      update(photo.favorited, photo.favorites);
    }
  }, [slug]);

  if (error) return <div className="client-error"><h1>Not found</h1><p className="muted">{error}</p></div>;
  if (!data) return <div className="center muted">Loading gallery…</div>;

  const idx = photos.findIndex((p) => p.id === open);
  const current = idx >= 0 ? photos[idx] : null;

  return (
    <div className="client">
      <header className="client-hero">
        {cover && <img className="client-cover" src={cover.image_url} alt="" />}
        <div className="client-hero-inner">
          <span className="client-by"><Icon name="camera" size={16} /> {data.photographer}</span>
          <h1>{data.title}</h1>
          {data.intro && <p>{data.intro}</p>}
          <span className="client-meta">
            {fmt.format(data.stats.photos)} photos
            {data.stats.first && ` · ${dateFmt.format(parseDay(data.stats.first))} – ${dateFmt.format(parseDay(data.stats.last))}`}
          </span>
        </div>
      </header>

      <nav className="client-bar" aria-label="Gallery sections">
        <div className="client-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "gallery"} className={tab === "gallery" ? "ctab active" : "ctab"} onClick={() => setTab("gallery")}>
            <Icon name="image" size={18} /> Gallery
          </button>
          <button role="tab" aria-selected={tab === "stats"} className={tab === "stats" ? "ctab active" : "ctab"} onClick={() => setTab("stats")}>
            <Icon name="bars" size={18} /> Behind the shots
          </button>
        </div>
        {tab === "gallery" && (
          <button className={onlyFavs ? "btn primary small" : "btn small"} aria-pressed={onlyFavs} onClick={() => setOnlyFavs(!onlyFavs)}>
            <Icon name="heart" size={16} /> My favourites ({myFavs})
          </button>
        )}
      </nav>

      <main className="client-body">
        {tab === "stats" ? (
          <Stats stats={data.stats} />
        ) : photos.length === 0 ? (
          <div className="empty card">
            <h2>{onlyFavs ? "No favourites yet" : "No photos yet"}</h2>
            <p className="muted">{onlyFavs ? "Tap the heart on any photo to save it here." : "Check back soon."}</p>
          </div>
        ) : (
          <>
            <p className="muted client-hint">Tap ♡ to mark your favourites. Open a photo to leave a note for {data.photographer}.</p>
            <div className="masonry">
              {photos.map((p) => (
                <figure key={p.id} className="tile" onClick={() => setOpen(p.id)}>
                  <img src={p.image_url} alt="" loading="lazy" style={{ aspectRatio: p.width && p.height ? `${p.width} / ${p.height}` : undefined }} />
                  <figcaption>{settingsLine(p)}</figcaption>
                  <Heart on={p.favorited} count={p.favorites} onClick={() => favorite(p)} />
                  <button className="sr-only" onClick={() => setOpen(p.id)}>Open photo</button>
                </figure>
              ))}
            </div>
          </>
        )}
      </main>

      <footer className="client-foot muted">Shared with Photography Analytics Dashboard</footer>

      {current && (
        <Viewer slug={slug} photo={current} photographer={data.photographer}
          onClose={() => setOpen(null)}
          onPrev={() => setOpen(photos[Math.max(0, idx - 1)].id)}
          onNext={() => setOpen(photos[Math.min(photos.length - 1, idx + 1)].id)}
          onFavorite={favorite} />
      )}
    </div>
  );
}
