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
  portfolio: () => request("/api/portfolio"),
  updatePortfolio: (body) => request("/api/portfolio", { method: "PUT", body: JSON.stringify(body) }),
  setPublished: (photo_ids, published) =>
    request("/api/portfolio/photos", { method: "POST", body: JSON.stringify({ photo_ids, published }) }),
  activity: () => request("/api/portfolio/activity"),
  markNotesRead: () => request("/api/portfolio/comments/read", { method: "POST" }),
  deleteNote: (id) => request(`/api/portfolio/comments/${id}`, { method: "DELETE" }),
  aiStatus: () => request("/api/ai/status"),
  aiAnalyze: (body = {}) => request("/api/ai/analyze", { method: "POST", body: JSON.stringify(body) }),
  aiPhoto: (id) => request(`/api/ai/photos/${id}`),
  aiAnalyzePhoto: (id) => request(`/api/ai/photos/${id}/analyze`, { method: "POST" }),
  aiJob: (id) => request(`/api/ai/jobs/${id}`),
  aiInsights: (f) => request(`/api/ai/insights${qs(f)}`),
  aiCoach: (f) => request(`/api/ai/coach${qs(f)}`),
  aiMakeCoach: (f) => request(`/api/ai/coach${qs(f)}`, { method: "POST" }),
  aiChat: (f, question, history) =>
    request(`/api/ai/chat${qs(f)}`, { method: "POST", body: JSON.stringify({ question, history }) }),
};

const enc = encodeURIComponent;
export const publicApi = {
  portfolio: (slug, visitor) => request(`/api/public/${enc(slug)}${qs({ visitor })}`),
  favorite: (slug, id, visitor_id, favorite) =>
    request(`/api/public/${enc(slug)}/photos/${id}/favorite`, { method: "POST", body: JSON.stringify({ visitor_id, favorite }) }),
  notes: (slug, id, visitor) => request(`/api/public/${enc(slug)}/photos/${id}/comments${qs({ visitor })}`),
  addNote: (slug, id, body) =>
    request(`/api/public/${enc(slug)}/photos/${id}/comments`, { method: "POST", body: JSON.stringify(body) }),
};
