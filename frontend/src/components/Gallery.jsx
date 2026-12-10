import { useEffect, useState } from "react";
import { api } from "../api.js";

const PAGE = 48;
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export const shutterLabel = (s) => (s == null ? null : s >= 1 ? `${s}s` : `1/${Math.round(1 / s)}s`);

function Stars({ value, onChange }) {
  return (
    <div className="stars" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={n <= (value || 0) ? "star on" : "star"} onClick={() => onChange(value === n ? 0 : n)}>★</button>
      ))}
    </div>
  );
}

function Lightbox({ photo, onClose, onPrev, onNext, onRate, onDelete }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onPrev();
      if (e.key === "ArrowRight") onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const meta = [
    ["Camera", [photo.camera_make, photo.camera_model].filter(Boolean).join(" ")],
    ["Focal length", photo.focal_length && `${+photo.focal_length.toFixed(1)}mm`],
    ["Aperture", photo.aperture && `f/${photo.aperture}`],
    ["Shutter", shutterLabel(photo.exposure_time)],
    ["ISO", photo.iso],
    ["Dimensions", photo.width && `${photo.width} × ${photo.height} (${((photo.width * photo.height) / 1e6).toFixed(1)} MP)`],
    ["Captured", photo.taken_at && `${dateFmt.format(new Date(photo.taken_at + (photo.taken_at.endsWith("Z") || photo.taken_at.includes("+") ? "" : "Z")))} UTC`],
  ];

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={photo.filename} onClick={onClose}>
      <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-img">
          <img src={photo.image_url} alt={photo.filename || ""} />
          <button className="lb-nav prev" onClick={onPrev} aria-label="Previous">‹</button>
          <button className="lb-nav next" onClick={onNext} aria-label="Next">›</button>
        </div>
        <aside className="lightbox-meta">
          <div className="lb-head">
            <h3 title={photo.filename}>{photo.filename}</h3>
            <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <Stars value={photo.rating} onChange={(r) => onRate(photo, r)} />
          <dl>
            {meta.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <button className="btn danger small" onClick={() => { if (confirm("Remove this photo from the dashboard? (It stays in Google Photos.)")) onDelete(photo); }}>
            Remove from dashboard
          </button>
        </aside>
      </div>
    </div>
  );
}

export default function Gallery({ query, cameras, onChange }) {
  const [camera, setCamera] = useState(query.camera || "");
  const [minRating, setMinRating] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null); // index into items

  useEffect(() => {
    let live = true;
    setLoading(true);
    api.photos({ camera, min_rating: minRating, sort, page, page_size: PAGE })
      .then((d) => {
        if (!live) return;
        setTotal(d.total);
        setItems((prev) => (page === 1 ? d.items : [...prev, ...d.items]));
      })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [camera, minRating, sort, page]);

  const rate = async (photo, rating) => {
    const updated = await api.ratePhoto(photo.id, rating);
    setItems((all) => all.map((p) => (p.id === updated.id ? updated : p)));
  };
  const remove = async (photo) => {
    await api.deletePhoto(photo.id);
    setOpen(null);
    onChange();
  };

  return (
    <div>
      <div className="page-head">
        <h2>Photo Explorer</h2>
        <p className="muted">Browse, rate and inspect the camera settings of every imported photo.</p>
      </div>
      <div className="gallery-head">
        <label className="pill-select">
          <span className="sr-only">Camera</span>
          <select value={camera} onChange={(e) => { setCamera(e.target.value); setPage(1); }}>
            <option value="">All cameras</option>
            {cameras.map((c) => <option key={c.model} value={c.model}>{c.model}</option>)}
          </select>
        </label>
        <label className="pill-select">
          <span className="sr-only">Minimum rating</span>
          <select value={minRating} onChange={(e) => { setMinRating(e.target.value); setPage(1); }}>
            <option value="">Any rating</option>
            {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{"★".repeat(r)}{r < 5 ? " & up" : ""}</option>)}
          </select>
        </label>
        <label className="pill-select">
          <span className="sr-only">Sort</span>
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="rating">Highest rated</option>
          </select>
        </label>
        <span className="muted count">{total.toLocaleString()} photos</span>
      </div>
      <div className="gallery">
        {items.map((p, i) => (
          <button key={p.id} className="thumb" onClick={() => setOpen(i)} aria-label={p.filename}>
            <img src={p.image_url} alt="" loading="lazy" />
            <span className="thumb-meta">
              {[p.focal_length && `${Math.round(p.focal_length)}mm`, p.aperture && `f/${p.aperture}`, shutterLabel(p.exposure_time), p.iso && `ISO ${p.iso}`].filter(Boolean).join(" · ")}
            </span>
            {p.rating ? <span className="thumb-rating">{"★".repeat(p.rating)}</span> : null}
          </button>
        ))}
      </div>
      {items.length < total && (
        <div className="center">
          <button className="btn" disabled={loading} onClick={() => setPage(page + 1)}>{loading ? "Loading…" : "Load more"}</button>
        </div>
      )}
      {open !== null && items[open] && (
        <Lightbox
          photo={items[open]}
          onClose={() => setOpen(null)}
          onPrev={() => setOpen((i) => Math.max(0, i - 1))}
          onNext={() => setOpen((i) => Math.min(items.length - 1, i + 1))}
          onRate={rate}
          onDelete={remove}
        />
      )}
    </div>
  );
}
