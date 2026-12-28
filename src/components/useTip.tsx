import { type SyntheticEvent, useEffect, useId, useState } from "react";

/**
 * An explanation shown on hover and focus. Spread `trigger` on the control and
 * put `tip` next to it. Without a text there is no explanation.
 */
export function useTip(text: string | null) {
  const id = useId();
  // Fixed to the window, so the scrolling list cannot cut it off.
  const [place, setPlace] = useState<{ top?: number; bottom?: number; right: number } | null>(null);

  const show = (event: SyntheticEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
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
    // Scrolling moves the control away from its explanation.
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [place]);

  if (!text) return { trigger: {}, tip: null, show };
  return {
    show,
    trigger: {
      "aria-describedby": id,
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: show,
      onBlur: hide,
      onKeyDown: (event: { key: string }) => event.key === "Escape" && hide(),
    },
    tip: (
      <span
        id={id}
        role="tooltip"
        hidden={!place}
        style={place ?? undefined}
        className="pointer-events-none fixed z-10 max-w-tip rounded-control bg-tip px-3 py-2 text-small whitespace-normal text-tip-ink"
      >
        {text}
      </span>
    ),
  };
}
