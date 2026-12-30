import { useEffect, useRef, useState } from "react";
import {
  asPresetError,
  deletePreset,
  overwritePreset,
  type Overview,
  type PresetError,
  type PresetInfo,
  type PresetItem,
  type Preview,
  renamePreset,
  savePreset,
  type ToolId,
  type ToolPreview,
} from "../api";
import { type Messages, presetProblem, useMessages } from "../i18n";
import { canChange, TOOL_NAMES, toolNames } from "../tools";
import { Bar, isSecondClick, Question } from "./Bar";
import { Button } from "./Button";
import { Details } from "./Details";
import { HaltReason } from "./HaltReason";
import { Row, Rows } from "./Rows";

/** The first line of the list, for saving another preset. */
export const NEW = "new";
/** The same as in presets.rs. */
const LONGEST_NAME = 60;

interface Props {
  overview: Overview;
  /** The ID of a preset or `NEW`. */
  selected: string | null;
  onSelect: (id: string) => void;
  /** There is a new preset with this ID. */
  onSaved: (id: string) => void;
  /**
   * Runs a job in Rust that changes the presets, shows the lists it answers with, and tells
   * a screen reader when it is `done`. Rejects with a PresetError.
   */
  run: (job: () => Promise<Overview>, done: string) => Promise<Overview>;
  /** Asks Rust what a preset would do now. Null if `isWanted` says no in the end. */
  look: (id: string, isWanted: () => boolean) => Promise<Preview | null>;
  /** Loads the preset with this preview. */
  onLoad: (name: string, preview: Preview) => Promise<void>;
  /** Says why `run` did not work, when there is no form for that. */
  onNotSaved: (name: string, error: PresetError) => void;
  onRefresh: () => void;
  notices: React.ReactNode;
}

/** Built like the settings: the presets on the left, the page of one on the right. */
export function PresetsPanel(props: Props) {
  const { overview, onSelect, onSaved, run, onNotSaved, onRefresh, notices } = props;
  const text = useMessages();
  const { list, error } = overview.presets;
  const current =
    props.selected === NEW
      ? undefined
      : (list.find(({ id }) => id === props.selected) ?? (list[0] as PresetInfo | undefined));

  return (
    <>
      <section
        aria-label={text.list}
        className="flex min-h-0 min-w-0 flex-col border-r border-line bg-list"
      >
        <h1 className="sr-only">{text.presets}</h1>
        <Rows className="px-1.5 py-3.5">
          <ul>
            <Row
              current={!current}
              title={text.newPreset}
              note={text.newPresetNote}
              onSelect={() => onSelect(NEW)}
            />
            {list.map((preset) => (
              <Row
                key={preset.id}
                current={preset === current}
                title={preset.name}
                note={text.presetNote(toolNames(preset.tools), preset.size)}
                onSelect={() => onSelect(preset.id)}
              />
            ))}
          </ul>
        </Rows>
      </section>
      {current ? (
        <PresetPage key={current.id} {...props} preset={current} />
      ) : (
        <Details page={NEW} notices={notices} below={null}>
          <div className="max-w-text">
            <h2 className="text-title font-semibold">{text.newPreset}</h2>
            {error ? (
              <div role="alert" className="mt-4 text-bad">
                <p className="font-semibold">{text.presetsBroken(error.file)}</p>
                {error.position && (
                  <p>{text.configErrorNear(error.position.line, error.position.column)}</p>
                )}
                <p className="mt-1">{text.presetsBrokenHelp}</p>
                <details className="mt-1 mb-4 text-note">
                  <summary>{text.configErrorDetails}</summary>
                  <p className="mt-1 select-text">{error.message}</p>
                </details>
                <Button onClick={onRefresh}>{text.refresh}</Button>
              </div>
            ) : (
              <NewPreset
                overview={overview}
                onSave={async (name, tools) => {
                  const { presets } = await run(() => savePreset(name, tools), text.presetSaved);
                  onSaved(presets.list[presets.list.length - 1].id);
                }}
                onNotSaved={onNotSaved}
                onRefresh={onRefresh}
              />
            )}
          </div>
        </Details>
      )}
    </>
  );
}

