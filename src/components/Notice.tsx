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
      className={`flex items-center gap-4 rounded-control border py-2.5 pr-3 pl-4 text-small ${
        kind === "problem" ? "border-current bg-bad-soft text-bad" : "border-edge bg-info"
      }`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-small border border-current px-2.5 py-1"
        >
          {text.close}
        </button>
      )}
    </div>
  );
}
