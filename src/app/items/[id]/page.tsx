import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { reappraise, removeItem, setStatus, splitOff } from "@/app/actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { StatusBadge, btnDanger, btnPrimary, btnSecondary, card, confidenceText, input, priceRange } from "@/components/ui";
import { getImages, getItem, parseAppraisal, secondsSinceUpdate, type ItemStatus } from "@/lib/items";
import { getCategories, traderaStatus, type Category } from "@/lib/tradera";
import { getSetting } from "@/lib/db";
import {
  AddPhotos,
  CheckRequestButton,
  ConfirmButton,
  DetailsForm,
  Gallery,
  LinkForm,
  ListingForm,
  SoldForm,
} from "./forms";

const RECOMMENDATION: Record<string, string> = {
  sell_on_tradera: "Sälj på Tradera",
  split_into_separate_listings: "Dela upp i separata annonser",
  sell_bundled: "Sälj som paket med liknande föremål",
  sell_locally: "Sälj lokalt (Blocket, Facebook, loppis)",
  donate_or_discard: "Skänk eller släng",
  get_expert_valuation: "Låt en expert värdera först",
};

export default function ItemPage(props: PageProps<"/items/[id]">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Laddar…</p>}>
      <ItemView params={props.params} />
    </Suspense>
  );
}

