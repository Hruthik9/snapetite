"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, Eye, MessageSquare, Target, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/client/api";
import { INVITE_STATUS_TEXT, type InviteStatus } from "@/lib/coaching";

export default function InvitePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const q = useQuery({ queryKey: ["invite", code], queryFn: () => api<{ status: InviteStatus; coachName: string | null }>(`/api/invites/${encodeURIComponent(code)}`), retry: false });
  const [busy, setBusy] = useState<"accept" | null>(null);
  const coach = q.data?.coachName ?? "Your coach";

  async function accept() {
    setBusy("accept");
    try {
      await api(`/api/invites/${encodeURIComponent(code)}`, { method: "POST" });
      toast.success(`You're connected with ${coach}`);
      router.replace("/sharing");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader title="Coaching invite" />
      <div className="space-y-4 px-5 pb-10">
        {q.isLoading && <Skeleton className="h-48 w-full rounded-[22px]" />}
        {q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {q.data && q.data.status !== "ok" && (
          <>
            <Alert tone={q.data.status === "linked" ? "info" : "warn"}>{INVITE_STATUS_TEXT[q.data.status]}</Alert>
            <Button variant="outline" className="w-full" onClick={() => router.replace(q.data!.status === "linked" ? "/sharing" : "/home")}>{q.data.status === "linked" ? "See who can view my logs" : "Go home"}</Button>
          </>
        )}
        {q.data?.status === "ok" && (
          <>
            <Card><CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-fg text-xl font-bold text-bg">{coach.slice(0, 1).toUpperCase()}</span>
                <p className="text-lg font-semibold leading-snug"><b>{coach}</b> wants to coach you on Snapetite</p>
              </div>
              <p className="text-sm font-semibold">If you accept, {coach} can:</p>
              <ul className="space-y-2 text-sm">
                <li className="flex gap-2"><Eye className="mt-0.5 h-4 w-4 shrink-0" />See everything you log: meals, photos, totals, water, workouts and weight trend</li>
                <li className="flex gap-2"><Target className="mt-0.5 h-4 w-4 shrink-0" />Set your daily calorie and macro targets (you can turn this off)</li>
                <li className="flex gap-2"><MessageSquare className="mt-0.5 h-4 w-4 shrink-0" />Send you notes and notifications</li>
              </ul>
              <p className="text-xs text-fg-muted">{coach} also sees your name and email. {coach} can&apos;t log food or change anything else. You can remove access anytime in Profile → Sharing.</p>
            </CardContent></Card>
            <Button size="lg" className="w-full" loading={busy === "accept"} onClick={accept}><Check className="h-5 w-5" /> Accept</Button>
            <Button variant="outline" className="w-full" onClick={() => { toast("Invite declined"); router.replace("/home"); }}>Decline</Button>
          </>
        )}
        <p className="text-center text-[11px] text-fg-subtle"><UserCheck className="mr-1 inline h-3 w-3" />Manage who can see your logs in <Link href="/sharing" className="underline">Sharing</Link>.</p>
      </div>
    </div>
  );
}
