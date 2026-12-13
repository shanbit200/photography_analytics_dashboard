import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api.js";
import { Card, ChartCard, ShareBars, TooltipBox, dateFmt, fmt } from "../charts.jsx";
import { Icon } from "../icons.jsx";

const SUGGESTIONS = ["Which settings give me my best night shots?", "What should I shoot more of?",
  "Why do some photos score lower?", "When is my best light?"];

/** Renders **bold** spans without HTML injection. */
function Bold({ text }) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : <Fragment key={i}>{part}</Fragment>));
}

/** Minimal markdown: paragraphs, "- " bullets and **bold**. */
function Rich({ text }) {
  const blocks = [];
  text.split("\n").forEach((line) => {
    const t = line.trim();
    if (!t) return;
    if (/^[-*•] /.test(t)) {
      const last = blocks[blocks.length - 1];
      if (last?.list) last.items.push(t.slice(2));
      else blocks.push({ list: true, items: [t.slice(2)] });
    } else blocks.push({ list: false, text: t });
  });
  return blocks.map((b, i) => (b.list
    ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Bold text={it} /></li>)}</ul>
    : <p key={i}><Bold text={b.text} /></p>));
}

function Kpi({ tone, icon, label, value, text, children }) {
  return (
    <div className={`kpi tone-${tone}`}>
      <span className="kpi-icon"><Icon name={icon} size={24} /></span>
      <div className="kpi-body">
        <div className="kpi-label">{label}</div>
        <div className={text ? "kpi-value text" : "kpi-value"}>{value ?? "—"}</div>
        <div className="kpi-sub">{children}</div>
      </div>
    </div>
  );
}

function AnalysisStrip({ status, onStart, onRedo, starting }) {
  const job = status.job;
  const running = job && ["pending", "running"].includes(job.status);
  const pct = running && job.total ? Math.round((job.done / job.total) * 100) : Math.round((status.analysed / (status.total || 1)) * 100);
  const next = Math.min(status.pending, status.max_per_run);
  return (
    <div className="ai-strip" role="status">
      <Icon name="sparkles" size={22} />
      <div className="ai-strip-text">
        {running ? (
          <><strong>Analysing photos… {fmt.format(job.done)} of {fmt.format(job.total || next)}</strong>
            <small>You can keep using the app while this runs.</small></>
        ) : (
          <><strong>{fmt.format(status.analysed)} of {fmt.format(status.total)} photos analysed</strong>
            <small>
              {status.pending ? `${fmt.format(status.pending)} of your photos aren't analysed yet` : "Every photo in your library is analysed"}
              {status.last_run && ` · last run ${dateFmt.format(new Date(status.last_run))}`}
              {` · ${status.demo ? "demo analysis, no API key used" : `${status.provider} ${status.model}`}`}
            </small></>
        )}
        {job?.status === "error" && job.error && <small className="ai-strip-error">Last run failed: {job.error}</small>}
      </div>
      <span className="grow-x" />
      <div className="progress" aria-hidden="true"><div className="progress-bar" style={{ width: `${pct}%` }} /></div>
      {!running && status.pending > 0 && (
        <button className="btn" onClick={onStart} disabled={starting}>
          <Icon name="sparkles" size={16} /> Analyse {fmt.format(next)} photo{next === 1 ? "" : "s"}
        </button>
      )}
      {!running && status.analysed > 0 && (
        <button className="btn ghost-light" onClick={onRedo} disabled={starting} title="Run the AI again on every photo, e.g. after changing the model">
          Re-analyse all
        </button>
      )}
    </div>
  );
}

