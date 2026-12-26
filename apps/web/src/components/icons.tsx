import type { Category } from "@mybenefits/core";
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({ width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...p });

export const IconHome = (p: P) => (<svg {...base(p)}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>);
export const IconCard = (p: P) => (<svg {...base(p)}><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M2.5 10h19M6.5 15h4" /></svg>);
export const IconUser = (p: P) => (<svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>);
export const IconShield = (p: P) => (<svg {...base(p)}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>);
export const IconStore = (p: P) => (<svg {...base(p)}><path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3M10 20v-5h4v5" /></svg>);
export const IconPin = (p: P) => (<svg {...base(p)}><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>);
export const IconPlus = (p: P) => (<svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>);
export const IconX = (p: P) => (<svg {...base(p)}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const IconLink = (p: P) => (<svg {...base(p)}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>);
export const IconFlag = (p: P) => (<svg {...base(p)}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>);
export const IconCheck = (p: P) => (<svg {...base(p)}><path d="M5 12l5 5 9-10" /></svg>);
export const IconLock = (p: P) => (<svg {...base(p)}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>);
export const IconChevronLeft = (p: P) => (<svg {...base(p)}><path d="M15 6l-6 6 6 6" /></svg>);
export const IconBell = (p: P) => (<svg {...base(p)}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>);
export const IconPlane = (p: P) => (<svg {...base(p)}><path d="M10.5 13.5L3 11l1-2 8 1 4-5c.8-1 2.5-1 2.8 0 .3.8-.2 1.6-.8 2.2l-4 4 1 8-2 1-2.5-7.5" /></svg>);

const glyph: Record<Category, string> = {
  sala_vip: "M4 15h16M6 15V9a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6M5 19h14",
  seguro: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  garantia: "M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  assistencia: "M12 8v8M8 12h8M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  cinema: "M4 6h16v12H4zM4 10h16M8 6v4M16 6v4",
  estacionamento: "M7 20V4h6a4 4 0 0 1 0 8H7",
  restaurante: "M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10",
  viagem: "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  compras: "M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0",
  entretenimento: "M9 18V6l10-2v12M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  outros: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z",
};

export const categoryColor: Record<Category, string> = {
  sala_vip: "bg-cat-purple text-white",
  seguro: "bg-cat-blue text-white",
  garantia: "bg-cat-green text-white",
  assistencia: "bg-cat-green text-white",
  cinema: "bg-cat-red text-white",
  estacionamento: "bg-cat-yellow text-black",
  restaurante: "bg-cat-red text-white",
  viagem: "bg-cat-purple text-white",
  compras: "bg-cat-yellow text-black",
  entretenimento: "bg-cat-blue text-white",
  outros: "bg-surface-2 text-white",
};

export function CategoryIcon({ category, className = "", large = false }: { category: Category; className?: string; large?: boolean }) {
  return (
    <span className={`inline-flex ${large ? "h-14 w-14" : "h-11 w-11"} shrink-0 items-center justify-center rounded-full ${categoryColor[category]} ${className}`}>
      <svg {...base(large ? { width: 26, height: 26 } : {})}><path d={glyph[category]} /></svg>
    </span>
  );
}
