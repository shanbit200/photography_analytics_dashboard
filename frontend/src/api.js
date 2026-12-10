async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail || detail;
    } catch {
      /* not JSON */
    }
    const err = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const api = {
  config: () => request("/api/config"),
  me: () => request("/api/me"),
  demoLogin: () => request("/auth/demo", { method: "POST" }),
  logout: () => request("/auth/logout", { method: "POST" }),
  filters: () => request("/api/filters"),
  imports: () => request("/api/imports"),
  analytics: (f) => request(`/api/analytics${qs(f)}`),
  photos: (f) => request(`/api/photos${qs(f)}`),
  ratePhoto: (id, rating) => request(`/api/photos/${id}`, { method: "PATCH", body: JSON.stringify({ rating }) }),
  deletePhoto: (id) => request(`/api/photos/${id}`, { method: "DELETE" }),
  newPickerSession: () => request("/api/picker/sessions", { method: "POST" }),
  pollPickerSession: (id) => request(`/api/picker/sessions/${id}`),
  startImport: (id) => request(`/api/picker/sessions/${id}/import`, { method: "POST" }),
  importJob: (id) => request(`/api/picker/jobs/${id}`),
};
