"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function DiaryTabs({ date }: { date: string }) {
  const path = usePathname();
  const tabs = [
    { href: `/diary?date=${date}`, label: "Day", on: path === "/diary" },
    { href: `/diary/week?date=${date}`, label: "Week", on: path === "/diary/week" },
    { href: `/diary/month?date=${date}`, label: "Month", on: path === "/diary/month" },
  ];
  return (
    <div className="mx-5 mb-3 flex rounded-full bg-muted p-1">
      {tabs.map((t) => (
        <Link key={t.label} href={t.href} className={cn("flex-1 rounded-full py-1.5 text-center text-sm font-semibold", t.on ? "bg-card shadow-sm" : "text-fg-muted")}>{t.label}</Link>
      ))}
    </div>
  );
}
