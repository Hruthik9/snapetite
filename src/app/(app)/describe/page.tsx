"use client";
import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Mic, MicOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/client/api";
import { saveActiveScan } from "@/components/scan/active-scan-banner";
import { useDictation } from "@/lib/client/use-dictation";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "2 scrambled eggs, 2 slices of whole wheat toast with butter, black coffee",
  "Chicken burrito bowl with rice, black beans, salsa and guacamole",
  "Greek yogurt 200g with a banana and a tablespoon of honey",
  "Large latte with oat milk and a blueberry muffin",
];

function Describe() {
  const router = useRouter();
  const sp = useSearchParams();
  const [text, setText] = useState(() => sp.get("text")?.slice(0, 500) ?? "");
  const [busy, setBusy] = useState(false);
  const before = useRef("");
  const dict = useDictation((t) => setText((before.current ? before.current + " " : "") + t));

  function toggleMic() {
    if (!dict.listening) before.current = text.trim();
    dict.toggle();
  }

  async function submit() {
    if (text.trim().length < 2) return toast.error("Describe what you ate");
    dict.stop();
    setBusy(true);
    try {
      const r = await api<{ scanId: string }>("/api/scan/meal-text", { method: "POST", json: { description: text.trim() } });
      saveActiveScan(r.scanId, "meal", text.trim().slice(0, 30));
      const ctx = new URLSearchParams();
      for (const k of ["meal", "date"]) { const v = sp.get(k); if (v) ctx.set(k, v); }
      router.push(`/scan/job/${r.scanId}?${ctx}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="pt-safe mx-auto flex min-h-dvh max-w-xl flex-col px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <Link href="/home" aria-label="Back" className="tap -ml-2 grid h-11 w-11 place-items-center rounded-full"><ChevronLeft className="h-5 w-5" /></Link>
        <h1 className="text-lg font-bold tracking-tight">Describe your meal</h1>
      </div>
      <p className="text-sm text-fg-muted">Type or say what you ate — include amounts if you know them. We&apos;ll split it into foods and calculate nutrition from USDA records.</p>

      <div className="relative mt-5">
        <Textarea
          aria-label="What did you eat?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. a bowl of oatmeal with blueberries and a spoon of peanut butter"
          className="min-h-40 pr-14 text-[17px] leading-relaxed"
          maxLength={1000}
        />
        {dict.supported && (
          <button
            type="button"
            onClick={toggleMic}
            aria-label={dict.listening ? "Stop dictation" : "Dictate"}
            aria-pressed={dict.listening}
            className={cn("tap absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full", dict.listening ? "bg-danger text-white" : "bg-fg text-bg")}
          >
            {dict.listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            {dict.listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
          </button>
        )}
      </div>
      {dict.listening && <p className="mt-2 text-xs font-medium text-danger">Listening… tap the mic to stop</p>}
      {dict.error && <p className="mt-2 text-xs text-danger">{dict.error}</p>}

      <p className="mt-6 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Try</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {EXAMPLES.map((e) => (
          <button key={e} onClick={() => setText(e)} className="tap rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs text-fg-muted">{e}</button>
        ))}
      </div>

      <div className="mt-auto pt-8">
        <Button size="lg" className="w-full" onClick={submit} loading={busy} disabled={text.trim().length < 2}>
          <Sparkles className="h-5 w-5" /> Analyze
        </Button>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense><Describe /></Suspense>;
}
