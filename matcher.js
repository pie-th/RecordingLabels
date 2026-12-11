// Recording Labels — match a visitor's label to the stories you collected.
//
// How it decides (strongest first):
//   1. Same word             "quiet"  → story labelled "quiet"            (1.00)
//   2. Same word in a phrase "too quiet" → "quiet"                       (0.90)
//   3. Same word family      "shy"    → "quiet" (both in the quiet family) (0.75)
//   4. Close spelling        "guiet"  → "quiet" (handles misreads)        (≤0.68)
//   5. Meaning (online only) "introverted" → closest story by a small
//      language model that runs in the browser. Used when 1–4 find
//      nothing strong.
//
// To add your own responses: add a story in index.html with its label and a few
// tags (words people might write that mean the same). To widen what counts as
// "related", edit FAMILIES below. These lists are a starting point I wrote — check them.

export const FAMILIES = [
  ["quiet", "shy", "introvert", "introverted", "reserved", "silent", "timid", "soft spoken", "soft-spoken", "calm", "mute", "awkward", "loner", "private", "closed off", "distant"],
  ["smart", "clever", "intelligent", "genius", "nerd", "nerdy", "gifted", "bright", "brainy", "bookworm", "overachiever", "know it all", "studious", "wise", "talented"],
  ["kind", "nice", "sweet", "caring", "gentle", "generous", "warm", "thoughtful", "soft", "good hearted", "kindhearted", "considerate", "friendly", "helpful", "people pleaser"],
  ["乖", "well behaved", "well-behaved", "good girl", "good boy", "good kid", "obedient", "polite", "not trouble causing", "compliant", "goody two shoes", "perfect child", "people pleaser"],
  ["my name", "name", "nickname", "called", "what people call me"],
  ["loud", "noisy", "too much", "dramatic", "extra", "attention seeker", "annoying", "hyper", "energetic"],
  ["lazy", "unmotivated", "slow", "procrastinator", "useless", "failure", "disappointment"],
  ["strong", "tough", "independent", "brave", "fearless", "resilient", "cold", "emotionless"],
  ["weird", "strange", "odd", "different", "quirky", "outsider", "freak", "alien"],
  ["sensitive", "emotional", "crybaby", "fragile", "soft", "overthinker", "anxious"],
  ["funny", "joker", "clown", "class clown", "comedian", "silly"],
  ["fat", "chubby", "big", "skinny", "short", "tall", "ugly", "pretty", "cute"],
];

export function normalize(s) {
  return String(s || "").toLowerCase()
    .replace(/[“”"'’‘`.,!?;:()\[\]{}*_~]/g, " ")
    .replace(/\s+/g, " ").trim();
}
function stem(w) {
  if (/[^\x00-\x7f]/.test(w) || w.length <= 4) return w;
  return w.replace(/(ness|ment|edly|ingly|ing|ed|ly|ies|es|s)$/, (m) => (m === "ies" ? "y" : ""));
}
const stemPhrase = (p) => normalize(p).split(" ").map(stem).join(" ");

function lev(a, b) { // edit distance, counting a swap of two letters as one edit
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
const spellSim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length);
const containsWords = (hay, needle) => (" " + hay + " ").includes(" " + needle + " ");

const familyOf = (term) => {
  const t = stemPhrase(term);
  return FAMILIES.map((f, i) => (f.some((w) => stemPhrase(w) === t) ? i : -1)).filter((i) => i >= 0);
};

// best lexical score of a label against one story
export function lexicalScore(label, story) {
  const L = stemPhrase(label);
  if (!L) return { score: 0, why: "empty" };
  const raw = [story.label, ...(story.tags || [])];
  const terms = raw.map(stemPhrase).filter(Boolean);
  let best = { score: 0, why: "no match" };
  const take = (score, why) => { if (score > best.score) best = { score, why }; };

  terms.forEach((t, k) => {
    const name = raw[k];
    if (t === L) take(1, `same word "${name}"`);
    else if (containsWords(L, t) || containsWords(t, L)) take(0.9, `shares a word with "${name}"`);
    const sim = spellSim(L, t);
    if (sim >= 0.6 && L.length >= 4) take(0.85 * sim, `close spelling to "${name}"`);
  });
  // word families (also allow a close spelling into a family word)
  const storyFams = new Set(terms.flatMap(familyOf));
  let labelFams = familyOf(label);
  if (!labelFams.length) {
    for (const [i, f] of FAMILIES.entries())
      for (const w of f) if (spellSim(L, stemPhrase(w)) >= 0.8) labelFams.push(i);
  }
  for (const f of labelFams) if (storyFams.has(f)) take(0.75, `same family as "${story.label}"`);
  return best;
}

/* ---------- optional: meaning-based matching in the browser ---------- */
let extractorPromise = null;
export function warmUpSemantic() {
  if (!extractorPromise) {
    extractorPromise = import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2")
      .then(({ pipeline }) => pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" }))
      .catch((err) => { console.warn("[matcher] meaning model unavailable:", err.message); return null; });
  }
  return extractorPromise;
}
const storyVecCache = new Map();
async function semanticScores(label, stories, timeoutMs) {
  const ext = await Promise.race([warmUpSemantic(), new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
  if (!ext) return null;
  const texts = stories.map((s) => [s.label, ...(s.tags || [])].join(", "));
  const need = texts.filter((t) => !storyVecCache.has(t));
  if (need.length) {
    const out = (await ext(need, { pooling: "mean", normalize: true })).tolist();
    need.forEach((t, i) => storyVecCache.set(t, out[i]));
  }
  const [q] = (await ext([label], { pooling: "mean", normalize: true })).tolist();
  return texts.map((t) => storyVecCache.get(t).reduce((acc, v, i) => acc + v * q[i], 0));
}

// pick the most related story. stories: [{id, label, tags}]
export async function bestStory(label, stories, { semantic = true, timeoutMs = 4000 } = {}) {
  const lex = stories.map((s) => ({ id: s.id, ...lexicalScore(label, s) }));
  const top = Math.max(...lex.map((r) => r.score));
  if (top >= 0.7 || !semantic) return choose(lex, top, "words");
  try {
    const sem = await semanticScores(normalize(label), stories, timeoutMs);
    if (sem) {
      const mixed = lex.map((r, i) => ({ ...r, score: Math.max(r.score, sem[i] * 0.9), why: sem[i] * 0.9 > r.score ? `closest in meaning (${sem[i].toFixed(2)})` : r.why }));
      return choose(mixed, Math.max(...mixed.map((r) => r.score)), "meaning");
    }
  } catch (err) { console.warn("[matcher]", err); }
  return choose(lex, top, top > 0 ? "words" : "none");
}
function choose(rows, top, method) {
  const tied = rows.filter((r) => r.score === top);
  const pick = tied[Math.floor(Math.random() * tied.length)];   // ties → vary the suggestion
  return { id: pick.id, score: +top.toFixed(3), why: top > 0 ? pick.why : "nothing related found — random story", method, all: rows };
}

// Handwriting gives several guesses (in English and Chinese). Prefer a guess that
// matches a story strongly; otherwise keep the recogniser's own first guess.
export function pickCandidate(candidates, stories) {
  if (!candidates.length) return null;
  const score = (c) => Math.max(...stories.map((st) => lexicalScore(c, st).score));
  const first = candidates[0];
  if (score(first) >= 0.7) return first;
  // only swap to a lower guess when it is almost certainly a story word (exact / phrase)
  const alt = candidates.slice(1, 4).find((c) => score(c) >= 0.9);
  return alt || first;
}