function ScoreHistogram({ data }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -10 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fill: "var(--text-2)", fontSize: 12 }} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--text-2)", fontSize: 12 }} width={46} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<TooltipBox labelFormatter={(l) => `Score ${l}`} />} />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.label} fill={Number(d.label) >= 7 ? "var(--series-strong)" : "var(--series-1)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function ValueBars({ rows, value, max, suffix = "", alt = false }) {
  return (
    <ul className="share-bars">
      {rows.map((r) => (
        <li key={r.label} title={r.count ? `${fmt.format(r.count)} photos` : undefined}>
          <span className="share-label">{r.label}</span>
          <span className="share-track"><span className={alt ? "share-fill alt" : "share-fill"} style={{ width: `${(value(r) / max) * 100}%` }} /></span>
          <span className="share-pct">{value(r)}{suffix}</span>
        </li>
      ))}
    </ul>
  );
}

function Coach({ query, analysed, demo }) {
  const [coach, setCoach] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const make = useCallback(() => {
    setBusy(true);
    setError("");
    api.aiMakeCoach(query).then((d) => setCoach(d.coach)).catch((e) => setError(e.message)).finally(() => setBusy(false));
  }, [query]);
  useEffect(() => {
    let live = true;
    setCoach(undefined);
    api.aiCoach(query).then((d) => {
      if (!live) return;
      setCoach(d.coach);
      if (!d.coach && analysed > 0) make();
    }).catch(() => live && setCoach(null));
    return () => { live = false; };
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const stale = coach && coach.photos !== analysed;
  return (
    <Card title="AI Coach" icon={<Icon name="sparkles" />} className="coach"
      subtitle={coach ? `Written from ${fmt.format(coach.photos)} analysed photos${stale ? " · new photos since then" : ""}` : "A summary of your shooting style"}
      action={<button className="btn ghost small" onClick={make} disabled={busy}>{busy ? "Writing…" : "Regenerate"}</button>}>
      {error && <p className="error-text">{error}</p>}
      {!coach ? (
        <p className="muted">{busy || coach === undefined ? "Your coach is reading your photos…" : "No summary yet."}</p>
      ) : (
        <>
          <p className="lead"><Bold text={coach.summary} /></p>
          <div className="coach-cards">
            <div className="coach-card cc-good"><h4><Icon name="check" size={16} strokeWidth={2} /> Strength</h4><p><Bold text={coach.strength} /></p></div>
            <div className="coach-card cc-opp"><h4><Icon name="activity" size={16} strokeWidth={2} /> Opportunity</h4><p><Bold text={coach.opportunity} /></p></div>
            <div className="coach-card cc-try"><h4><Icon name="arrowRight" size={16} strokeWidth={2} /> Try next</h4><p><Bold text={coach.try_next} /></p></div>
          </div>
          {demo && <p className="muted small-note">Demo mode: written from your stats without calling an AI service.</p>}
        </>
      )}
    </Card>
  );
}

function Chat({ query }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  useEffect(() => { setMsgs([]); }, [query]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [msgs]);

  const ask = (q) => {
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs.filter((m) => !m.error).slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setText("");
    setBusy(true);
    api.aiChat(query, question, history)
      .then((d) => setMsgs((m) => [...m, { role: "assistant", text: d.answer }]))
      .catch((e) => setMsgs((m) => [...m, { role: "assistant", text: e.message, error: true }]))
      .finally(() => setBusy(false));
  };

  return (
    <Card title="Ask About Your Photos" icon={<Icon name="message" />} subtitle="Answers use your library's settings and AI tags">
      <div className="chat">
        <div className="chat-log" aria-live="polite">
          {msgs.map((m, i) => (
            <div key={i} className={`bubble ${m.role === "user" ? "me" : "ai"}${m.error ? " err" : ""}`}>
              {m.role === "user" ? m.text : <Rich text={m.text} />}
            </div>
          ))}
          {busy && <div className="bubble ai typing">Thinking…</div>}
          <div ref={endRef} />
        </div>
        {msgs.length === 0 && (
          <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
        )}
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <label className="sr-only" htmlFor="ai-q">Question</label>
          <input id="ai-q" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Ask anything about your photography…" />
          <button className="btn primary" disabled={busy || !text.trim()} aria-label="Send question"><Icon name="arrowRight" size={18} /></button>
        </form>
      </div>
    </Card>
  );
}

function Picks({ picks }) {
  const [published, setPublished] = useState({});
  const [all, setAll] = useState(false);
  const shown = all ? picks : picks.slice(0, 4);
  const publish = (id) => {
    setPublished((p) => ({ ...p, [id]: "busy" }));
    api.setPublished([id], true).then(() => setPublished((p) => ({ ...p, [id]: true })))
      .catch(() => setPublished((p) => ({ ...p, [id]: false })));
  };
  return (
    <Card title="AI Picks for Your Portfolio" icon={<Icon name="heart" />} subtitle="Highest-scoring photos that aren't on your client portfolio yet"
      action={picks.length > 4 && <button className="btn ghost small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${picks.length - 4} more`}</button>}>
      {picks.length === 0 ? <p className="muted">Every top photo is already on your portfolio.</p> : (
        <div className="picks">
          {shown.map((p) => (
            <article className="pick" key={p.id}>
              <div className="pick-img">
                <img src={p.image_url} alt={p.title} loading="lazy" />
                <span className="score-badge"><Icon name="sparkles" size={13} strokeWidth={2.2} /> {p.score.toFixed(1)}</span>
              </div>
              <div className="pick-body">
                <strong>{p.title}</strong>
                <p>{p.caption}</p>
                <div className="tags">{p.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
                {published[p.id] === true ? (
                  <span className="pick-done"><Icon name="check" size={15} /> On your portfolio</span>
                ) : (
                  <button className="btn small primary-soft" onClick={() => publish(p.id)} disabled={published[p.id] === "busy"}>
                    <Icon name="globe" size={15} /> Publish to portfolio
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function AIAnalytics({ query, tz, go }) {
  const [status, setStatus] = useState(null);
  const [data, setData] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const zoned = useMemo(() => ({ ...query, tz }), [query, tz]);

  const loadStatus = useCallback(() => api.aiStatus().then(setStatus).catch((e) => setError(e.message)), []);
  useEffect(() => { loadStatus(); }, [loadStatus]);

  useEffect(() => {
    let live = true;
    setData(null);
    api.aiInsights({ ...query, tz }).then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [query, tz, version]);

  // Poll the running job, then refresh everything when it finishes.
  const job = status?.job;
  const running = job && ["pending", "running"].includes(job.status);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      api.aiJob(job.id).then((j) => {
        setStatus((s) => ({ ...s, job: j }));
        if (!["pending", "running"].includes(j.status)) {
          loadStatus();
          setVersion((v) => v + 1);
        }
      }).catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [running, job?.id, loadStatus]);

  const start = (body = {}) => {
    setStarting(true);
    setError("");
    api.aiAnalyze(body).then((j) => setStatus((s) => ({ ...s, job: j }))).catch((e) => setError(e.message)).finally(() => setStarting(false));
  };

  if (!status) return <div className="center muted">{error || "Loading AI Analytics…"}</div>;

  if (!status.configured) {
    return (
      <div className="empty card ai-setup">
        <Icon name="sparkles" size={32} />
        <h2>Connect an AI service</h2>
        <p className="muted">
          AI Analytics uses the {status.provider} API to look at each photo. In Heroku, open your app's
          Settings → Config Vars and add <code>{status.provider === "Anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"}</code>.
          The app restarts by itself, then come back here.
        </p>
      </div>
    );
  }

  const k = data?.kpis;
  return (
    <div className="ai-page">
      <AnalysisStrip status={status} onStart={() => start()} starting={starting}
        onRedo={() => {
          const n = Math.min(status.total, status.max_per_run);
          if (confirm(`Re-analyse ${n} photos? This replaces their current AI results${status.demo ? "" : ` and is billed by ${status.provider}`}.`)) start({ redo: true });
        }} />
      {error && <p className="error-text">{error}</p>}

      {!data ? <div className="center muted">Reading AI results…</div> : !data.analysed ? (
        <div className="empty card">
          <h2>{status.analysed ? "No analysed photos match these filters" : "No photos analysed yet"}</h2>
          <p className="muted">
            {status.analysed ? "Try another year or camera, or analyse your newest photos."
              : "Click Analyse to have AI score, tag and describe the photos already in your library. You can also analyse single photos or a selection in Photo Explorer."}
          </p>
        </div>
      ) : (
        <div className="ai-grid">
          <div className="ai-main">
            <div className="kpis card">
              <Kpi tone="green" icon="sparkles" label="Avg. Quality Score" value={<>{k.avg_score}<span className="kpi-unit">/10</span></>}>
                {k.score_change == null ? `${fmt.format(data.analysed)} photos` : k.score_change === 0 ? `Same as ${k.compare_label.replace(/^vs /, "")}` : (
                  <span className={k.score_change >= 0 ? "change up" : "change down"}>
                    <Icon name={k.score_change >= 0 ? "arrowUp" : "arrowDown"} size={14} strokeWidth={2.2} />
                    {k.score_change >= 0 ? "+" : ""}{k.score_change} {k.compare_label}
                  </span>
                )}
              </Kpi>
              <Kpi tone="violet" icon="image" label="Top Genre" value={k.top_genre} text>{k.top_genre_share}% of photos</Kpi>
              <Kpi tone="blue" icon="check" label="Keeper Rate" value={`${k.keeper_rate}%`}>Score 7 or more</Kpi>
              <Kpi tone="amber" icon="sun" label="Best Light" value={k.best_light || "—"} text>
                {k.best_light ? `Avg. score ${k.best_light_score}` : "Needs more photos"}
              </Kpi>
            </div>

            <Coach query={zoned} analysed={data.analysed} demo={status.demo} />

            <div className="ai-row">
              <ChartCard title="Subjects & Genres" subtitle="Detected by AI in each photo" icon={<Icon name="grid" />} data={data.genres}>
                <ShareBars data={data.genres} limit={6} />
              </ChartCard>
              <div className="stack">
                <ChartCard title="Quality Score Distribution" subtitle="Photos per AI score, 1–10 · darker bars are keepers (7+)" icon={<Icon name="bars" />}
                  data={data.scores} labelFormatter={(l) => `Score ${l}`}>
                  <ScoreHistogram data={data.scores} />
                </ChartCard>
                <Card title="Colour & Mood" subtitle="Your most common colours and the moods AI detects" icon={<Icon name="sun" />}>
                  <div className="palette">
                    {data.palette.map((c) => (
                      <span className="swatch-col" key={c.hex} title={`${c.name} · ${c.share}% of colours`}>
                        <span className="swatch-lg" style={{ background: c.hex }} /><small>{c.name}</small>
                      </span>
                    ))}
                  </div>
                  <div className="moods">{data.moods.map((m) => <span className="mood" key={m.label}>{m.label} <b>{m.share}%</b></span>)}</div>
                </Card>
              </div>
            </div>

            <Picks key={`${query.start}-${query.camera}-${version}`} picks={data.picks} />
          </div>

          <aside className="ai-side">
            <Chat query={zoned} />
            <Card title="Composition Check" subtitle="Share of photos passing each check" icon={<Icon name="aperture" />}>
              <ValueBars rows={data.checks} value={(r) => r.pct} max={100} suffix="%" />
            </Card>
            <Card title="Quality by Camera" subtitle="Average AI score per body" icon={<Icon name="camera" />}>
              <ValueBars rows={data.cameras} value={(r) => r.score.toFixed(1)} max={10} alt />
            </Card>
            <p className="model-note"><Icon name="sparkles" size={14} /> Scores and tags are AI estimates; your own star ratings are kept separately.
              {" "}<a href="#/explorer" onClick={() => go("explorer")}>Open Photo Explorer</a></p>
          </aside>
        </div>
      )}
    </div>
  );
}
