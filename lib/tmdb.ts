import { SERVICES, STORE_PROVIDER_IDS, serviceForProvider, type ServiceKey } from "./services";

export const IMG = "https://image.tmdb.org/t/p";

export function tmdbConfigured() {
  return Boolean(process.env.TMDB_API_KEY);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Works with either the v3 API key or the v4 "API Read Access Token"
export async function tmdb<T = any>(
  path: string,
  params: Record<string, string | number | boolean> = {},
  revalidate?: number,
): Promise<T> {
  const key = process.env.TMDB_API_KEY || "";
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);

  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, revalidate ? { headers, next: { revalidate } } : { headers, cache: "no-store" });
    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`TMDB ${res.status} on ${path}`);
    return res.json();
  }
  throw new Error(`TMDB kept rate-limiting ${path}`);
}

export type ProviderInfo = { key: ServiceKey; ids: number[]; logo: string | null };

// Resolve each service's current TMDB provider IDs and logo (cached for a day)
export async function resolveProviders(): Promise<ProviderInfo[]> {
  const base: ProviderInfo[] = SERVICES.map((s) => ({ key: s.key, ids: [...s.tmdbIds], logo: null }));
  if (!tmdbConfigured()) return base;
  try {
    const d = await tmdb<{ results: { provider_id: number; provider_name: string; logo_path: string }[] }>(
      "/watch/providers/movie",
      { watch_region: "US" },
      86400,
    );
    for (const p of d.results) {
      const s = serviceForProvider(p.provider_id, p.provider_name);
      if (!s) continue;
      const info = base.find((b) => b.key === s.key)!;
      if (!info.ids.includes(p.provider_id)) info.ids.push(p.provider_id);
      // Logo from the service's main (first listed) provider ID, else the first match
      if (p.provider_id === s.tmdbIds[0] || !info.logo) info.logo = p.logo_path ? `${IMG}/w154${p.logo_path}` : info.logo;
    }
  } catch {
    // Logos are a nice-to-have; fall back to text chips
  }
  return base;
}

export async function movieDetails(id: number) {
  const d = await tmdb<{ id: number; title: string; release_date?: string; poster_path?: string | null }>(`/movie/${id}`, {
    language: "en-US",
  });
  return { ...d, poster: d.poster_path ? `${IMG}/w500${d.poster_path}` : "" };
}

export async function findMovie(title: string, year: string) {
  type R = { results: { id: number; title: string; release_date?: string; poster_path?: string | null }[] };
  const q = { query: title, include_adult: false, language: "en-US" };
  let d = await tmdb<R>("/search/movie", year ? { ...q, year } : q);
  if (!d.results.length && year) d = await tmdb<R>("/search/movie", q);
  return d.results[0] ?? null;
}

export async function usCertification(id: number): Promise<string> {
  const d = await tmdb<{ results: { iso_3166_1: string; release_dates: { certification: string; type: number }[] }[] }>(
    `/movie/${id}/release_dates`,
  );
  const us = d.results.find((r) => r.iso_3166_1 === "US");
  const certs = (us?.release_dates ?? []).map((r) => r.certification.trim()).filter(Boolean);
  return certs[0] ?? "";
}

// Which of the five services stream it now (subscription only, US)
export async function streamingServices(id: number): Promise<ServiceKey[]> {
  const d = await tmdb<{ results: Record<string, { flatrate?: { provider_id: number; provider_name: string }[] }> }>(
    `/movie/${id}/watch/providers`,
  );
  const keys = new Set<ServiceKey>();
  for (const p of d.results.US?.flatrate ?? []) {
    if (STORE_PROVIDER_IDS.has(p.provider_id)) continue;
    const s = serviceForProvider(p.provider_id, p.provider_name);
    if (s) keys.add(s.key);
  }
  return SERVICES.filter((s) => keys.has(s.key)).map((s) => s.key);
}

export type Discovered = {
  id: number;
  title: string;
  year: string;
  poster: string;
  voteAverage: number;
  voteCount: number;
  service: ServiceKey;
};

// The rules for auto-adding: G or PG in the US, Animation or Family, at least 500 votes,
// average 7 or higher, released 1980 or later, most popular first. No documentaries or music films.
export const DISCOVER_RULES = { minVotes: 500, minAverage: 7, maxPages: 5, since: "1980-01-01" };

export async function discoverForService(key: ServiceKey, ids: number[]): Promise<Discovered[]> {
  const out: Discovered[] = [];
  for (let page = 1; page <= DISCOVER_RULES.maxPages; page++) {
    const d = await tmdb<{
      total_pages: number;
      results: { id: number; title: string; release_date?: string; poster_path?: string | null; vote_average: number; vote_count: number }[];
    }>("/discover/movie", {
      watch_region: "US",
      with_watch_providers: ids.join("|"),
      with_watch_monetization_types: "flatrate",
      certification_country: "US",
      "certification.lte": "PG",
      "vote_count.gte": DISCOVER_RULES.minVotes,
      "vote_average.gte": DISCOVER_RULES.minAverage,
      with_genres: "16|10751", // Animation or Family
      without_genres: "99|10402", // no documentaries or music/concert films
      "primary_release_date.gte": DISCOVER_RULES.since,
      sort_by: "popularity.desc",
      include_adult: false,
      language: "en-US",
      page,
    });
    for (const m of d.results) {
      out.push({
        id: m.id,
        title: m.title,
        year: (m.release_date || "").slice(0, 4),
        poster: m.poster_path ? `${IMG}/w500${m.poster_path}` : "",
        voteAverage: m.vote_average,
        voteCount: m.vote_count,
        service: key,
      });
    }
    if (page >= d.total_pages) break;
  }
  return out;
}

// Run async jobs with a small concurrency limit
export async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}
