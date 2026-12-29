import { useEffect, useState } from "react";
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
import { canChange, TOOL_NAMES } from "../tools";
import { Bar, Question } from "./Bar";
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
  /** Runs a job in Rust and shows the lists it answers with. Rejects with a PresetError. */
  run: (job: () => Promise<Overview>) => Promise<Overview>;
  /** Asks Rust what a preset would do now. */
  look: (id: string) => Promise<Preview>;
  /** Loads the preset with this preview. */
  onLoad: (name: string, preview: Preview) => Promise<void>;
  onRefresh: () => void;
  notices: React.ReactNode;
}

/** Built like the settings: the presets on the left, the page of one on the right. */
export function PresetsPanel(props: Props) {
  const { overview, onSelect, run, look, onLoad, onRefresh, notices } = props;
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
        <PresetPage
          key={current.id}
          preset={current}
          overview={overview}
          run={run}
          look={look}
          onLoad={onLoad}
          notices={notices}
        />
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
                <p className="mt-1 mb-4">{text.presetsBrokenHelp}</p>
                <Button onClick={onRefresh}>{text.refresh}</Button>
              </div>
            ) : (
              <NewPreset
                overview={overview}
                onSave={async (name, tools) => {
                  const { presets } = await run(() => savePreset(name, tools));
                  onSelect(presets.list[presets.list.length - 1].id);
                }}
              />
            )}
          </div>
        </Details>
      )}
    </>
  );
}

const toolNames = (tools: ToolId[]) => tools.map((tool) => TOOL_NAMES[tool]).join(", ");

interface NewProps {
  overview: Overview;
  /** Rejects with a PresetError. */
  onSave: (name: string, tools: ToolId[]) => Promise<void>;
}

function NewPreset({ overview, onSave }: NewProps) {
  const text = useMessages();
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
      <div className="mt-5">
        <Button type="submit" aria-disabled={busy}>
          {text.save}
        </Button>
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

interface PageProps extends Pick<Props, "overview" | "run" | "look" | "onLoad" | "notices"> {
  preset: PresetInfo;
}

/** What the preset would change now, and below that what can be done with it. */
function PresetPage({ preset, overview, run, look, onLoad, notices }: PageProps) {
  const text = useMessages();
  const { id, name } = preset;
  const [preview, setPreview] = useState<Preview | null>(null);
  /** Why there is no preview. */
  const [unseen, setUnseen] = useState<PresetError | null>(null);
  const [asking, setAsking] = useState<Action | null>(null);
  /** The button that asked last. It gets the focus back. */
  const [asked, setAsked] = useState<Action | null>(null);
  const [newName, setNewName] = useState(name);
  const [busy, setBusy] = useState(false);
  /** Why the last action was not done. */
  const [problem, setProblem] = useState<PresetError | null>(null);

  // Again whenever the lists are new, because then it may do something else.
  useEffect(() => {
    let current = true;
    const show = (preview: Preview | null, unseen: PresetError | null) => {
      if (!current) return;
      setPreview(preview);
      setUnseen(unseen);
    };
    look(id).then(
      (preview) => show(preview, null),
      (error: unknown) => show(null, asPresetError(error)),
    );
    return () => {
      current = false;
    };
  }, [id, overview.tools, overview.presets, look]);

  const count = (list: "turnOn" | "turnOff") =>
    preview?.tools.reduce((sum, tool) => sum + tool[list].length, 0) ?? 0;
  const [on, off] = [count("turnOn"), count("turnOff")];
  const trouble = problem ?? unseen;
  const canLoad = preview !== null && !preview.problem && on + off > 0;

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
    await job().catch((error: unknown) => setProblem(asPresetError(error)));
    setBusy(false);
  };
  const cancel = () => setAsking(null);

  const buttons: { action: Action; label: string; allowed?: boolean }[] = [
    { action: "delete", label: text.delete },
    { action: "rename", label: text.rename },
    { action: "overwrite", label: text.overwrite },
    { action: "load", label: text.load, allowed: canLoad },
  ];

  let bar;
  if (asking === "load" && preview) {
    bar = (
      <Question yes={text.load} onYes={() => act(() => onLoad(name, preview))} onCancel={cancel}>
        {text.loadQuestion(name, on, off)}
      </Question>
    );
  } else if (asking === "overwrite") {
    bar = (
      <Question
        yes={text.overwriteYes}
        onYes={() => act(() => run(() => overwritePreset(id)))}
        onCancel={cancel}
      >
        {text.overwriteQuestion(name, toolNames(preset.tools))}
      </Question>
    );
  } else if (asking === "delete") {
    bar = (
      <Question
        yes={text.delete}
        onYes={() => act(() => run(() => deletePreset(id)))}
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
            void act(() => run(() => renamePreset(id, newName)));
          }}
        >
          <div className="min-w-56 flex-1">
            <NameField autoFocus aria-label={text.presetName} value={newName} onChange={setNewName} />
          </div>
          <Button onClick={cancel}>{text.cancel}</Button>
          <Button type="submit">{text.save}</Button>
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
              autoFocus={action === asked}
              aria-disabled={busy || !allowed}
              data-dimmed={allowed ? undefined : ""}
              onClick={() => allowed && ask(action)}
            >
              {label}
            </Button>
          ))}
        </div>
      </Bar>
    );
  }

  return (
    <Details page={id} notices={notices} below={bar}>
      <article className="max-w-text">
        <h2 className="text-title font-semibold select-text">{name}</h2>
        <p className="mt-1 text-small text-soft">
          {text.presetNote(toolNames(preset.tools), preset.size)}
        </p>
        {preview && !preview.problem && (
          <p className="mt-3 text-lead">
            {on + off > 0 ? text.wouldChange(on, off) : text.nothingToChange}
          </p>
        )}
        {trouble && (
          <p role="alert" className="mt-4 text-bad">
            {presetProblem(text, trouble)}
          </p>
        )}
        {preview?.problem && (
          <div role="alert" className="mt-4 text-bad">
            <p className="font-semibold">{text.cannotLoad}</p>
            <HaltReason halt={preview.problem} />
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
