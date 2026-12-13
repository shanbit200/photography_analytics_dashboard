import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { dateFmt, parseDay } from "./charts.jsx";
import { GooglePhotosLogo, Icon } from "./icons.jsx";
import Overview from "./components/Overview.jsx";
import { CameraPage, ExposurePage, HeatmapPage, TrendsPage } from "./components/Pages.jsx";
import Gallery from "./components/Gallery.jsx";
import ImportPanel from "./components/ImportPanel.jsx";
import PortfolioAdmin from "./components/PortfolioAdmin.jsx";
import AIAnalytics from "./components/AIAnalytics.jsx";
import Login from "./components/Login.jsx";

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: "home" },
  { id: "ai", label: "AI Analytics", icon: "sparkles", tag: "New" },
  { id: "cameras", label: "Camera Analytics", icon: "camera" },
  { id: "exposure", label: "Exposure Analytics", icon: "sliders" },
  { id: "trends", label: "Timeline & Trends", icon: "trend" },
  { id: "heatmap", label: "Photography Heatmap", icon: "grid" },
  { id: "explorer", label: "Photo Explorer", icon: "image" },
  { id: "portfolio", label: "Client Portfolio", icon: "globe" },
];
const PAGES = new Set([...NAV.map((n) => n.id), "import"]);
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const pageFromHash = () => {
  const p = window.location.hash.replace(/^#\/?/, "");
  return PAGES.has(p) ? p : "dashboard";
};

function Brand() {
  return (
    <div className="brand">
      <span className="logo"><Icon name="camera" size={22} /></span>
      <span className="brand-text">
        <span className="brand-name">Photography Analytics</span>
        <span className="brand-sub">Dashboard</span>
      </span>
    </div>
  );
}

function Sidebar({ page, go, user, imports, open, onClose, unread }) {
  const last = imports[0];
  return (
    <>
      <div className={open ? "scrim show" : "scrim"} onClick={onClose} />
      <aside className={open ? "sidebar open" : "sidebar"} aria-label="Main navigation">
        <div className="sidebar-top">
          <Brand />
          <button className="icon-btn only-mobile" onClick={onClose} aria-label="Close menu"><Icon name="close" /></button>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={page === n.id ? "nav-item active" : "nav-item"}
              aria-current={page === n.id ? "page" : undefined} onClick={() => go(n.id)}>
              <Icon name={n.icon} /> <span>{n.label}</span>
              {n.tag && <span className="nav-new">{n.tag}</span>}
              {n.id === "portfolio" && unread > 0 && <span className="nav-badge" aria-label={`${unread} new notes`}>{unread}</span>}
            </a>
          ))}
          <div className="nav-sep" />
          <a href="#/import" className={page === "import" ? "nav-item active" : "nav-item"} onClick={() => go("import")}>
            <Icon name="upload" /> <span>Import Photos</span>
          </a>
        </nav>
        <div className="connect-card">
          <div className="connect-head">
            <GooglePhotosLogo size={26} />
            <div>
              <div className="connect-title">Google Photos</div>
              {user.demo
                ? <div className="connect-status demo"><span className="pip" /> Demo data</div>
                : <div className="connect-status"><span className="pip" /> Connected</div>}
            </div>
          </div>
          {last && (
            <p className="connect-meta">
              Last import: {dateFmt.format(parseDay(last.date))}<br />{last.count.toLocaleString()} photos
            </p>
          )}
          <a className="btn connect-btn" href="#/import" onClick={() => go("import")}>Import More Photos</a>
        </div>
      </aside>
    </>
  );
}

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const initials = (user.name || user.email || "?").split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="user-menu">
      <button className="avatar-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu">
        {user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : <span className="avatar-fallback">{initials}</span>}
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="menu" role="menu" onMouseLeave={() => setOpen(false)}>
          <div className="menu-head">
            <strong>{user.name || "Signed in"}</strong>
            {user.email && <span className="muted">{user.email}</span>}
          </div>
          <button role="menuitem" className="menu-item" onClick={onLogout}><Icon name="logout" size={18} /> Sign out</button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [config, setConfig] = useState({ google: false, demo: false });
  const [page, setPage] = useState(pageFromHash);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filters, setFilters] = useState({ year: "", camera: "" });
  const [options, setOptions] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [imports, setImports] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [version, setVersion] = useState(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api.config().then(setConfig).catch(() => {});
    api.me().then(setUser).catch(() => setUser(null));
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Library-wide data: filter options, import history, featured photos.
  useEffect(() => {
    if (!user) return;
    api.filters().then((o) => {
      setOptions(o);
      // Default to the most recent year, like "your photography story for 2026".
      setFilters((f) => (f.year === "" && o.years?.length ? { ...f, year: String(o.years[0]) } : f));
    }).catch(() => setOptions({ cameras: [], years: [] }));
    api.imports().then(setImports).catch(() => {});
    api.activity().then((a) => setUnread(a.totals.unread)).catch(() => {});
    api.photos({ sort: "rating", page_size: 4 }).then((d) => setFeatured(d.items)).catch(() => {});
  }, [user, version]);

  const query = useMemo(() => ({
    start: filters.year && filters.year !== "all" ? `${filters.year}-01-01` : undefined,
    end: filters.year && filters.year !== "all" ? `${filters.year}-12-31` : undefined,
    camera: filters.camera || undefined,
  }), [filters]);

  useEffect(() => {
    if (!user || !options || filters.year === "" && options.years?.length) return;
    let live = true;
    setAnalytics(null);
    api.analytics({ ...query, tz: TZ }).then((d) => live && setAnalytics(d)).catch(() => {});
    return () => { live = false; };
  }, [user, options, query, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const go = (p) => { setPage(p); setMenuOpen(false); window.scrollTo(0, 0); };

  if (user === undefined) return <div className="center muted">Loading…</div>;
  if (user === null) return <Login config={config} onDemo={() => api.demoLogin().then(() => api.me()).then(setUser)} />;

  const empty = options && options.cameras.length === 0 && !options.first;
  const firstName = (user.name || "Photographer").split(" ")[0];
  const yearLabel = filters.year && filters.year !== "all" ? filters.year : "all years";
  const banner = featured.find((p) => (p.width || 1) >= (p.height || 1)) || featured[0];
  const showFilters = !["import", "explorer", "portfolio"].includes(page) && !empty;

  return (
    <div className="shell">
      <Sidebar page={page} go={go} user={user} imports={imports} open={menuOpen} onClose={() => setMenuOpen(false)} unread={unread} />
      <div className="main">
        <header className="hero">
          {banner && <div className="hero-bg" style={{ backgroundImage: `url(${banner.image_url})` }} aria-hidden="true" />}
          <button className="icon-btn only-mobile menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <div className="hero-text">
            {page === "ai" ? (
              <><h1>AI Analytics</h1><p>What AI sees in your photography for {yearLabel}</p></>
            ) : (
              <><h1>Hello, {firstName}!</h1><p>Here's your photography story for {yearLabel}</p></>
            )}
          </div>
          <UserMenu user={user} onLogout={() => api.logout().then(() => setUser(null))} />
        </header>

        {showFilters && (
          <div className="toolbar" role="toolbar" aria-label="Filters">
            <label className="pill-select">
              <Icon name="calendar" size={18} />
              <span className="sr-only">Year</span>
              <select value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })}>
                <option value="all">All years</option>
                {(options?.years || []).map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <Icon name="chevronDown" size={16} className="pill-caret" />
            </label>
            <label className="pill-select">
              <Icon name="camera" size={18} />
              <span className="sr-only">Camera</span>
              <select value={filters.camera} onChange={(e) => setFilters({ ...filters, camera: e.target.value })}>
                <option value="">All cameras</option>
                {(options?.cameras || []).map((c) => <option key={c.model} value={c.model}>{c.model}</option>)}
              </select>
              <Icon name="chevronDown" size={16} className="pill-caret" />
            </label>
            {analytics?.kpis.last_import && (
              <span className="updated"><Icon name="clock" size={16} /> Last updated: {dateFmt.format(parseDay(analytics.kpis.last_import))}</span>
            )}
          </div>
        )}

        <main className="content">
          {empty && page !== "import" ? (
            <div className="empty card">
              <h2>No photos yet</h2>
              <p className="muted">Pick photos from your Google Photos library to start building analytics.</p>
              <a className="btn primary" href="#/import" onClick={() => go("import")}>Import from Google Photos</a>
            </div>
          ) : page === "import" ? (
            <ImportPanel user={user} onImported={refresh} />
          ) : page === "portfolio" ? (
            <PortfolioAdmin go={go} onUnreadChange={setUnread} />
          ) : page === "ai" ? (
            <AIAnalytics query={query} tz={TZ} go={go} />
          ) : page === "explorer" ? (
            <Gallery key={version} query={{ camera: query.camera }} cameras={options?.cameras || []} onChange={refresh} />
          ) : !analytics ? (
            <div className="center muted">Crunching numbers…</div>
          ) : analytics.kpis.photos === 0 ? (
            <div className="empty card"><h2>No photos match these filters</h2><p className="muted">Try another year or camera.</p></div>
          ) : page === "cameras" ? (
            <CameraPage data={analytics} />
          ) : page === "exposure" ? (
            <ExposurePage data={analytics} />
          ) : page === "trends" ? (
            <TrendsPage data={analytics} />
          ) : page === "heatmap" ? (
            <HeatmapPage data={analytics} />
          ) : (
            <Overview data={analytics} imports={imports} featured={featured} go={go} year={filters.year} />
          )}
        </main>
      </div>
    </div>
  );
}
