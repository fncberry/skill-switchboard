import { useId, useState } from "react";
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
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={helpId}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-1.5 rounded-control px-3 py-1 text-left text-note text-soft max-wide:w-auto max-wide:px-2.5 max-wide:py-0.5"
      >
        <Icon name="info" className="size-3.5" />
        {text.realMode}
      </button>
      {/* Over the empty part of this column, where it covers no switch. */}
      <div
        hidden={!open}
        className="absolute bottom-full left-0 z-10 w-full pb-1 max-wide:top-full max-wide:bottom-auto max-wide:w-auto max-wide:pt-1 max-wide:pb-0"
      >
        <p
          id={helpId}
          role="tooltip"
          className="rounded-control border border-edge bg-page p-3 text-note text-ink"
        >
          {text.realHome}
        </p>
      </div>
    </div>
  );
}
