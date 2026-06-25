import type { ComponentProps, ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Card({ className, ...p }: ComponentProps<"section">) {
  return (
    <section
      className={cx(
        "rounded-2xl border border-line/70 bg-surface/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-sm",
        className,
      )}
      {...p}
    />
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return (
    <input
      className={cx(
        "w-full rounded-lg border border-line bg-surface-2/80 px-3 py-2 text-sm text-ink",
        "placeholder:text-muted/60 outline-none transition",
        "focus:border-brand focus:ring-2 focus:ring-brand/30",
        className,
      )}
      {...p}
    />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
      {children}
    </label>
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "ghost" | "danger";
  size?: "md" | "sm";
};

const VARIANTS: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: "bg-brand text-white hover:bg-brand/90 focus:ring-brand/40",
  ghost: "border border-line bg-transparent text-muted hover:border-brand/60 hover:text-ink focus:ring-line",
  danger: "border border-red-500/40 bg-transparent text-red-300 hover:bg-red-500/10 focus:ring-red-500/30",
};

export function Button({ className, variant = "primary", size = "md", ...p }: ButtonProps) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold outline-none transition",
        "focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        VARIANTS[variant],
        className,
      )}
      {...p}
    />
  );
}

export function Select({ className, ...p }: ComponentProps<"select">) {
  return (
    <select
      className={cx(
        "rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink outline-none",
        "transition focus:border-brand focus:ring-2 focus:ring-brand/30",
        className,
      )}
      {...p}
    />
  );
}

export function Badge({ tone = "muted", children }: { tone?: "brand" | "muted" | "ok"; children: ReactNode }) {
  const tones = {
    brand: "border-brand/40 bg-brand/15 text-indigo-200",
    muted: "border-line bg-surface-2 text-muted",
    ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7rem] font-medium",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
