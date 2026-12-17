import { NextResponse } from "next/server";
import { SERVICES } from "@/lib/services";
import { readLibrary, serviceKeys, sheetsConfigured } from "@/lib/sheets";
import { resolveProviders, tmdbConfigured } from "@/lib/tmdb";
import { DEMO_MOVIES } from "@/lib/demo";

export const dynamic = "force-dynamic";

const ALLOWED_RATINGS = new Set(["G", "PG", ""]);

export async function GET() {
  const providers = await resolveProviders();
  const services = SERVICES.map((s) => ({
    key: s.key,
    name: s.name,
    color: s.color,
    justwatch: s.justwatch,
    logo: providers.find((p) => p.key === s.key)?.logo ?? null,
  }));

  if (!sheetsConfigured()) {
    return NextResponse.json({ services, movies: DEMO_MOVIES, setup: "sheets", tmdb: tmdbConfigured() });
  }

  try {
    const lib = await readLibrary();
    const movies = lib
      .filter((m) => ALLOWED_RATINGS.has(m.rating))
      .map((m) => ({
        row: m.row,
        title: m.title,
        year: m.year,
        poster: m.poster,
        watched: m.watched,
        favorite: m.favorite,
        available: m.available,
        services: serviceKeys(m),
      }));
    return NextResponse.json({ services, movies, tmdb: tmdbConfigured() });
  } catch (e) {
    return NextResponse.json({ services, movies: [], error: (e as Error).message }, { status: 500 });
  }
}
