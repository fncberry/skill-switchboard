import type { KeyboardEvent, ReactNode, Ref } from "react";

interface RowsProps {
  ref?: Ref<HTMLDivElement>;
  className: string;
  children: ReactNode;
}

/**
 * The scrolling part of the middle column. The arrow keys, Home and End move
 * through everything marked with `data-step`, and select the lines they reach.
 */
export function Rows({ ref, className, children }: RowsProps) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = event.target as HTMLElement;
    if (!from.matches("[data-step]")) return;
    const steps = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-step]")];
    const current = steps.indexOf(from);
    const to = {
      ArrowDown: Math.min(current + 1, steps.length - 1),
      ArrowUp: Math.max(current - 1, 0),
      Home: 0,
      End: steps.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    steps[to].focus();
    // Clicking the heading of a category would fold it.
    if (steps[to].dataset.step === "line") steps[to].click();
  };
  return (
    <div
      ref={ref}
      onKeyDown={move}
      className={`relative min-h-0 flex-1 overflow-y-auto ${className}`}
    >
      {children}
    </div>
  );
}

/** The short bar on what is selected. The background alone is too faint a difference. */
export const MARK =
  "relative before:absolute before:top-1/2 before:left-0 before:h-4 before:w-0.75 before:-translate-y-1/2 before:rounded-small before:bg-on";

interface RowProps {
  current: boolean;
  /** Only in color, because thinner letters could need fewer lines. */
  dimmed?: boolean;
  title: ReactNode;
  /** Below the title. */
  note?: ReactNode;
  onSelect: () => void;
  /** At the end of the line, next to the button that selects it. */
  children?: ReactNode;
  /** Below the line, but still a part of it. */
  below?: ReactNode;
}

/** A line that shows its page on the right when selected. */
export function Row(props: RowProps) {
  const { current, dimmed = false, title, note, onSelect, children, below } = props;
  return (
    <li className={`rounded-control pr-2 ${current ? `bg-pick ${MARK}` : "hover:bg-hover"}`}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-step="line"
          aria-current={current || undefined}
          // One stop for the Tab key. The arrow keys reach the others.
          tabIndex={current ? 0 : -1}
          onClick={onSelect}
          className="min-w-0 flex-1 rounded-control py-1.5 pl-3.5 text-left"
        >
          <span
            className={`block font-semibold ${dimmed ? (current ? "text-soft" : "text-off") : ""}`}
          >
            {title}
          </span>
          {note !== undefined && <span className="block text-note text-soft">{note}</span>}
        </button>
        {children}
      </div>
      {below}
    </li>
  );
}
