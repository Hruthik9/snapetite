"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Inbox, MessageSquare, Target } from "lucide-react";
import { PageHeader } from "@/components/app/shell";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState, Skeleton } from "@/components/ui/misc";
import { api } from "@/lib/client/api";
import { useInbox, type InboxData } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

export default function InboxPage() {
  const qc = useQueryClient();
  const q = useInbox();
  const unread = q.data?.unread ?? 0;
  useEffect(() => {
    if (!unread) return;
    // mark read once they've been shown; keep the bold styling for this visit
    api("/api/inbox", { method: "POST" })
      .then(() => qc.setQueryData<InboxData>(["inbox"], (d) => (d ? { ...d, unread: 0 } : d)))
      .catch(() => {});
  }, [unread, qc]);

  const list = q.data?.messages ?? [];
  return (
    <div>
      <PageHeader title="Inbox" subtitle="Notes from your coach" back="/home" />
      <div className="space-y-3 px-5 pb-10">
        {q.data?.available === false && <Alert tone="warn" title="One-time setup needed">Run the coaching SQL in Supabase, then reload.</Alert>}
        {q.isLoading && <Skeleton className="h-24 w-full rounded-[22px]" />}
        {q.data?.available && list.length === 0 && (
          <Card><EmptyState icon={<Inbox className="h-5 w-5" />} title="No messages" body="When a coach sends you a note or updates your targets, it shows up here." /></Card>
        )}
        {list.map((m) => (
          <Card key={m.id} className={cn("flex gap-3 p-4", !m.read && "border-fg/40")}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted">{m.kind === "goals" ? <Target className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}</span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-fg-muted"><b className="text-fg">{m.coachName}</b> · {format(new Date(m.createdAt), "MMM d, h:mm a")}</p>
              <p className={cn("mt-1 whitespace-pre-wrap text-[15px]", !m.read && "font-semibold")}>{m.body}</p>
              {m.kind === "goals" && <Link href="/goals" className="mt-1 inline-block text-xs underline">See your plan</Link>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
