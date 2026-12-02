"use client";
import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export function Badge({ className, tone = "neutral", ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "accent" | "warn" | "danger" | "info" | "success" }) {
  const tones = {
    success: "bg-success/10 text-success",
    neutral: "bg-muted text-fg-muted",
    accent: "bg-accent-soft text-accent",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger-soft text-danger",
    info: "bg-fat/10 text-fat",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", tones[tone], className)} {...p} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-muted", className)} />;
}

export function Switch({ checked, onCheckedChange, ...p }: { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string; disabled?: boolean; "aria-label"?: string }) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="relative h-7 w-12 shrink-0 rounded-full bg-border transition data-[state=checked]:bg-accent disabled:opacity-50"
      {...p}
    >
      <SwitchPrimitive.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-white shadow transition data-[state=checked]:translate-x-[22px]" />
    </SwitchPrimitive.Root>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string }) {
  return (
    <div className={cn("flex rounded-full bg-muted p-1", className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-full px-3 py-1.5 text-sm font-semibold transition",
            value === o.value ? "bg-fg text-bg shadow-sm" : "text-fg-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="mb-1 rounded-full bg-muted p-3 text-fg-muted">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {body && <p className="max-w-xs text-sm text-fg-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "warn", title, children, className }: { tone?: "warn" | "danger" | "info" | "accent"; title?: string; children?: React.ReactNode; className?: string }) {
  const tones = { warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger", info: "bg-fat/10 text-fat", accent: "bg-accent-soft text-accent" };
  return (
    <div className={cn("rounded-2xl px-4 py-3 text-sm", tones[tone], className)} role="status">
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="text-[13px] leading-relaxed opacity-90">{children}</div>}
    </div>
  );
}
