import Link from "next/link";
import { BadgeCheck, Brain, Camera, ChefHat, Database, ScanLine, Smartphone, WifiOff, Flame } from "lucide-react";
import { CalorieHero, MacroCard } from "@/components/nutrition/visuals";

export const metadata = { title: "Snapetite — scan it once, remember it forever" };

const FEATURES = [
  { icon: ScanLine, title: "Barcode → logged in seconds", body: "Your own library is checked first, then Open Food Facts and USDA FoodData Central." },
  { icon: Brain, title: "Personal food memory", body: "Scan a nutrition label once. Every future scan of that product is instant — just pick the amount." },
  { icon: Camera, title: "Meal photos, itemized", body: "AI separates the plate into components, estimates grams, and matches each to USDA records you can adjust." },
  { icon: Database, title: "Real data, honest estimates", body: "Every number shows its source. Calculations are deterministic; AI never invents nutrition values." },
  { icon: ChefHat, title: "Recipes from anywhere", body: "Photo, screenshot, URL or typed list → totals and per-serving nutrition." },
  { icon: WifiOff, title: "Works offline", body: "Log saved foods without signal. Entries sync automatically, never duplicated." },
];

export default function Landing() {
  return (
    <div className="pt-safe pb-safe min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-fg text-bg"><ScanLine className="h-5 w-5" /></span>
          <span className="text-lg font-bold tracking-tight">Snapetite</span>
        </div>
        <Link href="/login" className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-muted">Sign in</Link>
      </header>
      <main className="mx-auto max-w-5xl px-5">
        <section className="grid items-center gap-10 py-8 lg:grid-cols-2 lg:py-16">
          <div className="text-center lg:text-left">
            <p className="mx-auto mb-4 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold lg:mx-0"><BadgeCheck className="h-3.5 w-3.5" /> AI calorie tracking</p>
            <h1 className="text-[42px] font-bold leading-[1.02] tracking-tight sm:text-6xl">Calorie tracking<br />made easy</h1>
            <p className="mx-auto mt-5 max-w-md text-lg text-fg-muted lg:mx-0">Snap a photo, scan a barcode, or read a label. Snapetite remembers every product you scan, so logging takes seconds.</p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row lg:justify-start">
              <Link href="/signup" className="tap inline-flex h-14 w-full items-center justify-center rounded-full bg-fg px-10 text-base font-semibold text-bg sm:w-auto">Get started</Link>
              <Link href="/install" className="tap inline-flex h-14 items-center gap-2 rounded-full bg-card px-6 font-semibold shadow-card"><Smartphone className="h-5 w-5" /> Install on iPhone</Link>
            </div>
            <p className="mt-4 text-sm text-fg-muted">Already have an account? <Link href="/login" className="font-semibold text-fg underline underline-offset-4">Sign in</Link></p>
          </div>
          <PhoneMockup />
        </section>
        <section className="grid gap-3 pb-16 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-[24px] border border-border/60 bg-card p-6 shadow-card">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-muted"><f.icon className="h-5 w-5" /></span>
              <h2 className="mt-4 font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-fg-muted">{f.body}</p>
            </div>
          ))}
        </section>
        <footer className="flex flex-wrap justify-center gap-4 border-t border-border py-8 text-sm text-fg-muted">
          <Link href="/privacy">Privacy</Link>
          <Link href="/install">Install guide</Link>
          <span>Nutrition data: USDA FoodData Central (CC0) · Open Food Facts (ODbL)</span>
        </footer>
      </main>
    </div>
  );
}

function PhoneMockup() {
  return (
    <div className="mx-auto w-[290px] rotate-[-2deg] rounded-[48px] border-[10px] border-fg bg-bg p-4 shadow-[0_30px_80px_rgba(0,0,0,0.18)]" aria-hidden>
      <div className="mx-auto mb-4 h-5 w-24 rounded-full bg-fg" />
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[15px] font-bold">Snapetite</span>
        <span className="flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-bold shadow-card"><Flame className="h-3 w-3 fill-carbs text-carbs" />12</span>
      </div>
      <div className="mb-3 flex justify-between">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className={i === 3 ? "grid h-7 w-7 place-items-center rounded-full bg-fg text-[10px] font-bold text-bg" : "grid h-7 w-7 place-items-center rounded-full border-2 border-fg text-[10px] font-semibold"}>{d}</span>
        ))}
      </div>
      <div className="origin-top scale-[0.82] space-y-3" style={{ width: "122%", marginLeft: "-11%" }}>
        <CalorieHero consumed={770} target={2200} />
        <div className="grid grid-cols-3 gap-2">
          <MacroCard kind="protein" value={69} target={160} />
          <MacroCard kind="carbs" value={77} target={220} />
          <MacroCard kind="fat" value={19} target={70} />
        </div>
      </div>
    </div>
  );
}
