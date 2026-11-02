"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function ResetPassword() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    supabaseBrowser().auth.getSession().then(({ data }: { data: { session: unknown } }) => setHasSession(Boolean(data.session)));
  }, []);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/auth/callback?next=/reset-password` });
    setBusy(false);
    if (error) toast.error(error.message);
    else setSent(true);
  }
  async function update(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return toast.error("Use at least 8 characters");
    setBusy(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Password updated");
    router.replace("/home");
  }

  if (hasSession === null) return <AuthCard title="Reset password"><p className="text-sm text-fg-muted">Loading…</p></AuthCard>;
  if (hasSession) {
    return (
      <AuthCard title="Choose a new password">
        <form onSubmit={update} className="space-y-4">
          <Field label="New password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Update password</Button>
        </form>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset password" subtitle="We'll email you a secure link">
      {sent ? (
        <p className="text-center text-sm text-fg-muted">If an account exists for <b className="text-fg">{email}</b>, a reset link is on its way.</p>
      ) : (
        <form onSubmit={request} className="space-y-4">
          <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}
