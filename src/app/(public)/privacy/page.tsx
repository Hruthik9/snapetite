import Link from "next/link";

export const metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <div className="pt-safe pb-safe mx-auto max-w-2xl px-5 py-8 text-[15px] leading-relaxed">
      <Link href="/" className="text-sm font-semibold text-accent">‹ Home</Link>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">Privacy policy</h1>
      <p className="mt-1 text-sm text-fg-muted">Plain-language summary of how Snapetite handles your data. Operators deploying this app should review and adapt it for their jurisdiction.</p>
      <div className="mt-6 space-y-5 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-fg-muted">
        <section><h2>What we store</h2><p>Your account email, profile details you enter (name, birth date, sex, height, weight, goals), foods and products you save, diary entries, recipes, water, weight and measurements, and photos you take for scanning.</p></section>
        <section><h2>Photos</h2><p>Food, label and meal photos are stored in a private storage bucket that only your account can access, served through short-lived signed links. They are never public. Location metadata (EXIF/GPS) is stripped on upload.</p></section>
        <section><h2>AI processing</h2><p>When you scan a product, label, meal or recipe, the image (and for labels, OCR text) is sent to the configured AI provider (OpenAI or Google Gemini) and optionally Google Cloud Vision for text recognition, solely to analyze that image. Nutrition values come from USDA FoodData Central, Open Food Facts, or your own confirmed entries — not from AI guesses.</p></section>
        <section><h2>Third-party lookups</h2><p>Barcodes and search terms are sent to Open Food Facts and USDA FoodData Central to find products. No account information is sent with these requests.</p></section>
        <section><h2>Isolation & security</h2><p>Every private record is tied to your account and protected by database row-level security, so other users cannot read or modify your data. API keys and privileged credentials never reach your browser.</p></section>
        <section><h2>On your device</h2><p>To work offline, the app keeps a copy of your saved foods, recent diary days and any not-yet-synced entries in your browser&apos;s storage. Signing out clears the food and diary caches.</p></section>
        <section><h2>Your controls</h2><p>Export everything as JSON or your diary as CSV from Settings. Deleting your account permanently removes your profile, foods, diary, recipes and photos.</p></section>
        <section><h2>Not medical advice</h2><p>Calorie and macro targets are estimates for general wellness tracking and are not a diagnosis or prescription. Consult a qualified professional for medical nutrition needs.</p></section>
      </div>
    </div>
  );
}
