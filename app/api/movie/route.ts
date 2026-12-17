import { NextResponse } from "next/server";
import { IMG, streamingServices, tmdb, tmdbConfigured, usCertification } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

// Rating and where it streams, for a movie picked in the Cup
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id || !tmdbConfigured()) return NextResponse.json({ error: "Unavailable" }, { status: 400 });
  try {
    const [d, rating, services] = await Promise.all([
      tmdb<{ title: string; release_date?: string; poster_path?: string | null }>(`/movie/${id}`, { language: "en-US" }),
      usCertification(id).catch(() => ""),
      streamingServices(id).catch(() => []),
    ]);
    return NextResponse.json({
      tmdbId: id,
      title: d.title,
      year: (d.release_date || "").slice(0, 4),
      poster: d.poster_path ? `${IMG}/w500${d.poster_path}` : "",
      rating,
      services,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
