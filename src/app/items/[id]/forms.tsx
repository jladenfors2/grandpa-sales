"use client";

import { useRouter } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";
import {
  checkTraderaRequest,
  createTraderaListing,
  linkTraderaManually,
  markSold,
  removeImage,
  saveDetails,
  saveListingText,
  setBackground,
  type ActionState,
} from "@/app/actions";
import { resizeImage } from "@/components/resize";
import { btnPrimary, btnSecondary, input, label } from "@/components/ui";
import type { Category, TraderaMode } from "@/lib/tradera";

function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <p className="text-sm text-red-700">{state.error}</p>;
  if (state.message) return <p className="text-sm text-emerald-700">{state.message}</p>;
  return null;
}

export function ConfirmButton({
  children,
  message,
  className,
}: {
  children: React.ReactNode;
  message: string;
  className?: string;
}) {
  return (
    <button
      className={className}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

// ---------- Photos ----------

export function Gallery({
  images,
  background,
}: {
  images: { id: number; src: string; filename: string }[];
  background: string | null;
}) {
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const current = images[Math.min(active, images.length - 1)];
  if (!current) {
    return <div className="flex aspect-square items-center justify-center rounded-xl bg-stone-100 text-stone-400">Inga bilder</div>;
  }
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl bg-stone-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current.src} alt="" className="max-h-[70vh] w-full object-contain" />
        <button
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setBackground(background === current.filename ? null : current.filename);
            })
          }
          className="absolute left-2 top-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white"
        >
          {background === current.filename ? "★ Bakgrund (ångra)" : "Använd som bakgrund"}
        </button>
        {images.length > 1 && (
          <button
            disabled={pending}
            onClick={() => {
              if (!confirm("Ta bort bilden?")) return;
              start(async () => {
                await removeImage(current.id);
                setActive(0);
              });
            }}
            className="absolute right-2 top-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white"
          >
            Ta bort bild
          </button>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {images.map((img, i) => (
            <button
              key={img.id}
              onClick={() => setActive(i)}
              className={`h-16 w-16 flex-none overflow-hidden rounded-lg border-2 ${
                img.id === current.id ? "border-stone-900" : "border-transparent"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AddPhotos({ itemId }: { itemId: number }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    for (const f of Array.from(list)) fd.append("photos", await resizeImage(f));
    const res = await fetch(`/api/items/${itemId}/images`, { method: "POST", body: fd });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Uppladdningen misslyckades");
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <button type="button" className={`${btnSecondary} w-full`} disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? "Laddar upp…" : "+ Lägg till fler bilder"}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          upload(e.target.files);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}

// ---------- Details ----------

interface Details {
  name: string;
  title: string;
  description: string;
  category: string;
  price_low: number | null;
  price_high: number | null;
  start_price: number | null;
  buy_now_price: number | null;
  notes: string;
}

export function DetailsForm({ itemId, item }: { itemId: number; item: Details }) {
  const [state, action, pending] = useActionState(saveDetails.bind(null, itemId), null);
  return (
    <form action={action} className="mt-3 space-y-3">
      <Field label="Namn">
        <input name="name" className={input} defaultValue={item.name} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lägsta pris (kr)">
          <input name="price_low" inputMode="numeric" className={input} defaultValue={item.price_low ?? ""} />
        </Field>
        <Field label="Högsta pris (kr)">
          <input name="price_high" inputMode="numeric" className={input} defaultValue={item.price_high ?? ""} />
        </Field>
        <Field label="Utropspris (kr)">
          <input name="start_price" inputMode="numeric" className={input} defaultValue={item.start_price ?? ""} />
        </Field>
        <Field label="Köp nu (kr)">
          <input name="buy_now_price" inputMode="numeric" className={input} defaultValue={item.buy_now_price ?? ""} />
        </Field>
      </div>
      <Field label="Annonsrubrik (max 80 tecken)">
        <input name="title" maxLength={80} className={input} defaultValue={item.title} />
      </Field>
      <Field label="Annonstext">
        <textarea name="description" rows={6} className={input} defaultValue={item.description} />
      </Field>
      <Field label="Kategori">
        <input name="category" className={input} defaultValue={item.category} />
      </Field>
      <Field label="Dina anteckningar">
        <textarea name="notes" rows={2} className={input} defaultValue={item.notes} />
      </Field>
      <div className="flex items-center gap-3">
        <button className={btnPrimary} disabled={pending}>
          {pending ? "Sparar…" : "Spara"}
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

function Field({ label: text, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={label}>{text}</span>
      {children}
    </label>
  );
}

// ---------- Tradera ----------

export function ListingForm({
  itemId,
  mode,
  categories,
  suggestedCategory,
  defaults,
  pickupDefault = false,
}: {
  itemId: number;
  pickupDefault?: boolean;
  mode: TraderaMode;
  categories: Category[];
  suggestedCategory: string;
  defaults: { title: string; description: string; startPrice: number | null; buyNowPrice: number | null };
}) {
  const [state, action, pending] = useActionState(createTraderaListing.bind(null, itemId), null);
  const [saveState, saveAction, saving] = useActionState(saveListingText.bind(null, itemId), null);
  const [description, setDescription] = useState(defaults.description);
  const [type, setType] = useState<"auction" | "buy_now">("auction");
  const [pickupOnly, setPickupOnly] = useState(pickupDefault);
  const [title, setTitle] = useState(defaults.title);
  const [categoryText, setCategoryText] = useState("");
  const categoryId = categoryText.match(/\((\d+)\)\s*$/)?.[1] ?? (/^\d+$/.test(categoryText.trim()) ? categoryText.trim() : "");

  return (
    <form action={action} className="mt-3 space-y-3">
      <Field label={`Rubrik (${title.length}/80)`}>
        <input name="title" maxLength={80} className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Beskrivning">
        <textarea
          name="description"
          rows={7}
          className={input}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <button formAction={saveAction} className={btnSecondary} disabled={saving}>
          {saving ? "Sparar…" : "Spara annonstext"}
        </button>
        <Feedback state={saveState} />
      </div>
      <CopyListing title={title} description={description} category={suggestedCategory} />

      <Field label="Kategori">
        {mode === "demo" ? (
          <input className={input} defaultValue={suggestedCategory} name="category_text" />
        ) : (
          <>
            <input
              list={`cats-${itemId}`}
              className={input}
              value={categoryText}
              onChange={(e) => setCategoryText(e.target.value)}
              placeholder={categories.length ? "Börja skriva för att söka bland Traderas kategorier" : "Traderas kategori-id"}
            />
            <datalist id={`cats-${itemId}`}>
              {categories.map((c) => (
                <option key={c.id} value={`${c.path} (${c.id})`} />
              ))}
            </datalist>
            <input type="hidden" name="category_id" value={categoryId} />
            <p className="mt-1 text-xs text-stone-500">AI:ns förslag: {suggestedCategory || "–"}</p>
          </>
        )}
      </Field>

      <div className="flex gap-2">
        {(["auction", "buy_now"] as const).map((t) => (
          <label
            key={t}
            className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm ${
              type === t ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white"
            }`}
          >
            <input type="radio" name="item_type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
            {t === "auction" ? "Auktion" : "Endast fast pris"}
          </label>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {type === "auction" && (
          <Field label="Utropspris (kr)">
            <input name="start_price" inputMode="numeric" className={input} defaultValue={defaults.startPrice ?? ""} />
          </Field>
        )}
        <Field label={type === "auction" ? "Köp nu (kr, frivilligt)" : "Pris (kr)"}>
          <input name="buy_now_price" inputMode="numeric" className={input} defaultValue={defaults.buyNowPrice ?? ""} />
        </Field>
        {type === "auction" && (
          <Field label="Reservationspris (kr, frivilligt)">
            <input name="reserve_price" inputMode="numeric" className={input} />
          </Field>
        )}
        <Field label="Längd">
          <select name="duration" className={input} defaultValue="7">
            {[3, 5, 7, 10, 14].map((d) => (
              <option key={d} value={d}>
                {d} dagar
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="space-y-2 rounded-lg bg-stone-50 p-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="pickup_only" checked={pickupOnly} onChange={(e) => setPickupOnly(e.target.checked)} />
          Endast avhämtning (ingen frakt)
        </label>
        {!pickupOnly && (
          <Field label="Fraktkostnad (kr)">
            <input name="shipping_cost" inputMode="numeric" className={input} placeholder="t.ex. 89" />
          </Field>
        )}
        <Field label="Villkor för frakt och avhämtning">
          <input name="shipping_condition" className={input} placeholder="t.ex. Kan hämtas i Uppsala" />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          className={btnPrimary}
          disabled={pending || mode === "needs-login" || (mode === "live" && !categoryId)}
        >
          {pending ? "Skapar annons…" : mode === "demo" ? "Skapa annons (demo)" : "Publicera på Tradera"}
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function CopyListing({ title, description, category }: { title: string; description: string; category: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(what: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  }
  return (
    <div className="rounded-lg border border-stone-100 p-3">
      <p className="mb-2 text-sm text-stone-600">
        Lägger du upp annonsen själv på{" "}
        <a className="underline" href="https://www.tradera.com/selling/new" target="_blank" rel="noreferrer">
          tradera.com
        </a>
        ? Kopiera texten:
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} onClick={() => copy("title", title)}>
          {copied === "title" ? "Kopierat ✓" : "Kopiera rubrik"}
        </button>
        <button type="button" className={btnSecondary} onClick={() => copy("desc", description)}>
          {copied === "desc" ? "Kopierat ✓" : "Kopiera beskrivning"}
        </button>
        {category && <span className="self-center text-xs text-stone-500">Kategori: {category}</span>}
      </div>
    </div>
  );
}

export function LinkForm({ itemId }: { itemId: number }) {
  const [state, action, pending] = useActionState(linkTraderaManually.bind(null, itemId), null);
  return (
    <form action={action} className="space-y-2">
      <span className={label}>Redan upplagd? Klistra in länken från Tradera</span>
      <div className="flex gap-2">
        <input name="url" className={input} placeholder="https://www.tradera.com/item/…" />
        <button className={btnSecondary} disabled={pending}>
          Koppla
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function SoldForm({ itemId, defaultPrice }: { itemId: number; defaultPrice: number | null }) {
  const [state, action, pending] = useActionState(markSold.bind(null, itemId), null);
  return (
    <form action={action} className="mt-3 flex items-end gap-2">
      <label className="flex-1">
        <span className={label}>Såld för (kr)</span>
        <input name="sold_price" inputMode="numeric" className={input} defaultValue={defaultPrice ?? ""} />
      </label>
      <button className={btnPrimary} disabled={pending}>
        Markera som såld
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function CheckRequestButton({ itemId }: { itemId: number }) {
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-2 flex items-center gap-3">
      <button
        type="button"
        className="text-sm underline"
        disabled={pending}
        onClick={() => start(async () => setState(await checkTraderaRequest(itemId)))}
      >
        {pending ? "Kontrollerar…" : "Kontrollera annonsens status hos Tradera"}
      </button>
      <Feedback state={state} />
    </div>
  );
}
