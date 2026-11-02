"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Signup() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.password.length < 8) return toast.error("Password must be at least 8 characters");
    setBusy(true);
    const { data, error } = await supabaseBrowser().auth.signUp({
      email: f.email.trim(),
      password: f.password,
      options: { data: { display_name: f.name.trim() }, emailRedirectTo: `${location.origin}/auth/callback?next=/onboarding` },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    if (data.session) router.replace("/onboarding"); // email confirmation disabled in this project
    else setSent(true);
  }
  if (sent) {
    return (
      <AuthCard title="Check your email" footer={<Link href="/login" className="font-semibold text-accent">Back to sign in</Link>}>
        <div className="flex flex-col items-center gap-3 text-center">
          <MailCheck className="h-10 w-10 text-accent" />
          <p className="text-sm text-fg-muted">We sent a verification link to <b className="text-fg">{f.email}</b>. Open it on this device to finish creating your account.</p>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Create your account" subtitle="Your private food memory starts here" footer={<>Already have an account? <Link href="/login" className="font-semibold text-accent">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name"><Input autoComplete="given-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Create account</Button>
        <p className="text-center text-xs text-fg-subtle">By continuing you agree to our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
      </form>
    </AuthCard>
  );
}
