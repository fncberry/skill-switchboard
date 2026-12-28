import { useId, useState } from "react";
import type { FolderError, Language, Overview, ToolId, ToolReport } from "../api";
import { type Messages, useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";

interface Props {
  overview: Overview;
  /** Resolves when the lists are up to date, and rejects with a FolderError. */
  onPickFolder: (tool: ToolId) => Promise<void>;
  onForgetFolder: (tool: ToolId) => Promise<void>;
  onLanguage: (language: Language | null) => Promise<void>;
}

const BUTTON = "rounded-control border border-line px-3 py-1.5 hover:bg-hover";

export function SettingsPanel({ overview, onPickFolder, onForgetFolder, onLanguage }: Props) {
  const text = useMessages();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ tool: ToolId; error: FolderError } | null>(null);
  const [languageFailed, setLanguageFailed] = useState(false);

  // One at a time, because the folder dialog can stay open for a while.
  const changeFolder = async (tool: ToolId, run: (tool: ToolId) => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    await run(tool).catch((error: unknown) => setProblem({ tool, error: asFolderError(error) }));
    setBusy(false);
  };

  const languages: { value: Language | null; label: string }[] = [
    { value: null, label: text.systemLanguage },
    { value: "ko", label: "한국어" },
    { value: "en", label: "English" },
  ];

  return (
    <div className="flex max-w-text flex-col gap-8 px-6 py-5">
      <fieldset>
        <legend className="font-semibold">{text.language}</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {languages.map(({ value, label }) => (
            <label key={label} className="flex items-center gap-2">
              <input
                type="radio"
                name="language"
                checked={overview.language === value}
                onChange={() =>
                  onLanguage(value).then(
                    () => setLanguageFailed(false),
                    () => setLanguageFailed(true),
                  )
                }
                className="size-4 accent-accent"
              />
              {label}
            </label>
          ))}
        </div>
        {languageFailed && (
          <p role="alert" className="mt-2 text-warn">
            {text.languageFailed}
          </p>
        )}
      </fieldset>

      <section>
        <h2 className="font-semibold">{text.folders}</h2>
        <p className="mt-1 text-small text-ink-soft">{text.foldersHelp}</p>
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {overview.tools.map((report) => (
            <FolderRow
              key={report.tool}
              report={report}
              busy={busy}
              problem={problem?.tool === report.tool ? folderProblem(text, problem.error) : null}
              onPick={() => changeFolder(report.tool, onPickFolder)}
              onForget={() => changeFolder(report.tool, onForgetFolder)}
            />
          ))}
          <li className="py-3">
            <h3 className="font-semibold">{text.sharedFolder}</h3>
            <p className="select-text">{overview.sharedFolder}</p>
            <p className="text-small text-ink-soft">{text.sharedFolderHelp}</p>
          </li>
        </ul>
      </section>
    </div>
  );
}

interface FolderRowProps {
  report: ToolReport;
  busy: boolean;
  problem: string | null;
  onPick: () => void;
  onForget: () => void;
}

function FolderRow({ report, busy, problem, onPick, onForget }: FolderRowProps) {
  const text = useMessages();
  const id = useId();
  const { tool, folder, folderSource, installed } = report;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
      <div className="min-w-40 flex-1">
        <h3 id={id} className="font-semibold">
          {TOOL_NAMES[tool]}
        </h3>
        <p className="select-text">{folder}</p>
        <p className="text-small text-ink-soft">{text.folderSource[folderSource](tool)}</p>
        {!installed && <p className="text-small text-warn">{text.folderNotFound}</p>}
        {problem && (
          <p role="alert" className="mt-1 text-warn">
            {problem}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {folderSource === "picked" && (
          <button
            type="button"
            aria-describedby={id}
            aria-disabled={busy}
            onClick={onForget}
            className={BUTTON}
          >
            {text.forgetFolder}
          </button>
        )}
        <button
          type="button"
          aria-describedby={id}
          aria-disabled={busy}
          onClick={onPick}
          className={BUTTON}
        >
          {text.pickFolder}
        </button>
      </div>
    </li>
  );
}

function folderProblem(text: Messages, error: FolderError): string {
  switch (error.kind) {
    case "wrong-folder":
      return text.wrongFolder(error.contents.join(", "));
    case "outside-test-home":
      return text.outsideTestHome;
    case "failed":
      return `${text.folderFailed} ${error.message}`;
  }
}

/** Tauri itself reports its own problems as plain text. */
function asFolderError(error: unknown): FolderError {
  return typeof error === "object" && error !== null && "kind" in error
    ? (error as FolderError)
    : { kind: "failed", message: String(error) };
}
