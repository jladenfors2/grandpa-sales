import type { ItemStatus } from "@/lib/items";

export function sek(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  return `${n.toLocaleString("sv-SE")} kr`;
}

export function priceRange(low: number | null, high: number | null): string {
  if (low === null && high === null) return "–";
  if (low === high || high === null) return sek(low);
  if (low === null) return sek(high);
  return `${low.toLocaleString("sv-SE")}–${high.toLocaleString("sv-SE")} kr`;
}

const STATUS_STYLE: Record<ItemStatus, string> = {
  new: "bg-stone-100 text-stone-700",
  appraising: "bg-amber-100 text-amber-800 animate-pulse",
  appraised: "bg-sky-100 text-sky-800",
  error: "bg-red-100 text-red-800",
  listed: "bg-emerald-100 text-emerald-800",
  sold: "bg-violet-100 text-violet-800",
  skipped: "bg-stone-200 text-stone-500",
};

const STATUS_TEXT: Record<ItemStatus, string> = {
  new: "Ny",
  appraising: "Värderas…",
  appraised: "Värderad",
  error: "Misslyckades",
  listed: "På Tradera",
  sold: "Såld",
  skipped: "Säljs inte",
};

const CONFIDENCE_TEXT: Record<string, string> = { low: "låg", medium: "medel", high: "hög" };

/** Confidence label shown next to prices, e.g. "medel säkerhet". */
export function confidenceText(c: string): string {
  return `${CONFIDENCE_TEXT[c] ?? c} säkerhet`;
}

export function StatusBadge({ status, demo }: { status: ItemStatus; demo?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}
    >
      {STATUS_TEXT[status]}
      {demo && status === "listed" ? <span className="opacity-70">(demo)</span> : null}
    </span>
  );
}

export const btn =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed";
export const btnPrimary = `${btn} bg-stone-900 text-white hover:bg-stone-700`;
export const btnSecondary = `${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50`;
export const btnDanger = `${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`;
export const input =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200";
export const label = "block text-xs font-medium uppercase tracking-wide text-stone-500 mb-1";
export const card = "rounded-xl border border-stone-200 bg-white p-4 sm:p-5";
