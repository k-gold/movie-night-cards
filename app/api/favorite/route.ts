import { NextResponse } from "next/server";
import { LIBRARY, sheetsConfigured, writeValues } from "@/lib/sheets";
import { locateRow } from "@/lib/rows";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sheetsConfigured()) return NextResponse.json({ error: "Google Sheet not connected" }, { status: 503 });
  const { row, title, favorite } = (await req.json().catch(() => ({}))) as {
    row?: number;
    title?: string;
    favorite?: boolean;
  };
  if (!title) return NextResponse.json({ error: "Missing title" }, { status: 400 });
  try {
    const r = await locateRow(Number(row), title);
    if (!r) return NextResponse.json({ error: "Movie not found in the Sheet" }, { status: 404 });
    await writeValues([{ range: `${LIBRARY}!F${r}`, values: [[Boolean(favorite)]] }]);
    return NextResponse.json({ ok: true, row: r });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
