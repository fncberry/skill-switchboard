import { type ReactNode, useId, useState } from "react";
import {
  type FolderError,
  type Language,
  type Overview,
  type Theme,
  THEMES,
  type ToolId,
  type ToolReport,
} from "../api";
import { type Messages, useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";
import { Button } from "./Button";
import { Row, Rows } from "./Rows";

export type SettingsItem = "language" | "theme" | "shared" | ToolId;

interface Props {
  overview: Overview;
  selected: SettingsItem;
  onSelect: (item: SettingsItem) => void;
  /** Resolves when the lists are up to date, and rejects with a FolderError. */
  onPickFolder: (tool: ToolId) => Promise<void>;
  onForgetFolder: (tool: ToolId) => Promise<void>;
  onLanguage: (language: Language | null) => Promise<void>;
  onTheme: (theme: Theme) => Promise<void>;
}

/** Built like the lists of skills: what can be set on the left, its page on the right. */
export function SettingsPanel(props: Props) {
  const { overview, selected, onSelect, onPickFolder, onForgetFolder, onLanguage, onTheme } = props;
  const text = useMessages();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ tool: ToolId; error: FolderError } | null>(null);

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

  const items: { key: SettingsItem; title: string; note: string; page: ReactNode }[] = [
    {
      key: "language",
      title: text.language,
      note: languages.find(({ value }) => value === overview.language)!.label,
      page: (
        <Choices
          title={text.language}
          options={languages}
          selected={overview.language}
          onChoose={onLanguage}
          failure={text.languageFailed}
        />
      ),
    },
    {
      key: "theme",
      title: text.theme,
      note: text.themes[overview.theme],
      page: (
        <>
          <Choices
            title={text.theme}
            options={THEMES.map((theme) => ({
              value: theme,
              label: text.themes[theme],
              sample: <Swatch theme={theme} />,
            }))}
            selected={overview.theme}
            onChoose={onTheme}
            failure={text.themeFailed}
          />
          <p className="mt-4 text-small text-soft">{text.themeHelp}</p>
        </>
      ),
    },
    ...overview.tools.map((report) => ({
      key: report.tool,
      title: TOOL_NAMES[report.tool],
      note: report.installed
        ? text.folderSource[report.folderSource](report.tool)
        : text.notInstalled,
      page: (
        <ToolFolder
          report={report}
          busy={busy}
          problem={problem?.tool === report.tool ? folderProblem(text, problem.error) : null}
          onPick={() => changeFolder(report.tool, onPickFolder)}
          onForget={() => changeFolder(report.tool, onForgetFolder)}
        />
      ),
    })),
    {
      key: "shared",
      title: text.sharedFolder,
      note: overview.sharedFolder,
      page: (
        <>
          <p className="mt-4 text-lead select-text">{overview.sharedFolder}</p>
          <p className="text-soft">{text.sharedFolderHelp}</p>
        </>
      ),
    },
  ];
  const { title, page } = items.find(({ key }) => key === selected)!;

  return (
    <>
      <section
        aria-label={text.list}
        className="flex min-h-0 min-w-0 flex-col border-r border-line bg-list"
      >
        <h1 className="sr-only">{text.settings}</h1>
        <Rows className="px-1.5 py-3.5">
          <ul>
            {items.map(({ key, title, note }) => (
              <Row
                key={key}
                current={key === selected}
                title={title}
                note={note}
                onSelect={() => onSelect(key)}
              />
            ))}
          </ul>
        </Rows>
      </section>
      <section aria-label={title} className="min-h-0 overflow-y-auto px-7.5 py-6.5 max-wide:p-5">
        <div className="max-w-text">
          <h2 className="text-title font-semibold">{title}</h2>
          {page}
        </div>
      </section>
    </>
  );
}

interface ChoicesProps<T> {
  title: string;
  options: { value: T; label: string; sample?: ReactNode }[];
  selected: T;
  onChoose: (value: T) => Promise<void>;
  /** Said when the choice could not be saved. */
  failure: string;
}

function Choices<T>({ title, options, selected, onChoose, failure }: ChoicesProps<T>) {
  const name = useId();
  const [failed, setFailed] = useState(false);
  return (
    <fieldset className="mt-4">
      <legend className="sr-only">{title}</legend>
      {options.map(({ value, label, sample }) => (
        <label key={label} className="flex items-center gap-2.5 py-2">
          <input
            type="radio"
            name={name}
            checked={selected === value}
            onChange={() =>
              onChoose(value).then(
                () => setFailed(false),
                () => setFailed(true),
              )
            }
            className="size-4 accent-on"
          />
          {sample}
          {label}
        </label>
      ))}
      {failed && (
        <p role="alert" className="mt-2 text-bad">
          {failure}
        </p>
      )}
    </fieldset>
  );
}

/** The main colors of a theme. `data-theme` makes the ones inside it use that theme. */
function Swatch({ theme }: { theme: Theme }) {
  return (
    <span
      aria-hidden
      data-theme={theme}
      className="flex h-6 overflow-hidden rounded-small border border-edge *:w-3.5"
    >
      <span className="bg-side" />
      <span className="bg-page" />
      <span className="bg-pick" />
      <span className="bg-on" />
    </span>
  );
}

interface FolderProps {
  report: ToolReport;
  busy: boolean;
  problem: string | null;
  onPick: () => void;
  onForget: () => void;
}

function ToolFolder({ report, busy, problem, onPick, onForget }: FolderProps) {
  const text = useMessages();
  const { tool, folder, folderSource, installed } = report;
  return (
    <>
      <p className="mt-4 text-lead select-text">{folder}</p>
      <p className="text-soft">{text.folderSource[folderSource](tool)}</p>
      {!installed && <p className="mt-1 text-bad">{text.folderNotFound}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button aria-disabled={busy} onClick={onPick}>
          {text.pickFolder}
        </Button>
        {folderSource === "picked" && (
          <Button aria-disabled={busy} onClick={onForget}>
            {text.forgetFolder}
          </Button>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-bad">
          {problem}
        </p>
      )}
      <p className="mt-5 text-small text-soft">{text.hiddenFolders}</p>
      <p className="mt-4 text-small text-soft">{text.foldersHelp}</p>
    </>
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
