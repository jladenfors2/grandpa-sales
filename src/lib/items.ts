import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, getSetting, UPLOAD_DIR } from "./db";
import type { Appraisal } from "./appraisal-schema";

export type ItemStatus =
  | "new" // saved, not yet appraised
  | "appraising" // AI is working on it
  | "appraised" // AI done, waiting for you
  | "error" // AI failed
  | "listed" // live on Tradera
  | "sold"
  | "skipped"; // not worth selling / keeping / donating

export const STATUS_LABEL: Record<ItemStatus, string> = {
  new: "New",
  appraising: "Appraising…",
  appraised: "Appraised",
  error: "Error",
  listed: "On Tradera",
  sold: "Sold",
  skipped: "Skipped",
};

export interface ItemRow {
  id: number;
  created_at: string;
  updated_at: string;
  status: ItemStatus;
  notes: string;
  name: string | null;
  title: string | null;
  description: string | null;
  category: string | null;
  price_low: number | null;
  price_high: number | null;
  start_price: number | null;
  buy_now_price: number | null;
  confidence: string | null;
  appraisal_json: string | null;
  error: string | null;
  tradera_item_id: number | null;
  tradera_url: string | null;
  tradera_request_id: number | null;
  tradera_demo: number;
  listed_at: string | null;
  sold_price: number | null;
}

export interface ImageRow {
  id: number;
  item_id: number;
  filename: string;
  mime: string;
  position: number;
}

export type ItemWithCover = ItemRow & { cover: string | null; image_count: number };

export function listItems(status?: string): ItemWithCover[] {
  const where = status ? "WHERE i.status = ?" : "";
  const sql = `
    SELECT i.*,
      (SELECT filename FROM images WHERE item_id = i.id ORDER BY position, id LIMIT 1) AS cover,
      (SELECT COUNT(*) FROM images WHERE item_id = i.id) AS image_count
    FROM items i ${where}
    ORDER BY i.created_at DESC, i.id DESC`;
  const stmt = db().prepare(sql);
  return (status ? stmt.all(status) : stmt.all()) as ItemWithCover[];
}

export function getItem(id: number): ItemRow | undefined {
  return db().prepare("SELECT * FROM items WHERE id = ?").get(id) as ItemRow | undefined;
}

export function getImages(itemId: number): ImageRow[] {
  return db()
    .prepare("SELECT * FROM images WHERE item_id = ? ORDER BY position, id")
    .all(itemId) as ImageRow[];
}

