/**
 * Content language detection (offline, no dependency) for the languages the template ships texts for.
 * Many WordPress sites declare the wrong language (the install default "en-US" on a Romanian or German site);
 * the wrong <html lang> hurts SEO and screen readers, and picks the wrong interface texts.
 */

const WORDS: Record<string, string[]> = {
  en: "the and of to is for you with that are your we our this from have will can be it".split(" "),
  ro: "și în pentru este care din să nu sau mai vă cu sunt despre dacă poate fi acest această noi".split(" "),
  de: "und der die das ist mit für sie ich nicht den auf ein eine wir ihre sich auch oder werden".split(" "),
  fr: "les et des est pour vous une dans que avec sur pas nous votre sont du au ce qui plus".split(" "),
  es: "los las y que en es para con una por su del al como más pero sus este está nuestro".split(" "),
  it: "il di che per una sono con non del della alla gli nel anche come questo più siamo tuo vostro".split(" "),
  nl: "het een en van voor met je op niet zijn wij ons uw ook maar dat bij naar wordt deze".split(" "),
  pt: "os as que em para com uma não do da se por mais como seu sua são também você nosso".split(" "),
};

/** Letters that point strongly to one language. */
const LETTERS: Record<string, RegExp> = {
  ro: /[șşțţăâî]/g,
  de: /[äöüß]/g,
  es: /[ñ¿¡]/g,
  pt: /[ãõ]/g,
  fr: /[èêëàçœ]/g,
  it: /[òù]/g,
};

const languagesOf = new Map<string, string[]>();
for (const [lang, words] of Object.entries(WORDS)) for (const w of words) languagesOf.set(w, [...(languagesOf.get(w) ?? []), lang]);

export interface DetectedLanguage {
  lang: string;
  /** best score / second best score (>= 1.5 means clear) */
  ratio: number;
  /** words that matched for the winner */
  hits: number;
}

export function detectLanguage(text: string): DetectedLanguage | null {
  const lower = text.toLowerCase().slice(0, 30_000);
  const tokens = lower.split(/[^\p{L}]+/u).filter(Boolean);
  if (tokens.length < 30) return null;
  const score: Record<string, number> = Object.fromEntries(Object.keys(WORDS).map((l) => [l, 0]));
  const hits: Record<string, number> = { ...score };
  for (const t of tokens) {
    const langs = languagesOf.get(t);
    if (!langs) continue;
    for (const l of langs) {
      score[l] += 1 / langs.length; // shared words count less
      hits[l]++;
    }
  }
  for (const [l, re] of Object.entries(LETTERS)) score[l] += (lower.match(re)?.length ?? 0) * 0.5;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (!best || best[1] < 8) return null;
  return { lang: best[0], ratio: best[1] / Math.max(0.5, second[1]), hits: hits[best[0]] };
}

/**
 * The language to use: the declared one, unless the content is clearly in another supported language.
 * Returns the corrected tag and a human-readable reason when it changed.
 */
export function resolveLanguage(declared: string, sample: string): { lang: string; note?: string } {
  const d = detectLanguage(sample);
  const base = (declared || "").slice(0, 2).toLowerCase();
  if (!d || d.ratio < 1.5) return { lang: declared || "en" };
  if (d.lang === base) return { lang: declared };
  return {
    lang: d.lang,
    note: `The original site declares its language as "${declared || "none"}", but its content is in "${d.lang}". The new site uses "${d.lang}" (better for Google and screen readers).`,
  };
}
