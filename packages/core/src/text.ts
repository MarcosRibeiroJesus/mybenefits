/** Tamanho mínimo (após normalização) para um trecho valer como prova. */
export const MIN_QUOTE_LENGTH = 20;

/**
 * Normaliza texto para comparação: minúsculas, sem acentos, aspas e travessões
 * unificados e espaços colapsados. Não altera palavras nem números.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u00A0/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** True se o trecho aparece literalmente (após normalização) no texto da fonte. */
export function containsQuote(sourceText: string, quote: string): boolean {
  const q = normalizeText(quote);
  if (q.length < MIN_QUOTE_LENGTH) return false;
  return normalizeText(sourceText).includes(q);
}
