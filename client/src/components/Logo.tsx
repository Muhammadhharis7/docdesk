import { cn } from "./ui";

export function Logo({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)} data-testid="brand-logo">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="7" fill={inverse ? "#f8fafc" : "#0f172a"} />
        <path d="M10 9h7a7 7 0 0 1 0 14h-7z" fill="none" stroke={inverse ? "#0284c7" : "#38bdf8"} strokeWidth="3" />
      </svg>
      <span className={cn("font-heading text-lg font-bold tracking-tight", inverse ? "text-white" : "text-slate-900")}>
        DocDesk
      </span>
    </span>
  );
}
