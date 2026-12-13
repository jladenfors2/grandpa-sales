import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { heroImages, listItems, summary, type ItemStatus } from "@/lib/items";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StatusBadge, confidenceText, priceRange, sek } from "@/components/ui";

const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "Alla" },
  { key: "appraised", label: "Att avgöra" },
  { key: "listed", label: "På Tradera" },
  { key: "sold", label: "Sålda" },
  { key: "skipped", label: "Säljs inte" },
  { key: "error", label: "Misslyckade" },
];

export default function Home(props: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Laddar…</p>}>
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
  const hero = heroImages();

  return (
    <div className="space-y-6">
      <AutoRefresh active={appraising} />

      <Hero chosen={hero.chosen} recent={hero.recent} total={s.total} />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Föremål" value={String(s.total)} sub={`${s.todo} att hantera`} />
        <Stat label="Uppskattat värde" value={priceRange(s.est_low || null, s.est_high || null)} sub="osålda föremål" />
        <Stat label="På Tradera" value={String(s.listed)} sub="aktiva annonser" />
        <Stat label="Sålt" value={sek(s.sold_total)} sub={`${s.sold} föremål`} />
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
          <p className="text-stone-600">{status ? "Inga föremål med den här statusen." : "Inga föremål än."}</p>
          {!status && (
            <Link href="/items/new" className="mt-4 inline-block rounded-lg bg-stone-900 px-4 py-2 text-sm text-white">
              Fotografera ditt första föremål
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
                    {item.name ?? (item.status === "appraising" ? "Identifierar…" : `Föremål #${item.id}`)}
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
                    <div className="text-xs text-stone-400">{confidenceText(item.confidence)}</div>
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

/** Header title; set ESTATE_TITLE to change it, e.g. "Morfars saker". */
const HERO_TITLE = process.env.ESTATE_TITLE || "Farfars saker";

function Hero({ chosen, recent, total }: { chosen: string | null; recent: string[]; total: number }) {
  const tiles = chosen ? [chosen] : recent.slice(0, recent.length >= 4 ? (recent.length >= 8 ? 8 : 4) : 1);
  return (
    <section className="relative -mx-4 overflow-hidden bg-stone-800 sm:mx-0 sm:rounded-2xl">
      {tiles.length > 0 && (
        <div
          className={`absolute inset-0 grid ${
            tiles.length === 8 ? "grid-cols-4 grid-rows-2" : tiles.length === 4 ? "grid-cols-4" : "grid-cols-1"
          }`}
        >
          {tiles.map((f) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={f} src={`/api/images/${f}`} alt="" className="h-full w-full object-cover" />
          ))}
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-stone-950/85 via-stone-950/45 to-stone-950/20" />
      <div className="relative flex min-h-44 flex-col justify-end p-5 sm:min-h-60 sm:p-7">
        <h1 className="text-2xl font-semibold text-white drop-shadow sm:text-3xl">{HERO_TITLE}</h1>
        <p className="mt-1 text-sm text-stone-200">
          {total === 0
            ? "Fotografera ett föremål för att komma igång. Dina bilder visas här."
            : `${total} föremål fotograferade`}
        </p>
        {total > 0 && !chosen && (
          <p className="mt-2 text-xs text-stone-300">
            Tips: öppna ett föremål och välj &rdquo;Använd som bakgrund&rdquo; för att välja en bild till den här rubriken.
          </p>
        )}
      </div>
    </section>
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
