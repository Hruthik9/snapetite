import Link from "next/link";
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link href="/home" className="rounded-full bg-accent px-6 py-3 font-semibold text-accent-fg">Go home</Link>
    </div>
  );
}
