"use client";

import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";

type ServiceKey = "disney" | "netflix" | "prime" | "apple" | "hbo";
type Service = { key: ServiceKey; name: string; color: string; logo: string | null };

type Result = {
  tmdbId: number | null;
  title: string;
  year: string;
  poster: string;
  inLibrary: boolean;
  rating?: string;
  services?: ServiceKey[];
};
type Pick = { tmdbId: number | null; title: string; year: string; poster: string; rating: string; services: ServiceKey[] };
type Slip = Pick & { id: string; picker: string };

const KID_RATINGS = new Set(["G", "PG"]);
// Dark velvet tones with gold lettering, to match the card backs
const SLICE_COLORS = [
  { fill: "#6a1429", ink: "#f6f1ea" }, // wine
  { fill: "#221b2e", ink: "#f5c451" }, // ink
  { fill: "#5c4318", ink: "#f6f1ea" }, // bronze
];

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export default function Cup({ services, demo }: { services: Service[]; demo: boolean }) {
  const [slips, setSlips] = useState<Slip[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [phase, setPhase] = useState<"enter" | "wheel">("enter");
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [searching, setSearching] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [loadingPick, setLoadingPick] = useState(false);
  const [dropped, setDropped] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<Slip | null>(null);
  const [locked, setLocked] = useState(false);
  const [note, setNote] = useState("");
  const pending = useRef<number | null>(null);

  useEffect(() => {
    setSlips(load("mn-cup-slips", []));
    setNames(load("mn-cup-names", []));
  }, []);
  useEffect(() => save("mn-cup-slips", slips), [slips]);

  // Search as you type
  useEffect(() => {
    if (pick) return;
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`);
        const d = await r.json();
        setResults(d.results ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, pick]);

  const svcName = (k?: ServiceKey) => services.find((s) => s.key === k)?.name;

  async function choose(r: Result) {
    setResults([]);
    setQ(r.title);
    const base: Pick = {
      tmdbId: r.tmdbId,
      title: r.title,
      year: r.year,
      poster: r.poster,
      rating: r.rating ?? "",
      services: r.services ?? [],
    };
    setPick(base);
    if (!r.tmdbId) return;
    setLoadingPick(true);
    try {
      const d = await (await fetch(`/api/movie?id=${r.tmdbId}`)).json();
      if (!d.error) {
        setPick({
          tmdbId: d.tmdbId,
          title: d.title || base.title,
          year: d.year || base.year,
          poster: d.poster || base.poster,
          rating: base.rating || d.rating || "",
          services: d.services?.length ? d.services : base.services,
        });
      }
    } catch {
      // keep what we have
    } finally {
      setLoadingPick(false);
    }
  }

  function clearPick() {
    setPick(null);
    setQ("");
  }

  function drop() {
    const who = name.trim();
    if (!who || !pick) return;
    const slip: Slip = { ...pick, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, picker: who };
    setSlips((s) => [...s, slip]);
    if (!names.includes(who)) {
      const next = [...names, who].slice(-8);
      setNames(next);
      save("mn-cup-names", next);
    }
    setDropped(who);
    setName("");
    clearPick();
    setTimeout(() => setDropped(""), 2200);
  }

  function removeSlip(id: string) {
    setSlips((s) => s.filter((x) => x.id !== id));
  }

  async function toWheel() {
    setPreparing(true);
    setNote("");
    if (!demo) {
      try {
        const r = await fetch("/api/cup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slips }),
        });
        const d = await r.json();
        if (d.added?.length) setNote(`Added to your library: ${d.added.join(", ")}`);
      } catch {
        setNote("Couldn't add new picks to your Sheet, but the wheel still works.");
      }
    }
    setPreparing(false);
    setWinner(null);
    setLocked(false);
    setPhase("wheel");
  }

  function spin(from: Slip[] = slips) {
    if (spinning || from.length < 2) return;
    const n = from.length;
    const slice = 360 / n;
    const w = Math.floor(Math.random() * n);
    const jitter = (Math.random() - 0.5) * slice * 0.7;
    const target = (w + 0.5) * slice + jitter; // where the winner sits, clockwise from the top
    const base = Math.ceil(rotation / 360) * 360;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const next = base + (reduced ? 0 : 360 * (5 + Math.floor(Math.random() * 3))) + (360 - target);
    pending.current = w;
    setWinner(null);
    setLocked(false);
    setSpinning(true);
    setRotation(next);
    if (reduced) setTimeout(() => land(from), 50);
  }

  function land(from: Slip[] = slips) {
    if (pending.current === null) return;
    const w = from[pending.current];
    pending.current = null;
    setSpinning(false);
    setWinner(w);
  }

  async function lockIn() {
    if (!winner) return;
    setLocked(true);
    const fire = (o: confetti.Options) =>
      confetti({ disableForReducedMotion: true, colors: ["#f5c451", "#c8183a", "#ffffff"], ...o });
    fire({ particleCount: 120, spread: 80, origin: { y: 0.55 } });
    fire({ particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    fire({ particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (demo) return;
    try {
      const r = await fetch("/api/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: winner.title, row: 0 }),
      });
      if (!r.ok) throw new Error();
    } catch {
      setNote("Couldn't mark it watched in your Sheet. Tick it there by hand.");
    }
  }

  function removeAndSpin() {
    if (!winner) return;
    const rest = slips.filter((s) => s.id !== winner.id);
    setSlips(rest);
    setWinner(null);
    if (rest.length >= 2) setTimeout(() => spin(rest), 150);
    else if (rest.length === 1) {
      setWinner(rest[0]);
    }
  }

  function newRound() {
    setSlips([]);
    setWinner(null);
    setLocked(false);
    setNote("");
    setRotation(0);
    setPhase("enter");
  }

  // ---------- Wheel ----------
  if (phase === "wheel") {
    const n = slips.length;
    const slice = 360 / Math.max(n, 1);
    const R = 150;
    const pt = (deg: number, r: number) => {
      const a = (deg * Math.PI) / 180;
      return [R + r * Math.sin(a), R - r * Math.cos(a)];
    };
    const fontSize = n <= 4 ? 15 : n <= 7 ? 13 : 11;
    const maxChars = n <= 4 ? 15 : n <= 7 ? 13 : 11;
    const winSvc = winner ? svcName(winner.services[0]) : undefined;

    return (
      <section className="cup">
        <div className="wheel-wrap">
          <div className="pointer" aria-hidden="true" />
          <svg
            className="wheel"
            viewBox="0 0 300 300"
            role="img"
            aria-label={`Wheel with ${n} movies`}
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? "transform 5.2s cubic-bezier(.12,.72,.12,1)" : "none",
            }}
            onTransitionEnd={() => land()}
          >
            {n === 1 ? (
              <circle cx={R} cy={R} r={R - 4} fill={SLICE_COLORS[0].fill} />
            ) : (
              slips.map((s, i) => {
                const [x1, y1] = pt(i * slice, R - 4);
                const [x2, y2] = pt((i + 1) * slice, R - 4);
                const c = SLICE_COLORS[(n % 3 === 1 && i === n - 1 ? 1 : i) % 3]; // no two neighbors match
                return (
                  <g key={s.id}>
                    <path
                      d={`M${R},${R} L${x1},${y1} A${R - 4},${R - 4} 0 ${slice > 180 ? 1 : 0} 1 ${x2},${y2} Z`}
                      fill={c.fill}
                      stroke="#f5c451"
                      strokeOpacity="0.55"
                      strokeWidth="1.2"
                    />
                    <text
                      transform={`rotate(${(i + 0.5) * slice - 90} ${R} ${R})`}
                      x={R + 34}
                      y={R}
                      dominantBaseline="middle"
                      fill={c.ink}
                      fontSize={fontSize}
                      fontFamily="Limelight, Georgia, serif"
                    >
                      {short(s.title, maxChars)}
                    </text>
                  </g>
                );
              })
            )}
            <circle cx={R} cy={R} r={R - 3} fill="none" stroke="#f5c451" strokeWidth="5" />
            <circle cx={R} cy={R} r="22" fill="#0b0910" stroke="#f5c451" strokeWidth="3" />
          </svg>
        </div>

        {!winner && (
          <div className="actions">
            <button className="btn ghost" onClick={() => setPhase("enter")} disabled={spinning}>
              Back to slips
            </button>
            <button className="btn gold grow" onClick={() => spin()} disabled={spinning || n < 2}>
              {spinning ? "Spinning…" : "Spin"}
            </button>
          </div>
        )}
        {note && <p className="hint">{note}</p>}

        {winner && (
          <div className="reveal" role="dialog" aria-modal="true" aria-label="The cup picked">
            <div className="box">
              <div className="eyebrow">{locked ? "Tonight's movie" : `Picked by ${winner.picker}`}</div>
              {winner.poster ? <img src={winner.poster} alt="" /> : <div className="ph" />}
              <h2>{winner.title}</h2>
              <p>
                {winSvc ? `on ${winSvc}` : "Not on your services"}
                {winner.rating && !KID_RATINGS.has(winner.rating) ? ` · ${winner.rating}` : ""}
              </p>
              {!locked ? (
                <div className="row">
                  <button className="btn ghost" style={{ flex: "none" }} onClick={removeAndSpin}>
                    Remove &amp; spin again
                  </button>
                  <button className="btn gold" onClick={lockIn}>
                    Lock it in
                  </button>
                </div>
              ) : (
                <div className="row">
                  <button className="btn gold" onClick={newRound}>
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ---------- Entering slips ----------
  const heads: string[] = [];
  if (pick && !loadingPick && !KID_RATINGS.has(pick.rating))
    heads.push(
      pick.rating
        ? `Rated ${pick.rating}: it can spin tonight, but it won't be saved to your library`
        : "No US rating found: it can spin tonight, but it won't be saved to your library",
    );
  if (pick && !loadingPick && pick.services.length === 0) heads.push("Not on your services, so it may need a rental");
  const canDrop = Boolean(name.trim() && pick && !loadingPick);

  return (
    <section className="cup">
      <div className="slips" aria-live="polite">
        {slips.length === 0 ? (
          <span className="muted">The cup is empty</span>
        ) : (
          slips.map((s) => (
            <span key={s.id} className="slip">
              {s.picker}
              <button aria-label={`Remove ${s.picker}'s slip`} onClick={() => removeSlip(s.id)}>
                ×
              </button>
            </span>
          ))
        )}
      </div>

      {dropped ? (
        <div className="dropped">
          <div className="fold" aria-hidden="true" />
          <h2>In the cup!</h2>
          <p>Pass the phone along.</p>
        </div>
      ) : (
        <div className="form">
          <label className="lbl" htmlFor="cup-name">
            Who&apos;s picking?
          </label>
          <input
            id="cup-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            autoComplete="off"
          />
          {names.length > 0 && (
            <div className="chips">
              {names.map((n) => (
                <button key={n} className={`namechip${name === n ? " on" : ""}`} onClick={() => setName(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}

          <label className="lbl" htmlFor="cup-movie">
            Your movie
          </label>
          <div className="searchbox">
            <input
              id="cup-movie"
              className="field"
              value={q}
              onChange={(e) => {
                setPick(null);
                setQ(e.target.value);
              }}
              placeholder="Start typing a title"
              autoComplete="off"
            />
            {(q || pick) && (
              <button className="clear" aria-label="Clear movie" onClick={clearPick}>
                ×
              </button>
            )}
          </div>

          {!pick && results.length > 0 && (
            <ul className="results">
              {results.map((r, i) => (
                <li key={`${r.tmdbId ?? r.title}-${i}`}>
                  <button onClick={() => choose(r)}>
                    {r.poster ? <img src={r.poster} alt="" /> : <span className="ph" />}
                    <span className="rt">
                      {r.title}
                      <small>
                        {r.year || "Year unknown"}
                        {r.inLibrary ? " · In your library" : ""}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!pick && searching && <p className="muted small">Searching…</p>}

          {pick && (
            <div className="picked">
              {pick.poster ? <img src={pick.poster} alt="" /> : <span className="ph" />}
              <div>
                <strong>{pick.title}</strong>
                <small>
                  {[pick.year, pick.rating, loadingPick ? "checking…" : svcName(pick.services[0])].filter(Boolean).join(" · ")}
                </small>
                {heads.map((h) => (
                  <span key={h} className="heads">
                    {h}
                  </span>
                ))}
              </div>
            </div>
          )}

          <button className="btn gold full" onClick={drop} disabled={!canDrop}>
            Drop it in the cup
          </button>
        </div>
      )}

      <button className="btn ghost full spinbtn" onClick={toWheel} disabled={slips.length < 2 || preparing}>
        {preparing ? "Getting the wheel ready…" : slips.length < 2 ? "Add at least 2 slips to spin" : `Spin the wheel (${slips.length})`}
      </button>
    </section>
  );
}