/** False as soon as the page with this is gone, and with it the place for a message. */
function useIsHere() {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return () => here.current;
}

interface NewProps extends Pick<Props, "overview" | "onNotSaved" | "onRefresh"> {
  /** Rejects with a PresetError. */
  onSave: (name: string, tools: ToolId[]) => Promise<void>;
}

function NewPreset({ overview, onSave, onNotSaved, onRefresh }: NewProps) {
  const text = useMessages();
  const isHere = useIsHere();
  const [name, setName] = useState("");
  /** Everything that can be saved is, unless the user says otherwise. */
  const [without, setWithout] = useState<ReadonlySet<ToolId>>(new Set());
  const [problem, setProblem] = useState<PresetError | null>(null);
  const [busy, setBusy] = useState(false);
  const installed = overview.tools.filter((report) => report.installed);
  const tools = installed
    .filter(({ tool, configErrors }) => configErrors.length === 0 && !without.has(tool))
    .map(({ tool }) => tool);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    await onSave(name, tools).catch((error: unknown) => {
      if (!isHere()) return onNotSaved(name, asPresetError(error));
      setProblem(asPresetError(error));
      setBusy(false);
    });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="mt-2 text-lead">{text.newPresetHelp}</p>
      <label className="mt-5 block">
        <span className="mb-1 block font-semibold">{text.presetName}</span>
        <NameField value={name} onChange={setName} />
      </label>
      <fieldset className="mt-5">
        <legend className="font-semibold">{text.presetTools}</legend>
        {installed.length === 0 && <p className="mt-2 text-soft">{text.noToolsFound}</p>}
        {installed.map(({ tool, skills, plugins, configErrors }) => {
          const readable = configErrors.length === 0;
          return (
            <label key={tool} className="mt-2 flex items-baseline gap-2.5">
              <input
                type="checkbox"
                checked={tools.includes(tool)}
                disabled={!readable}
                onChange={({ target }) =>
                  setWithout((now) => {
                    const next = new Set(now);
                    if (target.checked) next.delete(tool);
                    else next.add(tool);
                    return next;
                  })
                }
                className="size-4 translate-y-0.5 accent-on"
              />
              <span>
                {TOOL_NAMES[tool]}{" "}
                <span className={`text-small ${readable ? "text-soft" : "text-bad"}`}>
                  {readable
                    ? text.inPreset(
                        skills.filter(canChange).length,
                        plugins.filter(canChange).length,
                      )
                    : text.notReadable}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" look="primary" aria-disabled={busy}>
          {text.save}
        </Button>
        {installed.some(({ configErrors }) => configErrors.length > 0) && (
          <Button onClick={onRefresh}>{text.refresh}</Button>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-bad">
          {presetProblem(text, problem)}
        </p>
      )}
    </form>
  );
}

function NameField({ value, onChange, ...props }: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  "aria-label"?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      maxLength={LONGEST_NAME}
      onChange={({ target }) => onChange(target.value)}
      className="block w-full max-w-80 rounded-control border border-edge bg-page px-3 py-1.5 text-body text-ink"
      {...props}
    />
  );
}

type Action = "load" | "overwrite" | "rename" | "delete";

interface PageProps extends Props {
  preset: PresetInfo;
}

/** A preview, and the lists it was made for. */
interface Seen extends Pick<Overview, "tools" | "presets"> {
  preview: Preview;
}

/** What the preset would change now, and below that what can be done with it. */
function PresetPage(props: PageProps) {
  const { preset, overview, run, look, onLoad, onNotSaved, onRefresh, notices } = props;
  const text = useMessages();
  const isHere = useIsHere();
  const { id, name } = preset;
  const [seen, setSeen] = useState<Seen | null>(null);
  /** Why there is no preview. */
  const [unseen, setUnseen] = useState<PresetError | null>(null);
  const [asking, setAsking] = useState<Action | null>(null);
  /** The button that asked last. It gets the focus back. */
  const [asked, setAsked] = useState<Action | null>(null);
  const [newName, setNewName] = useState(name);
  const [busy, setBusy] = useState(false);
  /** Why it does not get the name in the form. */
  const [problem, setProblem] = useState<PresetError | null>(null);

  // Again whenever the lists are new, because then it may do something else.
  const { tools, presets } = overview;
  useEffect(() => {
    let current = true;
    // The question was about what it would have done before.
    setAsking((now) => (now === "load" ? null : now));
    look(id, () => current).then(
      (preview) => {
        if (!current || !preview) return;
        setSeen({ preview, tools, presets });
        setUnseen(null);
      },
      (error: unknown) => {
        if (!current) return;
        setSeen(null);
        setUnseen(asPresetError(error));
      },
    );
    return () => {
      current = false;
    };
  }, [id, tools, presets, look]);

  const preview = seen?.preview;
  const count = (list: "turnOn" | "turnOff" | "missing" | "locked" | "added") =>
    preview?.tools.reduce((sum, tool) => sum + tool[list].length, 0) ?? 0;
  const [on, off] = [count("turnOn"), count("turnOff")];
  const [missing, locked] = [count("missing"), count("locked")];
  // While Rust looks again, the old preview stays on the page, but only to read.
  const isNew = seen?.tools === tools && seen.presets === presets;
  const canLoad = isNew && !seen.preview.problem && on + off > 0;
  const isThere = (tool: ToolId) => tools.some((one) => one.tool === tool && one.installed);
  const there = preset.tools.filter(isThere);
  const gone = preset.tools.filter((tool) => !isThere(tool));

  const ask = (action: Action) => {
    if (busy) return;
    setProblem(null);
    setNewName(name);
    setAsked(action);
    setAsking(action);
  };
  const act = async (job: () => Promise<unknown>) => {
    setAsking(null);
    setBusy(true);
    await job().catch((error: unknown) => onNotSaved(name, asPresetError(error)));
    setBusy(false);
  };
  const rename = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    await run(() => renamePreset(id, newName), text.presetRenamed).then(
      () => setAsking(null),
      (error: unknown) => {
        const problem = asPresetError(error);
        // The form stays, so that the name does not have to be typed again. But if the
        // preset is gone, so is this page in a moment.
        if (isHere() && problem.kind !== "gone") setProblem(problem);
        else onNotSaved(name, problem);
      },
    );
    setBusy(false);
  };
  const cancel = () => {
    setProblem(null);
    setAsking(null);
  };

  // The last one is where the "yes" of a question comes. A slow second click on it only
  // saves the name that is there.
  const buttons: { action: Action; label: string; allowed?: boolean }[] = [
    { action: "load", label: text.load, allowed: canLoad },
    { action: "overwrite", label: text.overwrite, allowed: there.length > 0 },
    { action: "delete", label: text.delete },
    { action: "rename", label: text.rename },
  ];

  let bar;
  if (asking === "load" && canLoad) {
    bar = (
      <Question
        yes={text.load}
        look="primary"
        onYes={() => act(() => onLoad(name, seen.preview))}
        onCancel={cancel}
      >
        {text.loadQuestion(name, on, off)}
      </Question>
    );
  } else if (asking === "overwrite") {
    bar = (
      <Question
        yes={text.overwriteYes}
        onYes={() => act(() => run(() => overwritePreset(id), text.presetOverwritten))}
        onCancel={cancel}
      >
        {text.overwriteQuestion(name, toolNames(there))}
        {gone.length > 0 && ` ${text.overwriteKeeps(toolNames(gone))}`}
      </Question>
    );
  } else if (asking === "delete") {
    bar = (
      <Question
        yes={text.delete}
        look="danger"
        onYes={() => act(() => run(() => deletePreset(id), text.presetDeleted))}
        onCancel={cancel}
      >
        {text.deleteQuestion(name)}
      </Question>
    );
  } else if (asking === "rename") {
    bar = (
      <Bar onKeyDown={(event) => event.key === "Escape" && cancel()}>
        <form
          className="flex flex-1 flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void rename();
          }}
        >
          <div className="min-w-56 flex-1">
            <NameField autoFocus aria-label={text.presetName} value={newName} onChange={setNewName} />
          </div>
          <Button onClick={cancel}>{text.cancel}</Button>
          <Button
            type="submit"
            look="primary"
            aria-disabled={busy}
            onClick={(event) => isSecondClick(event) && event.preventDefault()}
          >
            {text.save}
          </Button>
          {problem && (
            <p role="alert" className="w-full text-bad">
              {presetProblem(text, problem)}
            </p>
          )}
        </form>
      </Bar>
    );
  } else {
    bar = (
      <Bar>
        <div className="ml-auto flex flex-wrap gap-2">
          {buttons.map(({ action, label, allowed = true }) => (
            <Button
              key={action}
              look={action === "load" ? "primary" : "plain"}
              autoFocus={action === asked}
              aria-disabled={busy || !allowed}
              dimmed={!allowed}
              onClick={(event) => allowed && !isSecondClick(event) && ask(action)}
            >
              {label}
            </Button>
          ))}
        </div>
      </Bar>
    );
  }

  return (
    <Details page={id} notices={notices} below={bar} canFocus>
      <article className="max-w-text">
        <h2 className="text-title font-semibold select-text">{name}</h2>
        <p className="mt-1 text-small text-soft">
          {text.presetNote(toolNames(preset.tools), preset.size)}
        </p>
        {!preview && !unseen && <p className="mt-3 text-lead text-soft">{text.comparing}</p>}
        {preview && !preview.problem && (
          <p className="mt-3 text-lead">
            {on + off > 0
              ? text.wouldChange(on, off)
              : missing + locked > 0
                ? text.nothingToChange
                : text.sameAsPreset}{" "}
            {text.leftAlone(missing, locked, count("added"))}
          </p>
        )}
        {(unseen ?? preview?.problem) && (
          <div role="alert" className="mt-4 text-bad">
            {unseen && <p>{presetProblem(text, unseen)}</p>}
            {preview?.problem && (
              <>
                <p className="font-semibold">{text.cannotLoad}</p>
                <HaltReason halt={preview.problem} />
              </>
            )}
            <div className="mt-3">
              <Button onClick={onRefresh}>{text.refresh}</Button>
            </div>
          </div>
        )}
        {preview?.tools.map((tool) => (
          <Changes key={tool.tool} tool={tool} />
        ))}
      </article>
    </Details>
  );
}

