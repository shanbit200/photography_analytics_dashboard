import { useState } from "react";
import { GooglePhotosLogo, Icon } from "../icons.jsx";

export default function Login({ config, onDemo }) {
  const [busy, setBusy] = useState(false);
  const error = new URLSearchParams(window.location.search).get("error");

  return (
    <div className="login">
      <div className="login-card card">
        <div className="brand big">
          <span className="logo"><Icon name="camera" size={24} /></span>
          <span className="brand-text">
            <span className="brand-name">Photography Analytics</span>
            <span className="brand-sub">Dashboard</span>
          </span>
        </div>
        <h1>Analytics for your photography</h1>
        <p className="muted">
          Pick photos from Google Photos and see how you shoot: cameras, focal lengths, apertures, ISO, shutter speeds
          and when you take your pictures.
        </p>
        {error && <p className="error">Sign-in was cancelled ({error}).</p>}
        <div className="login-actions">
          {config.google ? (
            <a className="btn primary" href="/auth/login"><GooglePhotosLogo size={20} /> Sign in with Google</a>
          ) : (
            <p className="note">Google sign-in isn't configured on this server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.</p>
          )}
          {config.demo && (
            <button className="btn" disabled={busy} onClick={() => { setBusy(true); onDemo().finally(() => setBusy(false)); }}>
              {busy ? "Loading demo…" : "Explore with demo data"}
            </button>
          )}
        </div>
        <p className="fine">
          Read-only access: the app only sees photos you explicitly pick. It caches a resized copy so images keep working
          after Google's temporary links expire.
        </p>
      </div>
    </div>
  );
}
