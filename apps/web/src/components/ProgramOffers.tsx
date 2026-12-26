import type { UserCardDTO } from "@mybenefits/core";
import { IconLink } from "./icons";

type Program = NonNullable<UserCardDTO["program"]>;

/**
 * Link para as ofertas no site oficial do programa da bandeira (ex.: Mastercard Surpreenda).
 * O app não copia as ofertas: os termos do programa só permitem uso pessoal e proíbem coleta por robôs.
 */
export function ProgramOffersLink({ program, compact = false }: { program: Program; compact?: boolean }) {
  if (!program.offersUrl) return null;
  return (
    <a
      href={program.offersUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold hover:bg-surface ${compact ? "mt-3 w-full" : ""}`}
    >
      Ver ofertas no {program.name} <IconLink width={15} height={15} />
    </a>
  );
}

/** Programas com página de ofertas entre os cartões do usuário, sem repetir. */
export function programsWithOffers(cards: UserCardDTO[]): Program[] {
  const seen = new Map<string, Program>();
  for (const c of cards) if (c.program?.offersUrl && !seen.has(c.program.offersUrl)) seen.set(c.program.offersUrl, c.program);
  return [...seen.values()];
}
