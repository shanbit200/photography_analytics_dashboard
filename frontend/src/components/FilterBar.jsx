const RANGES = [
  { id: "all", label: "All time" },
  { id: "365", label: "12 months" },
  { id: "90", label: "90 days" },
  { id: "30", label: "30 days" },
];

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function FilterBar({ filters, setFilters, options }) {
  const range = filters._range || "all";
  const setRange = (id) =>
    setFilters({ ...filters, _range: id, start: id === "all" ? undefined : isoDaysAgo(Number(id)), end: undefined });

  return (
    <div className="filterbar" role="toolbar" aria-label="Filters">
      <div className="segmented" role="group" aria-label="Date range">
        {RANGES.map((r) => (
          <button key={r.id} className={range === r.id ? "seg active" : "seg"} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
            {r.label}
          </button>
        ))}
      </div>
      <label className="select">
        <span className="sr-only">Camera</span>
        <select value={filters.camera || ""} onChange={(e) => setFilters({ ...filters, camera: e.target.value || undefined })}>
          <option value="">All cameras</option>
          {options.cameras.map((c) => (
            <option key={c.model} value={c.model}>{c.model} ({c.count})</option>
          ))}
        </select>
      </label>
      <label className="select">
        <span className="sr-only">Minimum rating</span>
        <select value={filters.min_rating || ""} onChange={(e) => setFilters({ ...filters, min_rating: e.target.value || undefined })}>
          <option value="">Any rating</option>
          {[5, 4, 3, 2, 1].map((r) => (
            <option key={r} value={r}>{"★".repeat(r)}{r < 5 ? " & up" : ""}</option>
          ))}
        </select>
      </label>
      {(filters.camera || filters.min_rating || range !== "all") && (
        <button className="btn ghost small" onClick={() => setFilters({})}>Reset</button>
      )}
    </div>
  );
}

export function cleanFilters(f) {
  const { _range, ...rest } = f; // eslint-disable-line no-unused-vars
  return rest;
}
