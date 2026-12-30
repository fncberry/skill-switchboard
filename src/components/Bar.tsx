import { type ComponentProps, type KeyboardEvent, type MouseEvent, type ReactNode, useId } from "react";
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

interface AnswersProps {
  /** What the button that goes on says. */
  yes: string;
  look?: ComponentProps<typeof Button>["look"];
  onYes: () => void;
  onCancel: () => void;
}

interface QuestionProps extends AnswersProps {
  children: ReactNode;
}

/** Takes the place of the bar with the button that asked. */
export function Question({ children, ...answers }: QuestionProps) {
  const id = useId();
  return (
    <Bar>
      <p id={id} className="min-w-56 flex-1 text-ink">
        {children}
      </p>
      <Answers questionId={id} {...answers} />
    </Bar>
  );
}

/** On the right and in this order, so that "yes" is not where the button before was. */
export function Answers(props: AnswersProps & { questionId: string }) {
  const { questionId, yes, look, onYes, onCancel } = props;
  const text = useMessages();
  return (
    <div
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      className="ml-auto flex flex-wrap gap-2"
    >
      <Button
        autoFocus
        aria-describedby={questionId}
        onClick={(event) => !isSecondClick(event) && onCancel()}
      >
        {text.cancel}
      </Button>
      <Button look={look} onClick={(event) => !isSecondClick(event) && onYes()}>
        {yes}
      </Button>
    </div>
  );
}

/** The second half of a double click is meant for the button that was there before. */
export const isSecondClick = (event: MouseEvent) => event.detail > 1;
