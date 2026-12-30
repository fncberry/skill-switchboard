import { type KeyboardEvent, type MouseEvent, type ReactNode, useId } from "react";
import { useMessages } from "../i18n";
import { Button } from "./Button";

interface BarProps {
  children: ReactNode;
  onKeyDown?: (event: KeyboardEvent) => void;
}

/**
 * The line below a page. High enough from the start, so that what is in it does not
 * resize the page.
 */
export function Bar({ children, onKeyDown }: BarProps) {
  return (
    <div
      onKeyDown={onKeyDown}
      className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-2.5 pr-5 pl-7 text-note text-soft max-wide:min-h-20.5 max-wide:pl-5"
    >
      {children}
    </div>
  );
}

interface QuestionProps {
  children: ReactNode;
  /** What the button that goes on says. */
  yes: string;
  onYes: () => void;
  onCancel: () => void;
}

/** Takes the place of the bar with the button that asked. */
export function Question({ children, yes, onYes, onCancel }: QuestionProps) {
  const text = useMessages();
  const id = useId();
  return (
    <Bar onKeyDown={(event) => event.key === "Escape" && onCancel()}>
      <p id={id} className="min-w-56 flex-1 text-ink">
        {children}
      </p>
      {/* On the right and in this order, so that "yes" is not where the button before was. */}
      <div className="ml-auto flex flex-wrap gap-2">
        <Button
          autoFocus
          aria-describedby={id}
          onClick={(event) => !isSecondClick(event) && onCancel()}
        >
          {text.cancel}
        </Button>
        <Button onClick={(event) => !isSecondClick(event) && onYes()}>{yes}</Button>
      </div>
    </Bar>
  );
}

/** The second half of a double click is meant for the button that was there before. */
export const isSecondClick = (event: MouseEvent) => event.detail > 1;
