import { LIBRARY, getValues, readLibrary } from "./sheets";

// Rows can move if someone sorts or edits the Sheet while the game is open,
// so confirm the title before writing, and look it up again if it moved.
export async function locateRow(row: number, title: string): Promise<number | null> {
  if (Number.isInteger(row) && row >= 2) {
    const v = await getValues(`${LIBRARY}!A${row}`);
    if (String(v[0]?.[0] ?? "").trim() === title.trim()) return row;
  }
  const lib = await readLibrary();
  return lib.find((m) => m.title === title.trim())?.row ?? null;
}
