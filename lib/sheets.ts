import { JWT } from "google-auth-library";
import { SERVICES, serviceByName, type ServiceKey } from "./services";

// Library tab layout (columns A to N)
export const COL = {
  title: 0, year: 1, rating: 2, service: 3, watched: 4, favorite: 5, watchedOn: 6,
  addedBy: 7, addedOn: 8, tmdbId: 9, poster: 10, streamingOn: 11, available: 12, lastChecked: 13,
} as const;
export const LIBRARY = "Library";
export const SEEN = "Seen";

export type Movie = {
  row: number; // 1-based Sheet row
  title: string;
  year: string;
  rating: string;
  service: string;
  watched: boolean;
  favorite: boolean;
  addedBy: string;
  tmdbId: number | null;
  poster: string;
  streamingOn: string;
  available: boolean | null; // null = not checked yet
};

// Credentials come either from the whole service-account JSON file pasted into
// GOOGLE_SERVICE_ACCOUNT_JSON, or from the email and private key as two variables.
function credentials(): { email: string; key: string } | null {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (json) {
    try {
      const j = JSON.parse(json.trim());
      if (j.client_email && j.private_key) return { email: j.client_email, key: j.private_key };
    } catch {
      return null;
    }
  }
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  let key = process.env.GOOGLE_PRIVATE_KEY;
  if (!email || !key) return null;
  key = key.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  return { email: email.trim(), key };
}

export function sheetsConfigured() {
  return Boolean(process.env.SHEET_ID && credentials());
}

export function serviceAccountEmail() {
  return credentials()?.email ?? null;
}

let jwt: JWT | null = null;
async function token() {
  if (!jwt) {
    const c = credentials();
    if (!c) throw new Error("Google service account isn't set up");
    jwt = new JWT({
      email: c.email,
      key: c.key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
  }
  const t = await jwt.getAccessToken();
  if (!t.token) throw new Error("Could not get a Google access token");
  return t.token;
}

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${(process.env.SHEET_ID || "").trim()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google Sheets ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function getValues(range: string): Promise<unknown[][]> {
  const d = await api(`/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
  return d.values ?? [];
}

export async function writeValues(data: { range: string; values: unknown[][] }[]) {
  if (!data.length) return;
  // Chunk to keep each request a sensible size
  for (let i = 0; i < data.length; i += 400) {
    await api(`/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: data.slice(i, i + 400) }),
    });
  }
}

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v)).trim();
const bool = (v: unknown) => v === true || str(v).toUpperCase() === "TRUE";

export async function readLibrary(): Promise<Movie[]> {
  const rows = await getValues(`${LIBRARY}!A2:N`);
  const out: Movie[] = [];
  rows.forEach((r, i) => {
    const title = str(r[COL.title]);
    if (!title) return;
    const avail = str(r[COL.available]);
    const id = Number(r[COL.tmdbId]);
    out.push({
      row: i + 2,
      title,
      year: str(r[COL.year]),
      rating: str(r[COL.rating]).toUpperCase(),
      service: str(r[COL.service]),
      watched: bool(r[COL.watched]),
      favorite: bool(r[COL.favorite]),
      addedBy: str(r[COL.addedBy]),
      tmdbId: Number.isFinite(id) && id > 0 ? id : null,
      poster: str(r[COL.poster]),
      streamingOn: str(r[COL.streamingOn]),
      available: avail === "" ? null : bool(avail),
    });
  });
  return out;
}

// Which of the five services a movie is on right now (falls back to the Service column before the first check)
export function serviceKeys(m: Movie): ServiceKey[] {
  const names = m.streamingOn ? m.streamingOn.split(",") : [m.service];
  const keys = new Set<ServiceKey>();
  for (const n of names) {
    const s = serviceByName(n);
    if (s) keys.add(s.key);
  }
  return SERVICES.filter((s) => keys.has(s.key)).map((s) => s.key);
}

export function todayISO() {
  // Calendar date in the family's time zone, written so Sheets parses it as a date
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
}

export const colLetter = (i: number) => String.fromCharCode(65 + i);
