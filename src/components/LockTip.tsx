import { useMessages } from "../i18n";
import { useTip } from "./useTip";

/** A lock that explains why a skill is read-only, on hover, focus or click. */
export function LockTip({ reason }: { reason: string }) {
  const text = useMessages();
  const { trigger, tip, show } = useTip(reason);

  return (
    <>
      <button
        type="button"
        aria-label={text.readOnly}
        {...trigger}
        onClick={show}
        className="rounded-control p-1 text-ink-soft hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden="true">
          <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7H4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 6H6V4.5a2 2 0 1 1 4 0Z" />
        </svg>
      </button>
      {tip}
    </>
  );
}
