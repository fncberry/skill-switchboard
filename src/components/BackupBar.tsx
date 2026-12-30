import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { openBackups, type ToolReport } from "../api";
import { useMessages } from "../i18n";
import { Bar, Question } from "./Bar";
import { Button } from "./Button";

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
  const { lastBackup, configErrors, settingsFiles } = report;
  const time = lastBackup && text.dateTime(new Date(lastBackup.time));

  // The button with the focus goes away, so the focus has to go somewhere.
  const close = () => {
    flushSync(() => setAsking(false));
    askButton.current?.focus();
  };

  if (asking && lastBackup && time) {
    return (
      <Question
        yes={text.restore}
        onYes={() => {
          close();
          onRestore();
        }}
        onCancel={close}
      >
        {text.restoreQuestion(lastBackup.files.join(", "), time)}
      </Question>
    );
  }

  return (
    <Bar>
      <p className="min-w-36 flex-1">
        {lastBackup && time
          ? text.lastBackup(
              time,
              // Which one is only a question for a tool with two of them.
              settingsFiles.skills === settingsFiles.plugins
                ? ""
                : lastBackup.files.map((file) => file.split(/[\\/]/).pop()).join(", "),
            )
          : configErrors.length === 0 && text.noBackup}
        {configErrors.map(({ file }) => (
          <span key={file} className="block">
            {text.restoreByHand(file)}
          </span>
        ))}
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