/** What would change in one tool, and what would not. */
function Changes({ tool }: { tool: ToolPreview }) {
  const text = useMessages();
  const rows = [
    { label: text.turnsOn, items: tool.turnOn },
    { label: text.turnsOff, items: tool.turnOff },
    { label: text.locked, items: tool.locked },
    { label: text.gone, items: tool.missing },
    { label: text.added, items: tool.added },
  ].filter(({ items }) => items.length > 0);
  const same = tool.turnOn.length + tool.turnOff.length === 0;
  return (
    <section className="mt-5 border-t border-line pt-3.5 text-small">
      <h3 className="text-lead font-semibold">
        {TOOL_NAMES[tool.tool]}
        {!tool.installed && (
          <span className="ml-2 text-small font-normal text-soft">{text.notInstalled}</span>
        )}
      </h3>
      {!tool.readable ? (
        <p className="mt-1 text-bad">{text.notReadable}</p>
      ) : (
        <>
          {same && <p className="mt-1 text-soft">{text.sameAsNow}</p>}
          <dl>
            {rows.map(({ label, items }) => (
              <div key={label(0)} className="mt-2">
                <dt className="font-semibold">{label(items.length)}</dt>
                <dd className="text-soft select-text">{itemNames(text, items)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

const itemNames = (text: Messages, items: PresetItem[]) =>
  items.map(({ name, plugin }) => (plugin ? text.pluginNamed(name) : name)).join(", ");
