import { NewItemForm } from "./NewItemForm";

export default function NewItemPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Add an item</h1>
        <p className="text-sm text-stone-500">
          Take 1–4 photos: the whole item, and close-ups of any stamp, signature, label or damage. The AI appraises it
          in the background, so you can keep adding items.
        </p>
      </div>
      <NewItemForm />
    </div>
  );
}
