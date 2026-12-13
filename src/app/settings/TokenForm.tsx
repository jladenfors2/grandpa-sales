"use client";

import { useActionState } from "react";
import { traderaSaveToken } from "@/app/actions";
import { btnSecondary, input, label } from "@/components/ui";

export function TokenForm() {
  const [state, action, pending] = useActionState(traderaSaveToken, null);
  return (
    <form action={action} className="mt-2 space-y-2">
      <label className="block">
        <span className={label}>Tradera användar-id</span>
        <input name="user_id" inputMode="numeric" className={input} />
      </label>
      <label className="block">
        <span className={label}>Token (lämna tomt för att hämta den efter inloggningen)</span>
        <input name="token" className={input} />
      </label>
      <button className={btnSecondary} disabled={pending}>
        Spara
      </button>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.message && <p className="text-sm text-emerald-700">{state.message}</p>}
    </form>
  );
}
