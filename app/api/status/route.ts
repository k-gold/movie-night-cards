import { NextResponse } from "next/server";
import { sheetsConfigured } from "@/lib/sheets";
import { tmdb } from "@/lib/tmdb";
import { serviceForProvider } from "@/lib/services";

export const dynamic = "force-dynamic";

// Setup check: shows what's connected without revealing any keys
export async function GET() {
  const key = process.env.TMDB_API_KEY || "";
  const out: Record<string, unknown> = {
    tmdbKeyFound: Boolean(key),
    tmdbKeyType: !key ? "none" : key.startsWith("eyJ") ? "read access token" : "api key",
    tmdbKeyLength: key.length,
    googleSheetConnected: sheetsConfigured(),
    cronSecretSet: Boolean(process.env.CRON_SECRET),
  };
  if (key) {
    try {
      const d = await tmdb<{ results: { provider_id: number; provider_name: string; logo_path: string }[] }>(
        "/watch/providers/movie",
        { watch_region: "US" },
      );
      const matched = d.results
        .filter((p) => serviceForProvider(p.provider_id, p.provider_name))
        .map((p) => `${p.provider_name} (${p.provider_id})`);
      out.tmdbWorking = true;
      out.matchedServices = matched;
    } catch (e) {
      out.tmdbWorking = false;
      out.tmdbError = (e as Error).message;
    }
  }
  return NextResponse.json(out);
}
