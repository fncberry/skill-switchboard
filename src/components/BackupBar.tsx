import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { openBackups, type ToolReport } from "../api";
import { useMessages } from "../i18n";

const QUESTION_ID = "restore-question";
const BUTTON = "shrink-0 rounded-control border border-line px-3 py-1 hover:bg-hover";

interface Props {
  report: ToolReport;
  busy: boolean;
  onRestore: () => void;
}

/** The line below the list: the last backup, how to go back to it, and where it is. */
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
        <p id={QUESTION_ID} className="min-w-48 flex-1 text-ink">
          {text.restoreQuestion(settingsFile, time)}
        </p>
        <div className="ml-auto flex gap-3">
          {/* This order, so that a double click on the button before cannot hit "restore". */}
          <button
            type="button"
            autoFocus
            aria-describedby={QUESTION_ID}
            onClick={close}
            className={BUTTON}
          >
            {text.cancel}
          </button>
          <button
            type="button"
            onClick={() => {
              close();
              onRestore();
            }}
            className={BUTTON}
          >
            {text.restore}
          </button>
        </div>
      </Bar>
    );
  }

  return (
    <Bar key="backup">
      <p className="min-w-48 flex-1">
        {configError ? text.restoreByHand : time ? text.lastBackup(time) : text.noBackup}
        {openFailed && <span role="alert"> {text.openBackupsFailed}</span>}
      </p>
      <div className="ml-auto flex gap-3">
        {time && (
          <button
            ref={askButton}
            type="button"
            onClick={() => !busy && setAsking(true)}
            aria-disabled={busy}
            className={BUTTON}
          >
            {text.restoreLast}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            openBackups(report.tool).then(
              () => setOpenFailed(false),
              () => setOpenFailed(true),
            )
          }
          className={BUTTON}
        >
          {text.openBackups}
        </button>
      </div>
    </Bar>
  );
}

/** High enough from the start, so that the first backup does not resize the list. */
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
      className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-6 py-2 text-small text-ink-soft max-md:min-h-19"
    >
      {children}
    </div>
  );
}
