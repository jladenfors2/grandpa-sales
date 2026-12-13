import { connection } from "next/server";
import { Suspense } from "react";
import { traderaDisconnect, traderaLogin } from "@/app/actions";
import { btnPrimary, btnSecondary, card } from "@/components/ui";
import { DATA_DIR } from "@/lib/db";
import { traderaStatus } from "@/lib/tradera";
import { TokenForm } from "./TokenForm";

export default function SettingsPage(props: PageProps<"/settings">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Laddar…</p>}>
      <Settings searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: { searchParams: PageProps<"/settings">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const t = traderaStatus();
  const hasKey = !!process.env.ANTHROPIC_API_KEY;
  const mock = process.env.APPRAISAL_MOCK === "true";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">Inställningar</h1>

      {typeof sp.error === "string" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{sp.error}</p>}
      {sp.connected && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Tradera-kontot är kopplat.</p>}

      <section className={card}>
        <h2 className="font-semibold">AI-värdering</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-stone-500">Status</dt>
          <dd>
            {mock ? (
              <span className="text-amber-700">Testläge (APPRAISAL_MOCK=true): påhittade resultat, inga API-anrop</span>
            ) : hasKey ? (
              <span className="text-emerald-700">ANTHROPIC_API_KEY är satt</span>
            ) : (
              <span className="text-red-700">ANTHROPIC_API_KEY saknas</span>
            )}
          </dd>
          <dt className="text-stone-500">Modell</dt>
          <dd>{process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5"}</dd>
          <dt className="text-stone-500">Webbsökning</dt>
          <dd>{process.env.APPRAISAL_WEB_SEARCH === "false" ? "av" : "på (söker efter jämförbara försäljningar)"}</dd>
          <dt className="text-stone-500">Datamapp</dt>
          <dd className="font-mono text-xs">{DATA_DIR}</dd>
        </dl>
      </section>

      <section className={card}>
        <h2 className="font-semibold">Tradera</h2>
        {t.mode === "demo" && (
          <div className="mt-2 space-y-2 text-sm text-stone-700">
            <p>
              <strong>Demoläge.</strong> Annonser simuleras. För att publicera på riktigt, registrera en app i{" "}
              <a className="underline" href="https://api.tradera.com" target="_blank" rel="noreferrer">
                Traderas utvecklarprogram
              </a>{" "}
              och sätt de här miljövariablerna:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-stone-100 p-3 text-xs">
{`TRADERA_APP_ID=12345
TRADERA_APP_KEY=...
TRADERA_PUBLIC_KEY=...      # för inloggningsknappen "Koppla"
TRADERA_SANDBOX=1           # frivilligt: testa mot Traderas sandlåda`}
            </pre>
            <p>
              Ange appens retur-URL i Traderas portal som <code>https://&lt;din-app&gt;/tradera/callback</code>.
            </p>
          </div>
        )}

        {t.mode === "needs-login" && (
          <div className="mt-2 space-y-3 text-sm">
            <p>App-nycklarna är satta{t.sandbox ? " (sandlåda)" : ""}. Koppla nu ditt Tradera-konto.</p>
            {t.canLogin ? (
              <form action={traderaLogin}>
                <button className={btnPrimary}>Koppla Tradera-konto</button>
              </form>
            ) : (
              <p className="text-stone-500">Sätt TRADERA_PUBLIC_KEY för att aktivera inloggningsknappen, eller klistra in en token nedan.</p>
            )}
            <details>
              <summary className="cursor-pointer text-stone-600">Ange användar-id och token manuellt</summary>
              <TokenForm />
            </details>
          </div>
        )}

        {t.mode === "live" && (
          <div className="mt-2 space-y-3 text-sm">
            <p className="text-emerald-700">
              Kopplad som Tradera-användare {t.userId}
              {t.sandbox ? " (sandlåda)" : ""}.
              {t.tokenExpires && <span className="text-stone-500"> Token gäller till {t.tokenExpires.slice(0, 10)}.</span>}
            </p>
            <form action={traderaDisconnect}>
              <button className={btnSecondary}>Koppla från</button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
