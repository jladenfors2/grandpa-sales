"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { resizeImage } from "@/components/resize";
import { btnPrimary, btnSecondary, card, input, label } from "@/components/ui";

interface Photo {
  file: File;
  url: string;
}

export function NewItemForm() {
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number[]>([]);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    const resized = await Promise.all(Array.from(list).map((f) => resizeImage(f)));
    setPhotos((prev) => [...prev, ...resized.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    setBusy(false);
  }

  function remove(i: number) {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[i].url);
      return prev.filter((_, j) => j !== i);
    });
  }

  async function submit(another: boolean) {
    if (photos.length === 0) {
      setError("Add at least one photo.");
      return;
    }
    setBusy(true);
    setError(null);
    const fd = new FormData();
    photos.forEach((p) => fd.append("photos", p.file));
    fd.append("notes", notes);
    try {
      const res = await fetch("/api/items", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      if (another) {
        setSaved((s) => [json.id, ...s]);
        photos.forEach((p) => URL.revokeObjectURL(p.url));
        setPhotos([]);
        setNotes("");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        router.push(`/items/${json.id}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {saved.length > 0 && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Saved {saved.length} item{saved.length > 1 ? "s" : ""}, appraising in the background:{" "}
          {saved.map((id, i) => (
            <span key={id}>
              {i > 0 && ", "}
              <Link className="underline" href={`/items/${id}`}>
                #{id}
              </Link>
            </span>
          ))}
          . <Link className="underline" href="/">See all items</Link>
        </div>
      )}

      <div className={card}>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={btnPrimary + " py-6 text-base"} onClick={() => cameraRef.current?.click()}>
            📷 Take photo
          </button>
          <button type="button" className={btnSecondary + " py-6 text-base"} onClick={() => libraryRef.current?.click()}>
            🖼️ Choose photos
          </button>
        </div>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={libraryRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />

        {photos.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p, i) => (
              <div key={p.url} className="relative aspect-square overflow-hidden rounded-lg bg-stone-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => remove(i)}
                  className="absolute right-1 top-1 rounded-full bg-black/60 px-2 text-sm text-white"
                  aria-label="Remove photo"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={card}>
        <label className={label} htmlFor="notes">
          Notes (optional)
        </label>
        <textarea
          id="notes"
          className={input}
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Anything you know: where it was found, measurements, damage, 'stamped Rörstrand underneath'…"
        />
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className={btnPrimary + " flex-1"} disabled={busy} onClick={() => submit(false)}>
          {busy ? "Working…" : "Save & appraise"}
        </button>
        <button type="button" className={btnSecondary + " flex-1"} disabled={busy} onClick={() => submit(true)}>
          Save & add another
        </button>
      </div>
    </div>
  );
}
