import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline" };

export default function Offline() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <WifiOff className="h-10 w-10 text-fg-muted" />
      <h1 className="text-2xl font-bold">You&apos;re offline</h1>
      <p className="max-w-xs text-fg-muted">This page hasn&apos;t been saved for offline use yet. Your diary and saved foods are still available.</p>
      <Link href="/home" className="rounded-full bg-accent px-6 py-3 font-semibold text-accent-fg">Open dashboard</Link>
    </div>
  );
}
