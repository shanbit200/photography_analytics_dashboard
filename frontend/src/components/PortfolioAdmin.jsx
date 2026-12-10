import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Card, fmt } from "../charts.jsx";
import { Icon } from "../icons.jsx";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const asDate = (s) => new Date(s + (s.endsWith("Z") || /[+-]\d\d:\d\d$/.test(s) ? "" : "Z"));

function Settings({ settings, onSaved }) {
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => setForm(settings), [settings]);

  const link = `${window.location.origin}/p/${settings.slug}`;
  const dirty = ["title", "intro", "slug"].some((k) => (form[k] || "") !== (settings[k] || ""));

  const save = async (patch = {}) => {
    setSaving(true);
    setMsg(null);
    try {
      const body = { title: form.title, intro: form.intro || "", slug: form.slug, ...patch };
      onSaved(await api.updatePortfolio(body));
      setMsg({ ok: true, text: "Saved" });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  return (
    <Card icon={<Icon name="globe" />} title="Public portfolio" subtitle="Anyone with the link can view the photos you publish."
      className="portfolio-settings">
      <label className="switch-row big">
        <span>
          <strong>{settings.enabled ? "Portfolio is live" : "Portfolio is offline"}</strong>
          <small className="muted">{settings.enabled ? "Visitors can open your link." : "The link shows “not found” until you switch it on."}</small>
        </span>
        <input type="checkbox" className="switch" checked={settings.enabled} disabled={saving}
          onChange={(e) => save({ enabled: e.target.checked })} />
      </label>

      <div className="link-row">
        <Icon name="link" size={18} />
        <a href={link} target="_blank" rel="noreferrer" className="link-text">{link}</a>
        <button className="btn small" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
        <a className="btn small" href={link} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> Open</a>
      </div>

      <div className="form">
        <label>
          <span>Title</span>
          <input value={form.title || ""} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label>
          <span>Introduction</span>
          <textarea rows={3} value={form.intro || ""} maxLength={1000} onChange={(e) => setForm({ ...form, intro: e.target.value })} />
        </label>
        <label>
          <span>Link name</span>
          <div className="prefixed"><span className="muted">/p/</span>
            <input value={form.slug || ""} maxLength={48} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
          </div>
          <small className="muted">Changing it breaks links you've already shared.</small>
        </label>
        <div className="form-actions">
          {msg && <span className={msg.ok ? "success" : "error"}>{msg.text}</span>}
          <button className="btn primary" disabled={!dirty || saving} onClick={() => save()}>Save changes</button>
        </div>
      </div>
    </Card>
  );
}

export default function PortfolioAdmin({ go, onUnreadChange }) {
  const [settings, setSettings] = useState(null);
  const [activity, setActivity] = useState(null);

  const load = () => {
    api.portfolio().then(setSettings);
    api.activity().then((a) => {
      setActivity(a);
      if (a.totals.unread) api.markNotesRead().then(() => onUnreadChange?.(0));
    });
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const removeNote = async (id) => {
    if (!confirm("Delete this note?")) return;
    await api.deleteNote(id);
    load();
  };
  const unpublish = async (id) => {
    await api.setPublished([id], false);
    load();
  };

  if (!settings || !activity) return <div className="center muted">Loading portfolio…</div>;
  const t = activity.totals;

  return (
    <>
      <div className="page-head">
        <h2>Client Portfolio</h2>
        <p className="muted">Publish photos from Photo Explorer, share your link, and see what clients love.</p>
      </div>

      <div className="stats four">
        <div className="stat card"><span className="stat-label">Published photos</span><span className="stat-value">{fmt.format(t.published)}</span></div>
        <div className="stat card"><span className="stat-label">Client favourites</span><span className="stat-value">{fmt.format(t.favorites)}</span></div>
        <div className="stat card"><span className="stat-label">Visitors who favourited</span><span className="stat-value">{fmt.format(t.visitors)}</span></div>
        <div className="stat card"><span className="stat-label">Client notes</span><span className="stat-value">{fmt.format(t.comments)}</span>
          {t.unread > 0 && <span className="stat-sub">{t.unread} new</span>}</div>
      </div>

      <div className="portfolio-grid">
        <Settings settings={settings} onSaved={setSettings} />

        <Card icon={<Icon name="message" />} title="Client notes" subtitle="Private: only you can read these">
          <ul className="notes">
            {activity.comments.map((c) => (
              <li key={c.id} className={c.read ? "" : "unread"}>
                <img src={c.image_url} alt="" loading="lazy" />
                <div className="note-body">
                  <div className="note-head"><strong>{c.name}</strong><span className="muted">{when.format(asDate(c.created_at))}</span></div>
                  <p>{c.body}</p>
                  <small className="muted">on {c.filename}</small>
                </div>
                <button className="icon-btn small" onClick={() => removeNote(c.id)} aria-label="Delete note"><Icon name="trash" size={18} /></button>
              </li>
            ))}
            {activity.comments.length === 0 && <li className="muted empty-row">No notes yet. Visitors can leave one from any photo on your portfolio.</li>}
          </ul>
        </Card>

        <Card className="span-all" icon={<Icon name="heart" />} title="Published photos" subtitle="Sorted by client favourites"
          action={<a className="link" href="#/explorer" onClick={() => go("explorer")}>Publish more <Icon name="arrowRight" size={16} /></a>}>
          {activity.photos.length === 0 ? (
            <div className="empty-row">
              <p className="muted">Nothing published yet. Open <b>Photo Explorer</b>, click <b>Select</b>, choose photos and press <b>Publish to portfolio</b>.</p>
              <a className="btn primary" href="#/explorer" onClick={() => go("explorer")}>Choose photos</a>
            </div>
          ) : (
            <div className="pub-grid">
              {activity.photos.map((p) => (
                <figure key={p.id} className="pub-card">
                  <img src={p.image_url} alt="" loading="lazy" />
                  <figcaption>
                    <span className="pub-stats">
                      <span title="Favourites"><Icon name="heart" size={15} /> {p.favorites}</span>
                      <span title="Notes"><Icon name="message" size={15} /> {p.comments}</span>
                    </span>
                    <button className="btn ghost small" onClick={() => unpublish(p.id)}>Unpublish</button>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
