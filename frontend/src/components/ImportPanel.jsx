import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const parseInterval = (s) => Math.max(2000, (parseFloat(s) || 3) * 1000);

export default function ImportPanel({ user, onImported }) {
  const [phase, setPhase] = useState("idle"); // idle | picking | importing | done | error
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const cancelled = useRef(false);

  useEffect(() => () => { cancelled.current = true; }, []);

  const start = async () => {
    setError(null);
    setJob(null);
    // Open the window synchronously (inside the click) so popup blockers allow it.
    const win = window.open("about:blank", "google-photos-picker", "width=1100,height=800");
    try {
      const session = await api.newPickerSession();
      if (win) win.location.href = session.pickerUri;
      else window.open(session.pickerUri, "_blank");
      setPhase("picking");

      const interval = parseInterval(session.pollInterval);
      const deadline = Date.now() + 30 * 60 * 1000;
      while (!cancelled.current && Date.now() < deadline) {
        await sleep(interval);
        const s = await api.pollPickerSession(session.id);
        if (s.mediaItemsSet) break;
      }
      if (cancelled.current) return;

      setPhase("importing");
      let j = await api.startImport(session.id);
      setJob(j);
      while (!cancelled.current && (j.status === "pending" || j.status === "running")) {
        await sleep(1500);
        j = await api.importJob(j.id);
        setJob(j);
      }
      if (j.status === "error") throw new Error(j.error || "Import failed");
      setPhase("done");
      onImported();
    } catch (e) {
      if (win && !win.closed) win.close();
      setError(e.message);
      setPhase("error");
    }
  };

  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;

  return (
    <>
    <div className="page-head">
      <h2>Import Photos</h2>
      <p className="muted">Bring photos in from Google Photos. Only the photos you pick are shared with this app.</p>
    </div>
    <div className="import">
      <section className="card import-card">
        <h2>Import from Google Photos</h2>
        <p className="muted">
          Google Photos opens in a new window. Select the photos you want to analyse and press <b>Done</b>. Their
          camera metadata (camera, focal length, aperture, shutter, ISO) is stored along with a {""}
          resized copy of each image.
        </p>
        {user.demo ? (
          <p className="note">You're exploring demo data. Sign out and sign in with Google to import your own photos.</p>
        ) : (
          <button className="btn primary" onClick={start} disabled={phase === "picking" || phase === "importing"}>
            {phase === "picking" ? "Waiting for your selection…" : phase === "importing" ? "Importing…" : "Choose photos"}
          </button>
        )}

        {phase === "picking" && (
          <p className="muted">Finish picking in the Google Photos window. This page will continue automatically.</p>
        )}
        {job && (
          <div className="progress-wrap">
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-bar" style={{ width: `${pct}%` }} />
            </div>
            <span className="muted">
              {job.done} / {job.total} photos{job.skipped ? ` · ${job.skipped} videos skipped` : ""}
            </span>
          </div>
        )}
        {phase === "done" && <p className="success">✓ Import complete. Head to the Dashboard to see your stats.</p>}
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card import-card">
        <h3>How it works</h3>
        <ul className="muted bullets">
          <li>Uses the Google Photos <b>Picker API</b>, so the app only ever sees photos you choose.</li>
          <li>Picking the same photo again updates its metadata instead of duplicating it.</li>
          <li>Capture times come from Google Photos in UTC.</li>
          <li>Removing a photo here never deletes it from Google Photos.</li>
        </ul>
      </section>
    </div>
    </>
  );
}
