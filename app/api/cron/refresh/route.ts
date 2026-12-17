import { NextResponse } from "next/server";
import { SERVICES, serviceByName, type ServiceKey } from "@/lib/services";
import { LIBRARY, SEEN, getValues, readLibrary, sheetsConfigured, todayISO, writeValues } from "@/lib/sheets";
import {
  IMG, discoverForService, findMovie, movieDetails, pool, resolveProviders, streamingServices,
  tmdbConfigured, usCertification, type Discovered,
} from "@/lib/tmdb";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FIRST_RUN_PER_SERVICE = 10; // first night: top 10 per service
const MAX_ADDS_PER_NIGHT = 60; // safety cap
const KID_RATINGS = new Set(["G", "PG"]);

const nameOf = (k: ServiceKey) => SERVICES.find((s) => s.key === k)!.name;
// Keep titles like "1917" or "=..." as text in the Sheet
const asText = (s: string) => (/^[\d=+\-@]/.test(s) ? `'${s}` : s);

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    const q = new URL(req.url).searchParams.get("secret");
    if (auth !== `Bearer ${secret}` && q !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  if (!sheetsConfigured()) return NextResponse.json({ error: "Google Sheet not connected" }, { status: 503 });
  if (!tmdbConfigured()) return NextResponse.json({ skipped: "No TMDB key yet; nothing to check." });

  const today = todayISO();
  const report = {
    checked: 0,
    newlyMatched: 0,
    notOnYourServices: [] as string[],
    added: [] as string[],
    firstRun: false,
    errors: [] as string[],
  };
  const updates: { range: string; values: unknown[][] }[] = [];

  const providers = await resolveProviders();
  const lib = await readLibrary();
  const libIds = new Set<number>();
  const libKeys = new Set(lib.map((m) => `${m.title.toLowerCase()}|${m.year}`));

  // 1. Check every movie in the library: match it to TMDB, fill rating and poster, see where it streams now
  await pool(lib, 6, async (m) => {
    try {
      let id = m.tmdbId;
      let poster = m.poster;
      if (!id) {
        const found = await findMovie(m.title, m.year);
        if (!found) {
          report.errors.push(`No TMDB match for "${m.title}"`);
          return;
        }
        id = found.id;
        poster = found.poster_path ? `${IMG}/w500${found.poster_path}` : "";
        report.newlyMatched++;
      }
      if (id && !poster) poster = (await movieDetails(id).catch(() => null))?.poster ?? ""; // ID typed in by hand
      libIds.add(id);
      const rating = m.rating || (await usCertification(id)) || "";
      const keys = await streamingServices(id);
      const names = keys.map(nameOf);
      const available = keys.length > 0;
      const current = serviceByName(m.service)?.key;
      const service = available && (!current || !keys.includes(current)) ? names[0] : m.service;

      updates.push({ range: `${LIBRARY}!C${m.row}:D${m.row}`, values: [[rating, service]] });
      updates.push({ range: `${LIBRARY}!J${m.row}:N${m.row}`, values: [[id, poster, names.join(", "), available, today]] });
      if (!available) report.notOnYourServices.push(m.title);
      report.checked++;
    } catch (e) {
      report.errors.push(`${m.title}: ${(e as Error).message}`);
    }
  });

  // 2. Find well-liked G/PG movies on the five services
  try {
    const seenRows = await getValues(`${SEEN}!A2:A`);
    const seen = new Set(seenRows.map((r) => Number(r[0])).filter((n) => n > 0));
    report.firstRun = seen.size === 0;

    const found = new Map<number, Discovered>();
    for (const p of providers) {
      const list = await discoverForService(p.key, p.ids);
      for (const d of list) if (!found.has(d.id)) found.set(d.id, d);
    }

    const candidates = [...found.values()].filter(
      (d) => !libIds.has(d.id) && !seen.has(d.id) && !libKeys.has(`${d.title.toLowerCase()}|${d.year}`),
    );

    let toAdd: Discovered[];
    if (report.firstRun) {
      toAdd = SERVICES.flatMap((s) =>
        candidates
          .filter((d) => d.service === s.key)
          // already most-popular first from TMDB
          .slice(0, FIRST_RUN_PER_SERVICE),
      );
    } else {
      toAdd = candidates; // most popular first
    }
    toAdd = toAdd.slice(0, MAX_ADDS_PER_NIGHT);

    const certs = await pool(toAdd, 6, (d) => usCertification(d.id).catch(() => ""));
    let nextRow = Math.max(1, ...lib.map((m) => m.row)) + 1;
    toAdd.forEach((d, i) => {
      const cert = certs[i];
      if (!KID_RATINGS.has(cert)) return; // discover already filters, this double-checks
      const name = nameOf(d.service);
      updates.push({
        range: `${LIBRARY}!A${nextRow}:N${nextRow}`,
        values: [[asText(d.title), d.year, cert, name, false, false, "", "App", today, d.id, d.poster, name, true, today]],
      });
      report.added.push(`${d.title} (${name})`);
      nextRow++;
    });

    // Remember everything found, so deleted movies never come back and only true arrivals get added later
    const newlySeen = [...found.values()].filter((d) => !seen.has(d.id));
    if (newlySeen.length) {
      const start = seenRows.length + 2;
      updates.push({
        range: `${SEEN}!A${start}:D${start + newlySeen.length - 1}`,
        values: newlySeen.map((d) => [d.id, asText(d.title), nameOf(d.service), today]),
      });
    }
  } catch (e) {
    report.errors.push(`Discovery: ${(e as Error).message}`);
  }

  try {
    await writeValues(updates);
  } catch (e) {
    return NextResponse.json({ ...report, error: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json(report);
}
