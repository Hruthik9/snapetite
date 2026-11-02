import Link from "next/link";
import { ScanLine } from "lucide-react";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <Link href="/" className="mb-8 flex items-center gap-2">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-fg text-bg"><ScanLine className="h-5 w-5" /></span>
        <span className="text-xl font-bold tracking-tight">Snapetite</span>
      </Link>
      <div className="w-full max-w-sm">
        <h1 className="text-center text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-center text-sm text-fg-muted">{subtitle}</p>}
        <div className="mt-6 rounded-[28px] border border-border/60 bg-card p-6 shadow-card">{children}</div>
        {footer && <div className="mt-5 text-center text-sm text-fg-muted">{footer}</div>}
      </div>
    </div>
  );
}
