import { NewItemForm } from "./NewItemForm";

export default function NewItemPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Lägg till föremål</h1>
        <p className="text-sm text-stone-500">
          Ta 1–4 bilder: hela föremålet, och närbilder på stämplar, signaturer, etiketter och skador. AI:n värderar
          det i bakgrunden, så du kan fortsätta lägga till föremål.
        </p>
      </div>
      <NewItemForm />
    </div>
  );
}
