import Link from "next/link";
import { Share, PlusSquare, Smartphone, Camera, CheckCircle2 } from "lucide-react";

export const metadata = { title: "Install on iPhone" };

const STEPS = [
  { icon: Smartphone, title: "Open in Safari", body: "Visit this site in Safari on your iPhone (Add to Home Screen isn't available from in-app browsers)." },
  { icon: Share, title: "Tap Share", body: "Tap the Share button (square with an arrow) in the toolbar. On iPad it's at the top right." },
  { icon: PlusSquare, title: "Add to Home Screen", body: "Scroll down and choose “Add to Home Screen”, then tap Add. Keep “Open as Web App” on if shown." },
  { icon: Camera, title: "Allow the camera", body: "Open Snapetite from your Home Screen and tap Scan. Allow camera access when asked — it's only requested when you scan." },
  { icon: CheckCircle2, title: "You're set", body: "It launches full-screen like a native app, keeps working offline for saved foods, and syncs when you're back online." },
];

export default function Install() {
  return (
    <div className="pt-safe pb-safe mx-auto max-w-xl px-5 py-8">
      <Link href="/" className="text-sm font-semibold text-accent">‹ Home</Link>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">Install on iPhone</h1>
      <p className="mt-1 text-fg-muted">Snapetite is a Progressive Web App — no App Store needed.</p>
      <ol className="mt-6 space-y-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 rounded-[24px] border border-border/60 bg-card p-5 shadow-card">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent"><s.icon className="h-5 w-5" /></div>
            <div><p className="font-semibold">{i + 1}. {s.title}</p><p className="text-sm text-fg-muted">{s.body}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-6 rounded-[24px] bg-muted p-5 text-sm text-fg-muted">
        <p className="font-semibold text-fg">Camera not working?</p>
        <p className="mt-1">Settings → Safari → Camera → Allow, or in Safari tap “aA” → Website Settings → Camera → Allow. HTTPS is required. You can always upload a photo instead.</p>
        <p className="mt-3 font-semibold text-fg">Android / desktop</p>
        <p className="mt-1">Chrome and Edge show an Install icon in the address bar or the ⋮ menu → Install app.</p>
      </div>
    </div>
  );
}
