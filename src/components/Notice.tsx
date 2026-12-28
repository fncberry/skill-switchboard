import type { ReactNode } from "react";
import { useMessages } from "../i18n";

interface Props {
  /** "problem" is read out at once by a screen reader. */
  kind: "problem" | "info";
  onClose?: () => void;
  children: ReactNode;
}

export function Notice({ kind, onClose, children }: Props) {
  const text = useMessages();
  return (
    <div
      role={kind === "problem" ? "alert" : undefined}
      className={`flex items-start gap-4 rounded-control border border-current px-4 py-3 ${
        kind === "problem" ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent"
      }`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-control border border-current px-3 py-1"
        >
          {text.close}
        </button>
      )}
    </div>
  );
}
