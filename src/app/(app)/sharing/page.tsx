"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Skeleton, Switch } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/client/api";

interface Coach { coachId: string; name: string; canEditGoals: boolean; since: string }

export default function SharingPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sharing"], queryFn: () => api<{ available: boolean; coaches: Coach[] }>("/api/sharing") });
  const [confirm, setConfirm] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["sharing"] });

  async function toggle(c: Coach, v: boolean) {
    try {
      await api("/api/sharing", { method: "PATCH", json: { coachId: c.coachId, canEditGoals: v } });
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  async function remove(c: Coach) {
    try {
      await api(`/api/sharing?coachId=${c.coachId}`, { method: "DELETE" });
      toast.success(`${c.name} can no longer see your logs`);
      setConfirm(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const list = q.data?.coaches ?? [];
  return (
    <div>
      <PageHeader title="Sharing" subtitle="Who can see your logs" back="/profile" />
      <div className="space-y-4 px-5 pb-10">
        {q.data?.available === false && <Alert tone="warn" title="One-time setup needed">Run the coaching SQL in Supabase, then reload.</Alert>}
        {q.isLoading && <Skeleton className="h-24 w-full rounded-[22px]" />}
        {q.data?.available && list.length === 0 && (
          <Card><EmptyState icon={<Users className="h-5 w-5" />} title="Your logs are private" body="Nobody else can see them. If a coach sends you an invite link, open it to share your logs with them." /></Card>
        )}
        {list.map((c) => (
          <Card key={c.coachId} className="space-y-3 p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-lg font-bold">{c.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{c.name}</p>
                <p className="text-xs text-fg-muted">Coach since {new Date(c.since).toLocaleDateString()} · sees all your logs</p>
              </div>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-2xl bg-muted/60 px-3 py-2.5">
              <span className="text-sm">Can change my calorie &amp; macro targets</span>
              <Switch checked={c.canEditGoals} onCheckedChange={(v) => toggle(c, v)} aria-label={`${c.name} can change my targets`} />
            </label>
            {confirm === c.coachId ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
                <Button variant="danger" onClick={() => remove(c)}>Stop sharing</Button>
              </div>
            ) : (
              <Button variant="outline" className="w-full" onClick={() => setConfirm(c.coachId)}><EyeOff className="h-4 w-4" /> Stop sharing with {c.name}</Button>
            )}
          </Card>
        ))}
        <p className="text-[11px] text-fg-subtle">Notes from coaches are in your <Link href="/inbox" className="underline">inbox</Link>. Coaches can&apos;t log food or edit your entries.</p>
      </div>
    </div>
  );
}
