"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { supabaseBrowser } from "@/lib/supabase/client";

function Login() {
  const sp = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const next = sp.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      if (/confirm/i.test(error.message)) setUnverified(true);
      toast.error(/invalid/i.test(error.message) ? "Email or password is incorrect" : error.message);
      return;
    }
    router.replace(safeNext);
    router.refresh();
  }
  async function resend() {
    const { error } = await supabaseBrowser().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: `${location.origin}/auth/callback?next=/onboarding` } });
    if (error) toast.error(error.message);
    else toast.success("Verification email sent");
  }

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your food diary" footer={<>New here? <Link href="/signup" className="font-semibold text-accent">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {sp.get("error") && <Alert tone="danger">{sp.get("error")}</Alert>}
        {unverified && <Alert tone="warn">Please verify your email first. <button type="button" onClick={resend} className="font-semibold underline">Resend link</button></Alert>}
        <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Sign in</Button>
        <Link href="/reset-password" className="block text-center text-sm font-semibold text-accent">Forgot password?</Link>
      </form>
    </AuthCard>
  );
}
export default function Page() {
  return <Suspense><Login /></Suspense>;
}
