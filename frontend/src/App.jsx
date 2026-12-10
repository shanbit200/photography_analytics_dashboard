import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import Dashboard from "./components/Dashboard.jsx";
import Gallery from "./components/Gallery.jsx";
import ImportPanel from "./components/ImportPanel.jsx";
import Login from "./components/Login.jsx";
import FilterBar from "./components/FilterBar.jsx";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "gallery", label: "Gallery" },
  { id: "import", label: "Import" },
];

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [config, setConfig] = useState({ google: false, demo: false });
  const [tab, setTab] = useState("dashboard");
  const [filters, setFilters] = useState({});
  const [options, setOptions] = useState({ cameras: [] });
  const [version, setVersion] = useState(0); // bump to refetch after imports / edits

  useEffect(() => {
    api.config().then(setConfig).catch(() => {});
    api.me().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (user) api.filters().then(setOptions).catch(() => {});
  }, [user, version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  if (user === undefined) return <div className="center muted">Loading…</div>;
  if (user === null) return <Login config={config} onDemo={() => api.demoLogin().then(() => api.me()).then(setUser)} />;

  const empty = options.cameras.length === 0 && !options.first;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="13" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
          </span>
          <span className="brand-name">Photography Analytics Dashboard</span>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="user">
          {user.picture && <img src={user.picture} alt="" referrerPolicy="no-referrer" />}
          <span className="user-name">{user.name || user.email}</span>
          <button className="btn ghost" onClick={() => api.logout().then(() => setUser(null))}>Sign out</button>
        </div>
      </header>

      <main className="content">
        {tab !== "import" && !empty && <FilterBar filters={filters} setFilters={setFilters} options={options} />}
        {tab !== "import" && empty ? (
          <div className="empty card">
            <h2>No photos yet</h2>
            <p className="muted">Pick photos from your Google Photos library to start building analytics.</p>
            <button className="btn primary" onClick={() => setTab("import")}>Import from Google Photos</button>
          </div>
        ) : tab === "dashboard" ? (
          <Dashboard filters={filters} version={version} />
        ) : tab === "gallery" ? (
          <Gallery key={`${JSON.stringify(filters)}-${version}`} filters={filters} version={version} onChange={refresh} />
        ) : (
          <ImportPanel user={user} onImported={refresh} />
        )}
      </main>
    </div>
  );
}
