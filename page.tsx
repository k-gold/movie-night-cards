"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";

type ServiceKey = "disney" | "netflix" | "prime" | "apple" | "hbo";
type Service = { key: ServiceKey; name: string; color: string; justwatch: string; logo: string | null };
type Movie = {
  row: number;
  title: string;
  year: string;
  poster: string;
  watched: boolean;
  favorite: boolean;
  available: boolean | null;
  services: ServiceKey[];
};
type Data = { services: Service[]; movies: Movie[]; setup?: string; error?: string; tmdb?: boolean };

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const DEAL_SIZE = 6;

function shuffle<T>(a: T[]) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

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

// A short snare roll and a chime, made in the browser (no audio files)
function useSound() {
  const ctx = useRef<AudioContext | null>(null);
  return useCallback((kind: "flip" | "win") => {
    try {
      ctx.current ??= new (window.AudioContext || (window as any).webkitAudioContext)();
      const ac = ctx.current!;
      if (ac.state === "suspended") ac.resume();
      const t = ac.currentTime;
      const rollLen = kind === "win" ? 0.9 : 0.32;
      const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * rollLen), ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        const s = i / ac.sampleRate;
        const hit = Math.pow(Math.max(0, Math.sin(s * Math.PI * 2 * (kind === "win" ? 22 : 28))), 6);
        const swell = kind === "win" ? 0.3 + 0.7 * (s / rollLen) : 1 - s / rollLen;
        d[i] = (Math.random() * 2 - 1) * hit * swell * 0.5;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      src.connect(bp).connect(ac.destination);
      src.start(t);
      const notes = kind === "win" ? [523.25, 659.25, 783.99, 1046.5] : [880, 1318.5];
      notes.forEach((f, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = "sine";
        o.frequency.value = f;
        const st = t + rollLen + i * (kind === "win" ? 0.09 : 0.05);
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(0.18, st + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.6);
        o.connect(g).connect(ac.destination);
        o.start(st);
        o.stop(st + 0.65);
      });
    } catch {}
  }, []);
}

const Icon = {
  shuffle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  ),
  star: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4l-5.7 3 1.1-6.4L2.8 9.5l6.4-.9z" />
    </svg>
  ),
  sound: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
    </svg>
  ),
  mute: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6" />
    </svg>
  ),
};

