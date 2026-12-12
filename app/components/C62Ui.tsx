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
  action,
  step,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  description?: string;
  /** Buttons on the right of the title bar */
  action?: ReactNode;
  /** A number before the title, for the steps of a job */
  step?: number;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <UiCard className={cn("gap-0 overflow-hidden rounded-lg border bg-card/60 py-0 text-sm shadow-none ring-0", className)}>
      {title && (
        <CardHeader className="flex flex-row flex-wrap items-center gap-x-4 gap-y-2 border-b bg-muted/30 px-5 py-3">
          <div className="min-w-0 flex-1">
            <CardTitle className="flex items-center gap-2.5 text-sm leading-none font-semibold text-foreground">
              {step !== undefined && (
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-sky-500/15 font-mono text-[11px] text-sky-300">
                  {step}
                </span>
              )}
              {title}
            </CardTitle>
            {description && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
        </CardHeader>
      )}
      <CardContent className={cn("px-5 py-4", bodyClassName)}>{children}</CardContent>
    </UiCard>
  );
}

export const BTN = cn(buttonVariants({ variant: "outline" }), "h-8 cursor-pointer gap-1.5 px-3 text-sm");
/** The classic shadcn sizes, as the console was designed */
export const BTN_MAIN = "h-9 cursor-pointer px-4 text-sm";
/** The one main action of a view: connect, write */
export const BTN_PRIMARY =
  "h-9 cursor-pointer bg-sky-500 px-4 text-sm font-medium text-sky-950 hover:bg-sky-400 disabled:bg-muted disabled:text-muted-foreground";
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
