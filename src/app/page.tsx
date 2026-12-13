import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listItems, summary, type ItemStatus } from "@/lib/items";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StatusBadge, priceRange, sek } from "@/components/ui";

const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "All" },
  { key: "appraised", label: "To decide" },
  { key: "listed", label: "On Tradera" },
  { key: "sold", label: "Sold" },
  { key: "skipped", label: "Not selling" },
  { key: "error", label: "Needs retry" },
];

export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Loading…</p>}>
      <Overview searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const items = listItems(status || undefined);
  const s = summary();
  const appraising = items.some((i) => i.status === "appraising");

  return (
    <div className="space-y-6">
      <AutoRefresh active={appraising} />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Items" value={String(s.total)} sub={`${s.todo} to handle`} />
        <Stat label="Estimated value" value={priceRange(s.est_low || null, s.est_high || null)} sub="unsold items" />
        <Stat label="On Tradera" value={String(s.listed)} sub="active listings" />
        <Stat label="Sold" value={sek(s.sold_total)} sub={`${s.sold} items`} />
      </section>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key ? `/?status=${f.key}` : "/"}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${
              status === f.key ? "bg-stone-900 text-white" : "bg-white text-stone-700 border border-stone-200 hover:bg-stone-100"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-stone-600">{status ? "No items with this status." : "No items yet."}</p>
          {!status && (
            <Link href="/items/new" className="mt-4 inline-block rounded-lg bg-stone-900 px-4 py-2 text-sm text-white">
              Photograph your first item
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/items/${item.id}`} className="flex items-center gap-3 p-3 hover:bg-stone-50 sm:gap-4">
                <div className="h-16 w-16 flex-none overflow-hidden rounded-lg bg-stone-100">
                  {item.cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/images/${item.cover}`} alt="" className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {item.name ?? (item.status === "appraising" ? "Identifying…" : `Item #${item.id}`)}
                  </div>
                  <div className="truncate text-sm text-stone-500">
                    {item.title ?? item.notes ?? ""}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 sm:hidden">
                    <StatusBadge status={item.status as ItemStatus} demo={!!item.tradera_demo} />
                  </div>
                </div>
                <div className="hidden sm:block">
                  <StatusBadge status={item.status as ItemStatus} demo={!!item.tradera_demo} />
                </div>
                <div className="w-28 flex-none text-right text-sm sm:w-36">
                  {item.status === "sold" && item.sold_price !== null ? (
                    <span className="font-semibold text-violet-700">{sek(item.sold_price)}</span>
                  ) : (
                    <span className="font-medium">{priceRange(item.price_low, item.price_high)}</span>
                  )}
                  {item.confidence && item.status !== "sold" && (
                    <div className="text-xs text-stone-400">{item.confidence} confidence</div>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
      <div className="text-xs text-stone-400">{sub}</div>
    </div>
  );
}