export function parseAppraisal(item: ItemRow): Appraisal | null {
  if (!item.appraisal_json) return null;
  try {
    return JSON.parse(item.appraisal_json) as Appraisal;
  } catch {
    return null;
  }
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function isSupportedImage(mime: string) {
  return mime in EXT;
}

export function createItem(notes: string, files: { data: Buffer; mime: string }[]): number {
  const conn = db();
  const insertItem = conn.prepare("INSERT INTO items (notes, status) VALUES (?, 'new')");
  const insertImage = conn.prepare(
    "INSERT INTO images (item_id, filename, mime, position) VALUES (?, ?, ?, ?)",
  );
  const written: string[] = [];
  try {
    return conn.transaction(() => {
      const id = Number(insertItem.run(notes).lastInsertRowid);
      files.forEach((f, i) => {
        const filename = `${id}-${crypto.randomUUID()}.${EXT[f.mime]}`;
        fs.writeFileSync(path.join(UPLOAD_DIR, filename), f.data);
        written.push(filename);
        insertImage.run(id, filename, f.mime, i);
      });
      return id;
    })();
  } catch (e) {
    for (const f of written) fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
    throw e;
  }
}

export function addImages(itemId: number, files: { data: Buffer; mime: string }[]) {
  const conn = db();
  const max = conn
    .prepare("SELECT COALESCE(MAX(position), -1) AS m FROM images WHERE item_id = ?")
    .get(itemId) as { m: number };
  const insert = conn.prepare(
    "INSERT INTO images (item_id, filename, mime, position) VALUES (?, ?, ?, ?)",
  );
  files.forEach((f, i) => {
    const filename = `${itemId}-${crypto.randomUUID()}.${EXT[f.mime]}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), f.data);
    insert.run(itemId, filename, f.mime, max.m + 1 + i);
  });
  touch(itemId);
}

export function deleteImage(imageId: number) {
  const row = db().prepare("SELECT * FROM images WHERE id = ?").get(imageId) as
    | ImageRow
    | undefined;
  if (!row) return;
  db().prepare("DELETE FROM images WHERE id = ?").run(imageId);
  fs.rmSync(path.join(UPLOAD_DIR, row.filename), { force: true });
}

export function deleteItem(id: number) {
  const images = getImages(id);
  db().prepare("DELETE FROM items WHERE id = ?").run(id);
  for (const img of images) fs.rmSync(path.join(UPLOAD_DIR, img.filename), { force: true });
}

function touch(id: number) {
  db().prepare("UPDATE items SET updated_at = datetime('now') WHERE id = ?").run(id);
}

/** Update a whitelisted set of columns. */
const UPDATABLE = [
  "status",
  "notes",
  "name",
  "title",
  "description",
  "category",
  "price_low",
  "price_high",
  "start_price",
  "buy_now_price",
  "confidence",
  "appraisal_json",
  "error",
  "tradera_item_id",
  "tradera_url",
  "tradera_request_id",
  "tradera_demo",
  "listed_at",
  "sold_price",
] as const;
type Updatable = (typeof UPDATABLE)[number];

export function updateItem(id: number, fields: Partial<Pick<ItemRow, Updatable>>) {
  const keys = Object.keys(fields).filter((k): k is Updatable =>
    (UPDATABLE as readonly string[]).includes(k),
  );
  if (keys.length === 0) return;
  const set = keys.map((k) => `${k} = @${k}`).join(", ");
  db()
    .prepare(`UPDATE items SET ${set}, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...fields, id });
}

export function readImage(filename: string): Buffer {
  return fs.readFileSync(path.join(UPLOAD_DIR, path.basename(filename)));
}

export function summary() {
  return db()
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'listed' THEN 1 ELSE 0 END) AS listed,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold,
        SUM(CASE WHEN status IN ('new','appraising','appraised','error') THEN 1 ELSE 0 END) AS todo,
        COALESCE(SUM(CASE WHEN status NOT IN ('skipped','sold') THEN price_low END), 0) AS est_low,
        COALESCE(SUM(CASE WHEN status NOT IN ('skipped','sold') THEN price_high END), 0) AS est_high,
        COALESCE(SUM(sold_price), 0) AS sold_total
      FROM items`,
    )
    .get() as {
    total: number;
    listed: number;
    sold: number;
    todo: number;
    est_low: number;
    est_high: number;
    sold_total: number;
  };
}

export function secondsSinceUpdate(id: number): number {
  const row = db()
    .prepare("SELECT (julianday('now') - julianday(updated_at)) * 86400 AS s FROM items WHERE id = ?")
    .get(id) as { s: number } | undefined;
  return row?.s ?? 0;
}

/** Photos for the overview header: the one you picked, or a mosaic of recent item photos. */
export function heroImages(): { chosen: string | null; recent: string[] } {
  const chosen = getSetting("background_image");
  const exists = chosen
    ? !!db().prepare("SELECT 1 FROM images WHERE filename = ?").get(chosen)
    : false;
  const recent = (
    db()
      .prepare(
        `SELECT (SELECT filename FROM images WHERE item_id = i.id ORDER BY position, id LIMIT 1) AS f
         FROM items i WHERE i.status != 'skipped' ORDER BY i.created_at DESC, i.id DESC LIMIT 8`,
      )
      .all() as { f: string | null }[]
  )
    .map((r) => r.f)
    .filter((f): f is string => !!f);
  return { chosen: exists ? chosen : null, recent };
}
