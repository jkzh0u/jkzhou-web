"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge as UiBadge } from "@/app/components/ui/badge";
import { buttonVariants } from "@/app/components/ui/button";
import { Card as UiCard, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Switch } from "@/app/components/ui/switch";

// The Super62 console's small pieces, on shadcn at its classic sizes: the
// listening console, its settings and the flasher share them.

export type Tone = "neutral" | "red" | "amber" | "green" | "blue" | "violet" | "live";
export const TONES: Record<Tone, string> = {
  neutral: "border-transparent bg-muted text-foreground",
  live: "border-transparent bg-emerald-500 font-semibold text-emerald-950",
  red: "border-red-500/40 bg-red-500/15 text-red-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  green: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  blue: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  violet: "border-violet-500/40 bg-violet-500/10 text-violet-300",
};

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <UiBadge variant="secondary" className={cn("h-auto rounded-md border px-2 py-0.5 font-sans text-xs font-medium", TONES[tone])}>
      {children}
    </UiBadge>
  );
}

export function Card({
  title,
  description,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <UiCard className={cn("gap-0 rounded-xl border py-0 text-sm shadow-sm ring-0", className)}>
      {title && (
        <CardHeader className="gap-1.5 px-5 pt-5 pb-3">
          <CardTitle className="text-sm leading-none font-semibold text-foreground">{title}</CardTitle>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </CardHeader>
      )}
      <CardContent className={cn("px-5 pb-5", !title && "pt-5")}>{children}</CardContent>
    </UiCard>
  );
}

export const BTN = cn(buttonVariants({ variant: "outline" }), "h-8 cursor-pointer gap-1.5 px-3 text-sm");
/** The classic shadcn sizes, as the console was designed */
export const BTN_MAIN = "h-9 cursor-pointer px-4 text-sm";
export const TH = "h-10 px-3 text-left align-middle text-sm font-medium text-muted-foreground";
export const TD = "px-3 py-2.5 align-middle";
/** shadcn's Input look, for native selects and inputs alike */
export const INPUT =
  "h-9 rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

/** A row of choices, one pressed: the console's mode switch */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
  label,
}: {
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-muted p-1" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          disabled={disabled}
          aria-pressed={v === value}
          onClick={() => v !== value && onChange(v)}
          className={cn(
            "cursor-pointer rounded-md px-3 py-1 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            v === value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A switch with its label, for a yes or no */
export function Toggle({
  checked,
  onChange,
  disabled = false,
  children,
  className = "",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 text-sm", disabled && "cursor-not-allowed opacity-50", className)}>
      <Switch size="sm" checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5 cursor-pointer" />
      <span>{children}</span>
    </label>
  );
}
