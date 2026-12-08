// Locale-aware text folding for client-side search.
//
// Arabic users routinely type the same word in different orthographies: with or
// without tashkeel, with alef variants (أ إ آ ا), with ة or ه, with ى or ي, and
// with Arabic-Indic digits. A plain `toLowerCase().includes()` treats each form
// as a different word, so search silently misses matches. Folding both the
// haystack and the needle to a canonical form fixes that without touching the
// displayed text.

const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_TATWEEL = /\u0640/g;
const INVISIBLE_CONTROLS =
  /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const ARABIC_PUNCTUATION = /[\u060C\u061B\u061F]/g;
const ARABIC_LETTER_FOLDING: ReadonlyArray<readonly [RegExp, string]> = [
  // Alef variants carry the same base letter for matching.
  [/[\u0622\u0623\u0625\u0671]/g, "\u0627"],
  // Alef maqsura and yeh with hamza both read as yeh.
  [/[\u0649\u0626]/g, "\u064A"],
  // Waw with hamza reads as waw.
  [/\u0624/g, "\u0648"],
  // Teh marbuta and heh with yeh read as heh.
  [/[\u0629\u06C0]/g, "\u0647"],
  // Persian/Urdu keyboard variants of kaf, yeh, and heh.
  [/\u06A9/g, "\u0643"],
  [/\u06CC/g, "\u064A"],
  [/\u06C1/g, "\u0647"],
];

const ARABIC_INDIC_DIGITS = /[\u0660-\u0669]/g;
const EASTERN_ARABIC_INDIC_DIGITS = /[\u06F0-\u06F9]/g;

function toAsciiDigit(char: string, base: number): string {
  return String(char.charCodeAt(0) - base);
}

/**
 * Fold text into a canonical, case-insensitive form for substring search.
 * The result is not meant for display.
 */
export function normalizeSearchText(value: string): string {
  if (!value) return "";

  let folded = value
    .normalize("NFKC")
    .replace(ARABIC_DIACRITICS, "")
    .replace(ARABIC_TATWEEL, "")
    .replace(INVISIBLE_CONTROLS, "")
    .replace(ARABIC_PUNCTUATION, " ");

  for (const [pattern, replacement] of ARABIC_LETTER_FOLDING) {
    folded = folded.replace(pattern, replacement);
  }

  return folded
    .replace(ARABIC_INDIC_DIGITS, (digit) => toAsciiDigit(digit, 0x0660))
    .replace(EASTERN_ARABIC_INDIC_DIGITS, (digit) =>
      toAsciiDigit(digit, 0x06f0),
    )
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether every whitespace-separated term of `query` appears in at least one of
 * the `haystack` strings. An empty query matches everything, and either side is
 * folded with {@link normalizeSearchText} first.
 */
export function matchesSearchText(
  haystack: string | readonly string[],
  query: string,
): boolean {
  const terms = normalizeSearchText(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;

  const values = Array.isArray(haystack) ? haystack : [haystack];
  const normalizedValues = values.map(normalizeSearchText);

  return terms.every((term) =>
    normalizedValues.some((value) => value.includes(term)),
  );
}