async function ItemView({ params }: { params: PageProps<"/items/[id]">["params"] }) {
  await connection();
  const id = Number((await params).id);
  const item = id ? getItem(id) : undefined;
  if (!item) notFound();
  const images = getImages(id);
  const a = parseAppraisal(item);
  const status = item.status as ItemStatus;
  const tradera = traderaStatus();
  let categories: Category[] = [];
  if (tradera.mode !== "demo" && (status === "appraised" || status === "error" || status === "new")) {
    categories = await getCategories().catch(() => []);
  }

  // If the server restarted mid-appraisal the item would be stuck; offer a retry after 5 min.
  const stuck = status === "appraising" && secondsSinceUpdate(id) > 5 * 60;

  return (
    <div className="space-y-5">
      <AutoRefresh active={status === "appraising" && !stuck} />
      <div className="flex items-center gap-2 text-sm">
        <Link href="/" className="text-stone-500 hover:text-stone-900">
          ← Alla föremål
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Left: photos */}
        <div className="space-y-3">
          <Gallery
            images={images.map((i) => ({ id: i.id, src: `/api/images/${i.filename}`, filename: i.filename }))}
            background={getSetting("background_image")}
          />
          <AddPhotos itemId={id} />
        </div>

        {/* Right: appraisal */}
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={status} demo={!!item.tradera_demo} />
              <span className="text-xs text-stone-400">#{item.id}</span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold">
              {item.name ?? (status === "appraising" ? "Identifierar…" : `Föremål #${item.id}`)}
            </h1>
            {item.notes && <p className="mt-1 text-sm text-stone-500">Dina anteckningar: {item.notes}</p>}
          </div>

          {status === "appraising" && (
            <div className={`${card} border-amber-200 bg-amber-50`}>
              <p className="font-medium text-amber-900">
                {stuck ? "Värderingen verkar ha fastnat." : "AI:n tittar på bilderna och söker efter jämförbara försäljningar…"}
              </p>
              <p className="text-sm text-amber-800">
                {stuck ? "Starta om den nedan." : "Tar oftast 30–90 sekunder. Sidan uppdateras av sig själv."}
              </p>
              {stuck && (
                <form action={reappraise.bind(null, id)} className="mt-3">
                  <button className={btnPrimary}>Värdera igen</button>
                </form>
              )}
            </div>
          )}

          {status === "error" && (
            <div className={`${card} border-red-200 bg-red-50`}>
              <p className="font-medium text-red-900">Värderingen misslyckades</p>
              <p className="text-sm text-red-800">{item.error}</p>
              <form action={reappraise.bind(null, id)} className="mt-3">
                <button className={btnPrimary}>Försök igen</button>
              </form>
            </div>
          )}

          {status === "new" && !a && (
            <form action={reappraise.bind(null, id)} className={card}>
              <p className="mb-3 text-sm text-stone-600">Inte värderat än.</p>
              <button className={btnPrimary}>Värdera nu</button>
            </form>
          )}

          {a && (
            <div className={card}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-stone-500">Uppskattat pris</div>
                  <div className="text-3xl font-semibold">{priceRange(item.price_low, item.price_high)}</div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    a.confidence === "high"
                      ? "bg-emerald-100 text-emerald-800"
                      : a.confidence === "medium"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-stone-200 text-stone-700"
                  }`}
                >
                  {confidenceText(a.confidence)}
                </span>
              </div>

              <div className="mt-4 rounded-lg bg-stone-50 p-3 text-sm">
                <span className="font-medium">{RECOMMENDATION[a.recommendation] ?? a.recommendation}.</span>{" "}
                {a.recommendation_note}
              </div>

              {(a.lot_items?.length ?? 0) > 0 && (
                <div className="mt-4">
                  <div className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">
                    {a.lot_type === "set" ? "Delar i setet" : `${a.lot_items.length} föremål på bilderna`}
                  </div>
                  <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
                    {a.lot_items.map((p, i) => (
                      <li key={i} className="flex items-center gap-3 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{p.name}</div>
                          {p.note && <div className="text-xs text-stone-500">{p.note}</div>}
                        </div>
                        <div className="whitespace-nowrap">{priceRange(p.price_low_sek, p.price_high_sek)}</div>
                        {a.lot_type === "multiple_items" && (
                          <form action={splitOff.bind(null, id, p.name)}>
                            <button className="whitespace-nowrap text-xs text-stone-600 underline hover:text-stone-900" title="Skapa ett eget föremål för den här delen, med samma bilder">
                              Eget föremål →
                            </button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {a.material_value_note && (
                <div className="mt-3 rounded-lg bg-stone-50 p-3 text-sm">
                  <span className="font-medium">Metallvärde: </span>
                  {a.material_value_note}
                </div>
              )}

              <dl className="mt-4 space-y-3 text-sm">
                <Row term="Vad det är">{a.identification}</Row>
                {a.about_item && (
                  <Row term="Mer om föremålet">
                    <div className="space-y-2 whitespace-pre-line">{a.about_item}</div>
                  </Row>
                )}
                {(a.maker || a.era) && <Row term="Tillverkare och tid">{[a.maker, a.era].filter(Boolean).join(", ")}</Row>}
                <Row term="Skick">{a.condition_notes}</Row>
                <Row term="Varför det här priset">{a.price_reasoning}</Row>
              </dl>

              {a.comparables.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">Jämförelser</div>
                  <ul className="space-y-1 text-sm">
                    {a.comparables.map((c, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {c.url ? (
                            <a href={c.url} target="_blank" rel="noreferrer" className="underline decoration-stone-300 hover:decoration-stone-900">
                              {c.title}
                            </a>
                          ) : (
                            c.title
                          )}
                        </span>
                        <span className="whitespace-nowrap text-stone-600">
                          {c.price_sek ? `${c.price_sek.toLocaleString("sv-SE")} kr` : "–"}
                          <span className="ml-1 text-xs text-stone-400">{c.sold ? "sålt" : "utropat"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {a.follow_up_questions.length > 0 && (
                <div className="mt-4 rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm text-sky-900">
                  <div className="font-medium">För en bättre uppskattning</div>
                  <ul className="ml-4 list-disc">
                    {a.follow_up_questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(a.other_items_noticed?.length ?? 0) > 0 && (
                <div className="mt-4 rounded-lg border border-violet-100 bg-violet-50 p-3 text-sm text-violet-900">
                  <div className="font-medium">Syns också i bakgrunden</div>
                  <ul className="ml-4 list-disc">
                    {a.other_items_noticed.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                  <Link href="/items/new" className="mt-1 inline-block underline">
                    Fotografera som eget föremål →
                  </Link>
                </div>
              )}

              {status !== "appraising" && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm text-stone-600">Värdera om med mer information</summary>
                  <form action={reappraise.bind(null, id)} className="mt-2 space-y-2">
                    <textarea
                      name="notes"
                      rows={3}
                      className={input}
                      defaultValue={item.notes}
                      placeholder="Lägg till detaljer, t.ex. 'stämpeln säger Gustavsberg Argenta 1042', mått…"
                    />
                    <p className="text-xs text-stone-500">Tips: lägg först till närbilder (till vänster) och värdera sedan om.</p>
                    <button className={btnSecondary}>Värdera om</button>
                  </form>
                </details>
              )}
            </div>
          )}

          {/* Tradera */}
          {status === "listed" || status === "sold" ? (
            <div className={card}>
              <h2 className="font-semibold">Tradera</h2>
              {item.tradera_url && (
                <p className="mt-1 text-sm">
                  <a href={item.tradera_url} target="_blank" rel="noreferrer" className="font-medium underline">
                    Visa annonsen {item.tradera_item_id ? `#${item.tradera_item_id}` : ""}
                  </a>
                  {item.tradera_demo ? (
                    <span className="ml-2 text-xs text-amber-700">Demoannons: finns inte på riktigt på Tradera</span>
                  ) : null}
                </p>
              )}
              {item.listed_at && (
                <p className="text-xs text-stone-500">Upplagd {new Date(item.listed_at).toLocaleString("sv-SE")}</p>
              )}
              {item.tradera_request_id && !item.tradera_demo ? <CheckRequestButton itemId={id} /> : null}
              {status === "listed" && <SoldForm itemId={id} defaultPrice={item.start_price} />}
              <form action={setStatus.bind(null, id, "appraised")} className="mt-3">
                <button className="text-sm text-stone-500 underline">
                  {status === "sold" ? "Ångra såld och koppla bort annonsen" : "Koppla bort annonsen (t.ex. om den inte såldes)"}
                </button>
              </form>
            </div>
          ) : (
            (a || status === "appraised") && (
              <div className={card}>
                <h2 className="font-semibold">Annonsförslag</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Ett kort utkast från AI:n. Ändra texten som du vill, spara den, kopiera den eller publicera direkt på Tradera.
                </p>
                {tradera.mode === "demo" && (
                  <p className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                    Demoläge: inga API-nycklar för Tradera är inlagda, så annonsen simuleras. Kopiera texten nedan och
                    lägg upp den själv på tradera.com, eller lägg in API-nycklar (se <Link href="/settings" className="underline">Inställningar</Link>).
                  </p>
                )}
                {tradera.mode === "needs-login" && (
                  <p className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                    Koppla först ditt Tradera-konto under <Link href="/settings" className="underline">Inställningar</Link>.
                  </p>
                )}
                {(a?.photo_warnings?.length ?? 0) > 0 && (
                  <div className="mt-2 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-900">
                    <div className="font-medium">Kontrollera bilderna innan du publicerar</div>
                    <ul className="ml-4 list-disc">
                      {a!.photo_warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs">Alla bilder på föremålet laddas upp till Tradera. Ta bort eller ta om bilder som inte ska vara offentliga.</p>
                  </div>
                )}
                <ListingForm
                  key={item.appraisal_json?.length ?? 0}
                  itemId={id}
                  pickupDefault={a?.shipping === "pickup_only"}
                  mode={tradera.mode}
                  categories={categories}
                  suggestedCategory={item.category ?? ""}
                  defaults={{
                    title: item.title ?? "",
                    description: item.description ?? "",
                    startPrice: item.start_price,
                    buyNowPrice: item.buy_now_price,
                  }}
                />
                <div className="mt-4 border-t border-stone-100 pt-4">
                  <LinkForm itemId={id} />
                </div>
              </div>
            )
          )}

          <details className={card}>
            <summary className="cursor-pointer font-semibold">Redigera uppgifter</summary>
            <DetailsForm
              itemId={id}
              item={{
                name: item.name ?? "",
                title: item.title ?? "",
                description: item.description ?? "",
                category: item.category ?? "",
                price_low: item.price_low,
                price_high: item.price_high,
                start_price: item.start_price,
                buy_now_price: item.buy_now_price,
                notes: item.notes,
              }}
            />
          </details>

          <div className="flex flex-wrap gap-2">
            {status !== "skipped" && status !== "listed" && status !== "sold" && (
              <form action={setStatus.bind(null, id, "skipped")}>
                <button className={btnSecondary}>Ska inte säljas</button>
              </form>
            )}
            {status === "skipped" && (
              <form action={setStatus.bind(null, id, a ? "appraised" : "new")}>
                <button className={btnSecondary}>Sälj ändå</button>
              </form>
            )}
            <form action={removeItem.bind(null, id)}>
              <ConfirmButton className={btnDanger} message="Radera föremålet och dess bilder?">
                Radera föremål
              </ConfirmButton>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">{term}</dt>
      <dd className="text-stone-800">{children}</dd>
    </div>
  );
}
