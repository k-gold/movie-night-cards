// Loose title matching so "wimpy kid", "Mitchels vs Machines" or "the lego movie" still find the right movie.

export function normalize(s: string) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrams(s: string) {
  const t = s.replace(/ /g, "");
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

function dice(a: string, b: string) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.length || !B.length) return a === b ? 1 : 0;
  const counts = new Map<string, number>();
  for (const g of A) counts.set(g, (counts.get(g) ?? 0) + 1);
  let hits = 0;
  for (const g of B) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      hits++;
      counts.set(g, c - 1);
    }
  }
  return (2 * hits) / (A.length + B.length);
}

// 0 to 1: how well a typed query matches a title
export function matchScore(query: string, title: string) {
  const q = normalize(query);
  const t = normalize(title);
  if (!q || !t) return 0;
  if (q === t) return 1;
  if (q.length >= 3 && t.includes(q)) return 0.9;
  const qWords = q.split(" ");
  const tWords = new Set(t.split(" "));
  const wordHits = qWords.filter((w) => w.length > 1 && [...tWords].some((tw) => tw.startsWith(w) || dice(w, tw) > 0.75)).length;
  const wordScore = qWords.length ? (wordHits / qWords.length) * 0.85 : 0;
  return Math.max(dice(q, t), wordScore);
}
