// The five streaming services the game deals from.
// tmdbIds: TMDB watch-provider IDs for the US (ad tiers and old IDs included).
// The nightly job also matches provider names, so a renamed or new ID is still picked up.

export type ServiceKey = "disney" | "netflix" | "prime" | "apple" | "hbo";

export type Service = {
  key: ServiceKey;
  name: string; // how it appears in the Sheet's Service column
  tmdbIds: number[];
  nameMatch: RegExp;
  justwatch: string; // "what's streaming here now" page
  color: string; // fallback chip color when no logo is available
};

export const SERVICES: Service[] = [
  {
    key: "disney",
    name: "Disney+",
    tmdbIds: [337],
    nameMatch: /^disney( plus|\+)$/i,
    justwatch: "https://www.justwatch.com/us/provider/disney-plus/movies",
    color: "#113ccf",
  },
  {
    key: "netflix",
    name: "Netflix",
    tmdbIds: [8, 1796],
    nameMatch: /^netflix( standard with ads| basic with ads)?$/i,
    justwatch: "https://www.justwatch.com/us/provider/netflix/movies",
    color: "#e50914",
  },
  {
    key: "prime",
    name: "Prime Video",
    tmdbIds: [9, 2100],
    nameMatch: /^amazon prime video( with ads)?$/i,
    justwatch: "https://www.justwatch.com/us/provider/amazon-prime-video/movies",
    color: "#1a98ff",
  },
  {
    key: "apple",
    name: "Apple TV",
    tmdbIds: [350],
    nameMatch: /^apple tv( plus|\+)$/i,
    justwatch: "https://www.justwatch.com/us/provider/apple-tv-plus/movies",
    color: "#2b2b2b",
  },
  {
    key: "hbo",
    name: "HBO Max",
    tmdbIds: [1899, 384],
    nameMatch: /^(hbo max|max)$/i,
    justwatch: "https://www.justwatch.com/us/provider/hbo-max/movies",
    color: "#5822b4",
  },
];

// Store providers (rent/buy) that must never count as "streaming", whatever their name.
export const STORE_PROVIDER_IDS = new Set([2, 3, 7, 10, 68, 192]);

export function serviceByName(name: string): Service | undefined {
  const n = name.trim().toLowerCase();
  return SERVICES.find(
    (s) => s.name.toLowerCase() === n || s.nameMatch.test(name.trim()),
  );
}

export function serviceForProvider(id: number, name: string): Service | undefined {
  if (STORE_PROVIDER_IDS.has(id) || /channel/i.test(name)) return undefined;
  return SERVICES.find((s) => s.tmdbIds.includes(id) || s.nameMatch.test(name));
}