export default function Game() {
  const [data, setData] = useState<Data | null>(null);
  const [enabled, setEnabled] = useState<ServiceKey[]>(["disney", "netflix", "prime", "apple", "hbo"]);
  const [deal, setDeal] = useState<Movie[]>([]);
  const [up, setUp] = useState<number[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [tonight, setTonight] = useState<Movie | null>(null);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const play = useSound();
  const dealt = useRef(false);

  useEffect(() => {
    setEnabled(load("mn-services", ["disney", "netflix", "prime", "apple", "hbo"]));
    setMuted(load("mn-muted", false));
    fetch("/api/library", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: Data) => setData(d))
      .catch(() => setData({ services: [], movies: [], error: "Couldn't reach the app's server." }));
  }, []);

  const services = data?.services ?? [];
  const svc = (k: ServiceKey) => services.find((s) => s.key === k);

  const eligible = useMemo(
    () =>
      (data?.movies ?? []).filter(
        (m) =>
          m.available !== false &&
          (!m.watched || m.favorite) &&
          m.services.some((k) => enabled.includes(k)),
      ),
    [data, enabled],
  );

  const newDeal = useCallback(
    (from: Movie[]) => {
      setSel(null);
      if (up.length) {
        setUp([]);
        setTimeout(() => setDeal(shuffle(from).slice(0, DEAL_SIZE)), 380);
      } else {
        setDeal(shuffle(from).slice(0, DEAL_SIZE));
      }
    },
    [up.length],
  );

  // First deal once the library arrives
  useEffect(() => {
    if (data && !dealt.current) {
      dealt.current = true;
      setDeal(shuffle(eligible).slice(0, DEAL_SIZE));
    }
  }, [data, eligible]);

  function toggleService(k: ServiceKey) {
    const next = enabled.includes(k) ? enabled.filter((x) => x !== k) : [...enabled, k];
    if (!next.length) return; // keep at least one on
    setEnabled(next);
    save("mn-services", next);
    const pool = (data?.movies ?? []).filter(
      (m) => m.available !== false && (!m.watched || m.favorite) && m.services.some((s) => next.includes(s)),
    );
    newDeal(pool);
  }

  function tapCard(i: number) {
    if (!up.includes(i)) {
      setUp((u) => [...u, i]);
      setSel(i);
      if (!muted) play("flip");
      return;
    }
    setSel((s) => (s === i ? null : i));
  }

  function showToast(t: string) {
    setToast(t);
    setTimeout(() => setToast(""), 3200);
  }

  async function lockIn() {
    if (sel === null) return;
    const m = deal[sel];
    setBusy(true);
    setTonight(m);
    if (!muted) play("win");
    const fire = (o: confetti.Options) =>
      confetti({ disableForReducedMotion: true, colors: ["#f5c451", "#c8183a", "#ffffff"], ...o });
    setTimeout(() => {
      fire({ particleCount: 120, spread: 80, origin: { y: 0.55 } });
      fire({ particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
      fire({ particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    }, 650);
    if (data?.setup) {
      setBusy(false);
      return; // demo deck: nothing to save
    }
    try {
      const r = await fetch("/api/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row: m.row, title: m.title }),
      });
      if (!r.ok) throw new Error();
      setData((d) => d && { ...d, movies: d.movies.map((x) => (x.title === m.title ? { ...x, watched: true } : x)) });
    } catch {
      showToast("Couldn't save to your Sheet. Tick Watched there by hand.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(m: Movie) {
    const fav = !m.favorite;
    const apply = (v: boolean) => {
      setData((d) => d && { ...d, movies: d.movies.map((x) => (x.title === m.title ? { ...x, favorite: v } : x)) });
      setDeal((dl) => dl.map((x) => (x.title === m.title ? { ...x, favorite: v } : x)));
      setTonight((t) => (t && t.title === m.title ? { ...t, favorite: v } : t));
    };
    apply(fav);
    if (data?.setup) return; // demo deck: nothing to save
    try {
      const r = await fetch("/api/favorite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row: m.row, title: m.title, favorite: fav }),
      });
      if (!r.ok) throw new Error();
    } catch {
      apply(!fav);
      showToast("Couldn't save the favorite. Try again in a moment.");
    }
  }

  function closeReveal() {
    setTonight(null);
    newDeal(eligible);
  }

  const shownService = (m: Movie) => svc(m.services.find((k) => enabled.includes(k)) ?? m.services[0]);
  const selected = sel !== null ? deal[sel] : null;

  return (
    <main className="wrap">
      <header className="top">
        <div>
          <h1 className="brand">
            Movie <span>night</span>
          </h1>
          <p className="sub">Pick a card. Any card.</p>
        </div>
        <button
          className="icon-btn"
          aria-label={muted ? "Turn sound on" : "Turn sound off"}
          onClick={() => {
            setMuted(!muted);
            save("mn-muted", !muted);
          }}
        >
          {muted ? Icon.mute : Icon.sound}
        </button>
      </header>

      {services.length > 0 && (
        <>
          <div className="filters" role="group" aria-label="Streaming services">
            {services.map((s) => (
              <button
                key={s.key}
                className="svc"
                aria-pressed={enabled.includes(s.key)}
                aria-label={s.name}
                title={s.name}
                onClick={() => toggleService(s.key)}
              >
                {s.logo ? (
                  <img src={s.logo} alt="" />
                ) : (
                  <span className="txt" style={{ background: s.color }}>
                    {s.name}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="deck-meta">
            <span>{data ? `${eligible.length} movies in the deck` : " "}</span>
            <details className="where">
              <summary>What&apos;s streaming now</summary>
              <div className="jw">
                <small>Full catalogs on JustWatch</small>
                {services.map((s) => (
                  <a key={s.key} href={s.justwatch} target="_blank" rel="noreferrer">
                    {s.name} <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>
            </details>
          </div>
        </>
      )}

      {!data && (
        <div className="grid" aria-hidden="true">
          {LETTERS.map((l) => (
            <div key={l} className="skeleton" />
          ))}
        </div>
      )}

      {data?.setup === "sheets" && (
        <div className="note">
          <h2>Demo deck</h2>
          <p>These are sample movies. Connect your Google Sheet to deal from your library; the README in the GitHub repo walks through it.</p>
        </div>
      )}
      {data?.error && (
        <div className="note">
          <h2>Couldn&apos;t load the library</h2>
          <p>{data.error}</p>
        </div>
      )}
      {data && !data.setup && !data.error && eligible.length === 0 && (
        <div className="note">
          <h2>The deck is empty</h2>
          <p>Turn a service back on, star a favorite, or add movies to your Sheet.</p>
        </div>
      )}

      {deal.length > 0 && (
        <>
          <div className="grid">
            {deal.map((m, i) => {
              const s = shownService(m);
              return (
                <button
                  key={`${m.title}-${i}`}
                  className={`card${up.includes(i) ? " up" : ""}${sel === i ? " sel" : ""}`}
                  onClick={() => tapCard(i)}
                  aria-label={up.includes(i) ? `${m.title}${s ? ` on ${s.name}` : ""}` : `Mystery card ${LETTERS[i]}`}
                >
                  <span className="inner">
                    <span className="face back">
                      <span className="letter">{LETTERS[i]}</span>
                    </span>
                    <span className="face front">
                      {m.poster ? <img src={m.poster} alt="" loading="lazy" /> : <span className="noposter" />}
                      <span className="meta">
                        <strong>{m.title}</strong>
                        {s && (
                          <span className="chip">
                            {s.logo ? <img src={s.logo} alt="" /> : <span className="dot" style={{ background: s.color }} />}
                            {s.name}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="actions">
            <button className="btn ghost" onClick={() => newDeal(eligible)}>
              {Icon.shuffle} New deal
            </button>
          </div>
        </>
      )}

      <footer className="credit">
        Posters and streaming data from{" "}
        <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">
          TMDB
        </a>{" "}
        and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.
      </footer>

      <div className={`bar${selected && !tonight ? " open" : ""}`} aria-hidden={!selected || !!tonight}>
        {selected && (
          <div className="in">
            {selected.poster ? <img src={selected.poster} alt="" /> : <span className="ph" />}
            <div className="t">
              {selected.title}
              <small>{shownService(selected)?.name}</small>
            </div>
            <button
              className="icon-btn star"
              aria-pressed={selected.favorite}
              aria-label={selected.favorite ? "Remove favorite" : "Make favorite"}
              onClick={() => toggleFavorite(selected)}
            >
              {Icon.star}
            </button>
            <button className="btn gold" onClick={lockIn} disabled={busy}>
              Lock it in
            </button>
          </div>
        )}
      </div>

      {tonight && (
        <div className="reveal" role="dialog" aria-modal="true" aria-label="Tonight's movie">
          <div className="box">
            <div className="eyebrow">Tonight&apos;s movie</div>
            {tonight.poster ? <img src={tonight.poster} alt="" /> : <div className="ph" />}
            <h2>{tonight.title}</h2>
            <p>on {shownService(tonight)?.name}</p>
            <div className="row">
              <button
                className="btn ghost star"
                aria-pressed={tonight.favorite}
                onClick={() => toggleFavorite(tonight)}
                style={{ flex: "none" }}
              >
                {Icon.star} {tonight.favorite ? "Favorite" : "Make favorite"}
              </button>
              <button className="btn gold" onClick={closeReveal}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="note" role="status" style={{ position: "fixed", left: 16, right: 16, bottom: 100, zIndex: 60 }}>
          <p>{toast}</p>
        </div>
      )}
    </main>
  );
}
