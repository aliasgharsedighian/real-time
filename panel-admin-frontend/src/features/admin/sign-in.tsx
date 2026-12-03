"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminFetch } from "./admin-api";
import { ErrorMessage, Field, inputStyle, value } from "./admin-ui";

export function SignIn({ destination, expired }: { destination: string; expired: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await adminFetch("sessions", "POST", {
        email: value(data, "email"), password: String(data.get("password") ?? ""),
      });
      window.location.replace(destination);
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  return <main className="admin-login-surface grid min-h-dvh place-items-center px-5 py-10">
    <section className="w-full max-w-[26rem] overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-black/30">
      <div className="border-b border-border bg-background/35 px-6 py-6 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/25">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
          <div>
            <div className="text-sm font-semibold tracking-wide text-admin-mark">Batgram Admin</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Staff sign in</h1>
          </div>
        </div>
      </div>
      <form className="grid gap-4 px-6 py-6 sm:px-8 sm:py-7" onSubmit={submit}>
        <Field label="Staff email"><input name="email" className={inputStyle} type="email" autoComplete="username" required maxLength={254} /></Field>
        <Field label="Password"><input name="password" className={inputStyle} type="password" autoComplete="current-password" required maxLength={128} /></Field>
        {expired && !error && <p role="status" className="text-sm text-muted-foreground">Your session ended. Sign in again.</p>}
        <ErrorMessage error={error} />
        <Button className="mt-1 h-11 justify-between px-4" disabled={busy} type="submit">
          {busy ? "Signing in…" : "Sign in"}<ArrowRight aria-hidden />
        </Button>
      </form>
    </section>
  </main>;
}
