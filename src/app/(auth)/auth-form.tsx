"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { Button, Field, Input, Notice } from "@/components/ui/primitives";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    const supabase = createClient();
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { setError(error.message); setBusy(false); return; }
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { display_name: name }, emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) { setError(error.message); setBusy(false); return; }
      if (data.session) { router.replace("/"); router.refresh(); }
      else { setInfo("Check your email to confirm your account, then sign in."); setBusy(false); }
    }
  }

  return (
    <main className="min-h-full grid place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <div className="mb-8">
          <div className="text-[13px] font-semibold tracking-[0.3em] text-brass-500">VERRANO</div>
          <h1 className="mt-3 text-xl font-semibold">{mode === "login" ? "Sign in to the studio" : "Create your studio"}</h1>
        </div>
        <div className="space-y-3">
          {mode === "signup" && <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} /></Field>}
          <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
          <Field label="Password" hint={mode === "signup" ? "At least 8 characters" : undefined}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required />
          </Field>
          {error && <Notice tone="err">{error}</Notice>}
          {info && <Notice tone="ok">{info}</Notice>}
          <Button type="submit" variant="primary" className="w-full h-9" loading={busy}>{mode === "login" ? "Sign in" : "Create account"}</Button>
        </div>
        <p className="mt-6 text-[13px] text-ink-400">
          {mode === "login" ? <>New here? <Link className="text-brass-400 hover:underline" href="/signup">Create an account</Link></> : <>Already have an account? <Link className="text-brass-400 hover:underline" href="/login">Sign in</Link></>}
        </p>
      </form>
    </main>
  );
}
