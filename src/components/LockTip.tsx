import { useEffect, useId, useRef, useState } from "react";
import { useMessages } from "../i18n";

/** A lock that explains why a skill is read-only, on hover, focus or click. */
export function LockTip({ reason }: { reason: string }) {
  const text = useMessages();
  const tipId = useId();
  const button = useRef<HTMLButtonElement>(null);
  // Fixed to the window, so the scrolling list cannot cut it off.
  const [place, setPlace] = useState<{ top?: number; bottom?: number; right: number } | null>(null);

  const show = () => {
    const box = button.current!.getBoundingClientRect();
    const right = window.innerWidth - box.right;
    const lowOnScreen = box.bottom > window.innerHeight * 0.75;
    setPlace(
      lowOnScreen
        ? { bottom: window.innerHeight - box.top + 6, right }
        : { top: box.bottom + 6, right },
    );
  };
  const hide = () => setPlace(null);

  useEffect(() => {
    if (!place) return;
    // Scrolling moves the lock away from its explanation.
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [place]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={text.readOnly}
        aria-describedby={tipId}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={show}
        onKeyDown={(event) => event.key === "Escape" && hide()}
        className="rounded-control p-1 text-ink-soft hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden="true">
          <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7H4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 6H6V4.5a2 2 0 1 1 4 0Z" />
        </svg>
      </button>
      <span
        id={tipId}
        role="tooltip"
        hidden={!place}
        style={place ?? undefined}
        className="pointer-events-none fixed z-10 max-w-tip rounded-control bg-tip px-3 py-2 text-small text-tip-ink"
      >
        {reason}
      </span>
    </>
  );
}
