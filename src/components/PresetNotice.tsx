import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PresetError, ToolId } from "../api";
import { presetProblem, useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";
import { Answers, isSecondClick } from "./Bar";
import { Button } from "./Button";
import { HaltReason } from "./HaltReason";
import { Notice } from "./Notice";

/** A preset that has changed something. */
export interface LoadedPreset {
  name: string;
  /** Why it was only loaded in part. */
  error: PresetError | null;
  changed: ToolId[];
  /** The tools that do not follow the change right away. */
  toApply: ToolId[];
  /** Why the last try to undo it did nothing. */
  notUndone: PresetError | null;
}

/** What else has just happened to a preset. */
export type PresetNews =
  | { kind: "undone"; name: string; toApply: ToolId[] }
  /** Nothing was changed. */
  | { kind: "not-loaded" | "not-saved"; name: string; error: PresetError };

interface LoadedProps {
  loaded: LoadedPreset;
  /** Not if everything is as before already. */
  canUndo: boolean;
  busy: boolean;
  onUndo: () => void;
  onClose: () => void;
}

/** Says it all in one box, because it can be about every tool, and has the way back. */
export function LoadedNotice({ loaded, canUndo, busy, onUndo, onClose }: LoadedProps) {
  const text = useMessages();
  const id = useId();
  const [asking, setAsking] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const { name, error, changed, toApply, notUndone } = loaded;
  // The question is not about what is being loaded now.
  if (asking && busy) setAsking(false);

  // The button with the focus goes away, so the focus has to go somewhere.
  const closeQuestion = () => {
    flushSync(() => setAsking(false));
    askButton.current?.focus();
  };

  if (asking && canUndo) {
    return (
      <Notice kind="info">
        <p id={id}>
          {text.undoPresetQuestion(name, changed.map((tool) => TOOL_NAMES[tool]).join(", "))}
        </p>
        <div className="mt-2 flex">
          <Answers
            questionId={id}
            yes={text.restore}
            onYes={() => {
              closeQuestion();
              onUndo();
            }}
            onCancel={closeQuestion}
          />
        </div>
      </Notice>
    );
  }
  return (
    <Notice kind={error || notUndone ? "problem" : "info"} onClose={onClose}>
      {notUndone ? (
        <Problem
          title={
            notUndone.kind === "halted" && notUndone.written.length > 0
              ? text.presetPartlyUndone(name)
              : text.presetNotUndone(name)
          }
          error={notUndone}
        />
      ) : error ? (
        <Problem title={text.presetPartlyLoaded(name)} error={error} />
      ) : (
        <p>{text.presetLoaded(name)}</p>
      )}
      {/* Next to "nothing changed" this would only confuse. The tabs of the tools say it too. */}
      {!notUndone && <ToApply tools={toApply} />}
      {canUndo && (
        <div className="mt-2">
          <Button
            ref={askButton}
            aria-disabled={busy}
            onClick={(event) => !busy && !isSecondClick(event) && setAsking(true)}
          >
            {text.undoPreset}
          </Button>
        </div>
      )}
    </Notice>
  );
}

export function PresetNotice({ news, onClose }: { news: PresetNews; onClose: () => void }) {
  const text = useMessages();
  if (news.kind === "undone") {
    return (
      <Notice kind="info" onClose={onClose}>
        <p>{text.presetUndone(news.name)}</p>
        <ToApply tools={news.toApply} />
      </Notice>
    );
  }
  const title = news.kind === "not-loaded" ? text.presetNotLoaded : text.presetNotSaved;
  return (
    <Notice kind="problem" onClose={onClose}>
      <Problem title={title(news.name)} error={news.error} />
    </Notice>
  );
}

function Problem({ title, error }: { title: string; error: PresetError }) {
  const text = useMessages();
  return (
    <>
      <p className="font-semibold">{title}</p>
      {error.kind === "halted" ? (
        <HaltReason halt={error} />
      ) : (
        <p className="select-text">{presetProblem(text, error)}</p>
      )}
    </>
  );
}

function ToApply({ tools }: { tools: ToolId[] }) {
  const text = useMessages();
  return tools.map((tool) => (
    <p key={tool} className="mt-1">
      {text.toApply[tool]}
    </p>
  ));
}
