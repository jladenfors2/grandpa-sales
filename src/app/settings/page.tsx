import { connection } from "next/server";
import { Suspense } from "react";
import { traderaDisconnect, traderaLogin } from "@/app/actions";
import { btnPrimary, btnSecondary, card } from "@/components/ui";
import { DATA_DIR } from "@/lib/db";
import { traderaStatus } from "@/lib/tradera";
import { TokenForm } from "./TokenForm";

export default function SettingsPage(props: PageProps<"/settings">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Loading…</p>}>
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
      <h1 className="text-2xl font-semibold">Settings</h1>

      {typeof sp.error === "string" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{sp.error}</p>}
      {sp.connected && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Tradera account connected.</p>}

      <section className={card}>
        <h2 className="font-semibold">AI appraisal</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-stone-500">Status</dt>
          <dd>
            {mock ? (
              <span className="text-amber-700">Mock mode (APPRAISAL_MOCK=true): fake results, no API calls</span>
            ) : hasKey ? (
              <span className="text-emerald-700">ANTHROPIC_API_KEY is set</span>
            ) : (
              <span className="text-red-700">ANTHROPIC_API_KEY is not set</span>
            )}
          </dd>
          <dt className="text-stone-500">Model</dt>
          <dd>{process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5"}</dd>
          <dt className="text-stone-500">Web search</dt>
          <dd>{process.env.APPRAISAL_WEB_SEARCH === "false" ? "off" : "on (looks up comparable sales)"}</dd>
          <dt className="text-stone-500">Data folder</dt>
          <dd className="font-mono text-xs">{DATA_DIR}</dd>
        </dl>
      </section>

      <section className={card}>
        <h2 className="font-semibold">Tradera</h2>
        {t.mode === "demo" && (
          <div className="mt-2 space-y-2 text-sm text-stone-700">
            <p>
              <strong>Demo mode.</strong> Listings are simulated. To publish for real, register an app in the{" "}
              <a className="underline" href="https://api.tradera.com" target="_blank" rel="noreferrer">
                Tradera Developer Program
              </a>{" "}
              and set these environment variables:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-stone-100 p-3 text-xs">
{`TRADERA_APP_ID=12345
TRADERA_APP_KEY=...
TRADERA_PUBLIC_KEY=...      # for the "Connect" login button
TRADERA_SANDBOX=1           # optional: test against Tradera's sandbox`}
            </pre>
            <p>
              Set the app&apos;s return URL in the Tradera portal to <code>https://&lt;your-app&gt;/tradera/callback</code>.
            </p>
          </div>
        )}

        {t.mode === "needs-login" && (
          <div className="mt-2 space-y-3 text-sm">
            <p>App keys are set{t.sandbox ? " (sandbox)" : ""}. Now connect your Tradera account.</p>
            {t.canLogin ? (
              <form action={traderaLogin}>
                <button className={btnPrimary}>Connect Tradera account</button>
              </form>
            ) : (
              <p className="text-stone-500">Set TRADERA_PUBLIC_KEY to enable the login button, or paste a token below.</p>
            )}
            <details>
              <summary className="cursor-pointer text-stone-600">Enter user id / token manually</summary>
              <TokenForm />
            </details>
          </div>
        )}

        {t.mode === "live" && (
          <div className="mt-2 space-y-3 text-sm">
            <p className="text-emerald-700">
              Connected as Tradera user {t.userId}
              {t.sandbox ? " (sandbox)" : ""}.
              {t.tokenExpires && <span className="text-stone-500"> Token expires {t.tokenExpires.slice(0, 10)}.</span>}
            </p>
            <form action={traderaDisconnect}>
              <button className={btnSecondary}>Disconnect</button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
