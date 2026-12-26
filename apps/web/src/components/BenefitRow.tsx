"use client";

import type { BenefitDTO, Place } from "@mybenefits/core";
import { CategoryIcon } from "./icons";
import { TrustBadge, formatDistance } from "./ui";

export function BenefitRow({ benefit, cards, place, onOpen }: { benefit: BenefitDTO; cards?: string[]; place?: Place; onOpen: () => void }) {
  const where = place
    ? place.name
    : benefit.locationType === "online"
      ? "Compras online"
      : benefit.locationType === "airport"
        ? "Neste aeroporto"
        : "Vale em qualquer lugar";
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center gap-3.5 rounded-[18px] bg-surface p-3 text-left transition hover:bg-surface-2">
        <CategoryIcon category={benefit.category} />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block truncate text-[15px] font-semibold">{benefit.title}</span>
          <span className="block truncate text-xs text-muted">
            {where}
            {cards && cards.length ? ` · ${cards.join(", ")}` : ""}
          </span>
          <TrustBadge b={benefit} />
        </span>
        {place && <span className="shrink-0 text-sm font-semibold tabular-nums">{formatDistance(place.distanceM)}</span>}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-[#71717a]">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </li>
  );
}
