const LATEX_SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\(?:approx|cong)\b/g, '≈'],
  [/\\(?:longrightarrow|rightarrow|to)\b/g, '→'],
  [/\\(?:longleftarrow|leftarrow)\b/g, '←'],
  [/\\(?:longleftrightarrow|leftrightarrow|iff|implies)\b/g, '↔'],
  [/\\(?:Rightarrow)\b/g, '⇒'],
  [/\\(?:Leftarrow)\b/g, '⇐'],
  [/\\(?:neq|ne)\b/g, '≠'],
  [/\\(?:leq|le)\b/g, '≤'],
  [/\\(?:geq|ge)\b/g, '≥'],
  [/\\times\b/g, '×'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\(?:dots|ldots|cdots)\b/g, '…'],
  [/\\sim\b/g, '~'],
  [/\\cdot\b/g, '·'],
];

/**
 * Normalizes inline LaTeX math symbols (e.g. `$\approx$`, `\rightarrow`) that
 * sometimes appear in authored explanations into clean Unicode characters
 * while preserving ordinary currency values like `$50`.
 */
export function formatStudyText(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw.replace(/\$([^$\n]*\\[a-zA-Z]+[^$\n]*)\$/g, '$1');
  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}
