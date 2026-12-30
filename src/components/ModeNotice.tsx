import { useEffect, useId, useState } from "react";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";

/** Always says whether switching changes a made-up home or the real settings. */
export function ModeNotice({ testHome }: { testHome: string | null }) {
  const text = useMessages();
  if (testHome === null) return <RealMode />;
  return (
    <div className="rounded-control border border-line bg-page p-3 text-note text-soft max-wide:px-2.5 max-wide:py-1.5">
      <strong className="mb-0.5 block text-body font-semibold text-on max-wide:mr-2 max-wide:mb-0 max-wide:inline max-wide:text-small">
        {text.testMode}
      </strong>
      {text.testModeHelp} <span className="block select-text max-wide:inline">{testHome}</span>
    </div>
  );
}

/** The usual case, so it is only a line. The rest is there for the mouse and the keyboard. */
function RealMode() {
  const text = useMessages();
  const helpId = useId();
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const open = pointed || focused;

  useEffect(() => {
    if (!open) return;
    // Wherever the focus is, because the mouse opens it as well.
    const close = ({ key }: KeyboardEvent) => {
      if (key !== "Escape") return;
      setPointed(false);
      setFocused(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  // The explanation stays while the mouse is on it.
  const pointing = {
    onMouseEnter: () => setPointed(true),
    onMouseLeave: () => setPointed(false),
  };
  return (
    <div className="relative max-wide:flex max-wide:items-center">
      <button
        type="button"
        aria-describedby={helpId}
        {...pointing}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={({ currentTarget }) => {
          // On a Mac a click alone does not move the focus, and nothing would close it again.
          currentTarget.focus();
          setFocused(true);
        }}
        className="flex w-full items-center gap-1.5 rounded-control px-3 py-1 text-left text-note text-soft max-wide:w-auto max-wide:shrink-0 max-wide:px-2.5 max-wide:py-0.5"
      >
        <Icon name="info" className="size-3.5" />
        {text.realMode}
      </button>
      {/* Above the line, or next to it if the tabs lie side by side: where nothing else is.
          In a low window it can cover a tab, so it waits a moment for a mouse that only passes. */}
      <div className="max-wide:relative max-wide:flex-1 max-wide:self-stretch">
        <div
          hidden={!open}
          {...pointing}
          className="absolute bottom-full left-0 z-10 w-full animate-late pb-1 max-wide:top-1/2 max-wide:bottom-auto max-wide:w-fit max-wide:-translate-y-1/2 max-wide:pb-0 max-wide:pl-1"
        >
          <p
            id={helpId}
            role="tooltip"
            className="rounded-control border border-edge bg-page p-3 text-note text-ink max-wide:px-2.5 max-wide:py-0.5"
          >
            {text.realHome}
          </p>
        </div>
      </div>
    </div>
  );
}
