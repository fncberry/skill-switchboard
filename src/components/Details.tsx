import type { ReactNode } from "react";
import { useMessages } from "../i18n";

interface Props {
  /** Another page starts at its top. */
  page: string | undefined;
  /** Lie over the end of the page. */
  notices: ReactNode;
  /** The lines below the page. */
  below: ReactNode;
  /** For a page with nothing in it that can have the focus. The arrow keys scroll it. */
  canFocus?: boolean;
  children: ReactNode;
}

/**
 * The column on the right. Whatever appears here takes its space from the bottom, so that
 * no switch moves and a second click cannot hit another one.
 */
export function Details({ page, notices, below, canFocus, children }: Props) {
  const text = useMessages();
  return (
    <section aria-label={text.details} className="flex min-h-0 min-w-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          key={page}
          tabIndex={canFocus ? 0 : undefined}
          className="h-full overflow-y-auto -outline-offset-2"
        >
          {/* The space below lets the end scroll out from under a notice. */}
          <div className="px-7.5 pt-6.5 pb-36 max-wide:px-5 max-wide:pt-5 max-wide:pb-56">
            {children}
          </div>
        </div>
        <div className="absolute inset-x-5 bottom-0 flex max-h-full flex-col gap-2 overflow-y-auto pb-3 empty:hidden max-wide:inset-x-3">
          {notices}
        </div>
      </div>
      {below}
    </section>
  );
}
