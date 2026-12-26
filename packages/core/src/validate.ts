import { canonicalUrl, isOfficialUrl } from "./domains";
import { containsQuote } from "./text";
import { ExtractedBenefitSchema, type ExtractedBenefit, type SourceDocument } from "./types";

export type RejectionReason =
  | "schema"
  | "unofficial_domain"
  | "source_mismatch"
  | "quote_not_found"
  | "expired"
  | "missing_location_target";

export interface ValidationResult {
  ok: boolean;
  reasons: RejectionReason[];
}

/**
 * Checagens feitas por código, sem confiar na IA:
 * formato, domínio oficial, URL = documento lido, trecho literal presente,
 * validade e alvo de localização coerente.
 */
export function validateCandidate(
  candidate: ExtractedBenefit,
  doc: SourceDocument,
  officialDomains: readonly string[],
  now: Date,
): ValidationResult {
  const reasons: RejectionReason[] = [];

  if (!ExtractedBenefitSchema.safeParse(candidate).success) reasons.push("schema");
  if (!isOfficialUrl(candidate.sourceUrl, officialDomains) || !isOfficialUrl(doc.url, officialDomains)) {
    reasons.push("unofficial_domain");
  }
  if (canonicalUrl(candidate.sourceUrl) !== canonicalUrl(doc.url)) reasons.push("source_mismatch");
  if (!containsQuote(doc.text, candidate.evidenceQuote)) reasons.push("quote_not_found");

  if (candidate.validUntil) {
    const end = endOfDay(candidate.validUntil);
    if (!end || end.getTime() < now.getTime()) reasons.push("expired");
  }

  if (candidate.locationType === "chain" && candidate.chains.length === 0) reasons.push("missing_location_target");

  return { ok: reasons.length === 0, reasons };
}

/** "2026-12-25" → fim do dia em UTC-3 (horário de Brasília), como Date. */
export function endOfDay(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const d = new Date(`${isoDate}T23:59:59.999-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
