import { NextResponse } from "next/server";
import { readLibrary, serviceKeys, sheetsConfigured } from "@/lib/sheets";
import { IMG, tmdb, tmdbConfigured } from "@/lib/tmdb";
import { matchScore } from "@/lib/fuzzy";
import { DEMO_MOVIES } from "@/lib/demo";

export const dynamic = "force-dynamic";

type Result = {
  tmdbId: number | null;
  title: string;
  year: string;
  poster: string;
  inLibrary: boolean;
  rating?: string;
  services?: string[];
};

// Library first (fuzzy), then TMDB
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (q.length < 2) return NextResponse.json({ results: [] });

  const results: Result[] = [];

  try {
    const lib = sheetsConfigured()
      ? (await readLibrary()).map((m) => ({
          tmdbId: m.tmdbId,
          title: m.title,
          year: m.year,
          poster: m.poster,
          rating: m.rating,
          services: serviceKeys(m),
        }))
      : DEMO_MOVIES.map((m) => ({ tmdbId: null, title: m.title, year: m.year, poster: "", rating: "", services: m.services }));
    lib
      .map((m) => ({ m, score: matchScore(q, m.title) }))
      .filter((x) => x.score >= 0.5)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .forEach(({ m }) => results.push({ ...m, inLibrary: true }));
  } catch {
    // Library lookup is best-effort; TMDB results still come back
  }

  if (tmdbConfigured()) {
    try {
      const d = await tmdb<{
        results: { id: number; title: string; release_date?: string; poster_path?: string | null; popularity: number }[];
      }>("/search/movie", { query: q, include_adult: false, language: "en-US" });
      for (const m of d.results.slice(0, 8)) {
        const year = (m.release_date || "").slice(0, 4);
        const dup = results.some(
          (r) => (r.tmdbId && r.tmdbId === m.id) || (r.title.toLowerCase() === m.title.toLowerCase() && r.year === year),
        );
        if (dup) continue;
        results.push({
          tmdbId: m.id,
          title: m.title,
          year,
          poster: m.poster_path ? `${IMG}/w185${m.poster_path}` : "",
          inLibrary: false,
        });
      }
    } catch {
      // ignore; library matches may still help
    }
  }

  return NextResponse.json({ results: results.slice(0, 8) });
}
