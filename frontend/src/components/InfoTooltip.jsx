import { Info } from "lucide-react";

export default function InfoTooltip({ text }) {
  if (!text) return null;
  return (
    <span className="group relative inline-flex items-center align-middle">
      <button
        type="button"
        aria-label={text}
        className="ml-1 inline-flex rounded text-muted hover:text-ink focus:outline-none"
      >
        <Info size={13} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 w-56 -translate-x-1/2 rounded-lg border border-line bg-panel px-2.5 py-2 text-[11px] font-normal normal-case leading-snug text-subtle opacity-0 shadow-xl transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
