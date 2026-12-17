import { NextResponse } from "next/server";
import { SERVICES, type ServiceKey } from "@/lib/services";
import { LIBRARY, readLibrary, sheetsConfigured, todayISO, writeValues } from "@/lib/sheets";
import { normalize } from "@/lib/fuzzy";

export const dynamic = "force-dynamic";

type Slip = {
  picker: string;
  tmdbId: number | null;
  title: string;
  year: string;
  poster: string;
  rating: string;
  services: ServiceKey[];
};

const asText = (s: string) => (/^[\d=+\-@]/.test(s) ? `'${s}` : s);

// Before the spin: add any cup picks that aren't in the library yet
export async function POST(req: Request) {
  if (!sheetsConfigured()) return NextResponse.json({ added: [] });
  const { slips } = (await req.json().catch(() => ({}))) as { slips?: Slip[] };
  if (!Array.isArray(slips)) return NextResponse.json({ error: "No slips" }, { status: 400 });

  try {
    const lib = await readLibrary();
    const ids = new Set(lib.map((m) => m.tmdbId).filter(Boolean));
    const keys = new Set(lib.map((m) => `${normalize(m.title)}|${m.year}`));
    const today = todayISO();
    let nextRow = Math.max(1, ...lib.map((m) => m.row)) + 1;
    const updates: { range: string; values: unknown[][] }[] = [];
    const added: string[] = [];

    for (const s of slips) {
      const key = `${normalize(s.title)}|${s.year}`;
      if ((s.tmdbId && ids.has(s.tmdbId)) || keys.has(key)) continue;
      const names = SERVICES.filter((x) => s.services.includes(x.key)).map((x) => x.name);
      const who = String(s.picker || "").trim().slice(0, 30);
      updates.push({
        range: `${LIBRARY}!A${nextRow}:N${nextRow}`,
        values: [[
          asText(s.title), s.year, s.rating, names[0] ?? "", false, false, "",
          who ? `${who} (cup)` : "Cup", today, s.tmdbId ?? "", s.poster, names.join(", "), names.length > 0, today,
        ]],
      });
      if (s.tmdbId) ids.add(s.tmdbId);
      keys.add(key);
      added.push(s.title);
      nextRow++;
    }
    await writeValues(updates);
    return NextResponse.json({ added });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
