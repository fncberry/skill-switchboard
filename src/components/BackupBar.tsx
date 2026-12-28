import { type KeyboardEvent, type MouseEvent, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { openBackups, type ToolReport } from "../api";
import { useMessages } from "../i18n";
import { Button } from "./Button";

const QUESTION_ID = "restore-question";

interface Props {
  report: ToolReport;
  busy: boolean;
  onRestore: () => void;
}

/** The line below the page of a skill: the last backup, how to go back to it, and where it is. */
export function BackupBar({ report, busy, onRestore }: Props) {
  const text = useMessages();
  const [asking, setAsking] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const { lastBackup, configError, settingsFile } = report;
  const time = lastBackup && !configError ? text.dateTime(new Date(lastBackup)) : null;

  // The button with the focus goes away, so the focus has to go somewhere.
  const close = () => {
    flushSync(() => setAsking(false));
    askButton.current?.focus();
  };

  if (asking && time) {
    return (
      <Bar key="question" onKeyDown={(event) => event.key === "Escape" && close()}>
        <p id={QUESTION_ID} className="min-w-56 flex-1 text-ink">
          {text.restoreQuestion(settingsFile, time)}
        </p>
        {/* On the right and in this order, so that "restore" is not where the button before was. */}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            autoFocus
            aria-describedby={QUESTION_ID}
            onClick={(event) => !isSecondClick(event) && close()}
          >
            {text.cancel}
          </Button>
          <Button
            onClick={(event) => {
              if (isSecondClick(event)) return;
              close();
              onRestore();
            }}
          >
            {text.restore}
          </Button>
        </div>
      </Bar>
    );
  }

  return (
    <Bar key="backup">
      <p className="min-w-36 flex-1">
        {configError ? text.restoreByHand : time ? text.lastBackup(time) : text.noBackup}
        {openFailed && <span role="alert"> {text.openBackupsFailed}</span>}
      </p>
      <div className="ml-auto flex flex-wrap gap-2">
        {time && (
          <Button ref={askButton} onClick={() => !busy && setAsking(true)} aria-disabled={busy}>
            {text.restoreLast}
          </Button>
        )}
        <Button
          onClick={() =>
            openBackups(report.tool).then(
              () => setOpenFailed(false),
              () => setOpenFailed(true),
            )
          }
        >
          {text.openBackups}
        </Button>
      </div>
    </Bar>
  );
}

/** The second half of a double click on the button before is not an answer. */
const isSecondClick = (event: MouseEvent) => event.detail > 1;

/** High enough from the start, so that the first backup does not resize the page. */
function Bar({
  children,
  onKeyDown,
}: {
  children: ReactNode;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  return (
    <div
      onKeyDown={onKeyDown}
      className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-2.5 pr-5 pl-7 text-note text-soft max-wide:min-h-20.5 max-wide:pl-5"
    >
      {children}
    </div>
  );
}
