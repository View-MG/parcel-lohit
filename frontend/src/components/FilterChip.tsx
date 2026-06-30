import type { ReactNode } from "react";

interface FilterChipProps {
  active: boolean;
  children: ReactNode;
  count?: number;
  onClick: () => void;
}

export const FilterChip = ({ active, children, count, onClick }: FilterChipProps) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`inline-flex h-9 max-w-full items-center gap-2 rounded-full border px-3 text-sm font-semibold transition ${
      active
        ? "border-slate-950 bg-slate-950 text-white"
        : "border-slate-300 bg-white text-slate-700 hover:border-sky-300 hover:text-slate-950"
    }`}
  >
    <span className="truncate">{children}</span>
    {typeof count === "number" ? (
      <span
        className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs ${
          active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600"
        }`}
      >
        {count}
      </span>
    ) : null}
  </button>
);
