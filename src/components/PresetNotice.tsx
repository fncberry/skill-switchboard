import type { PresetError, ToolId } from "../api";
import { presetProblem, useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";
import { HaltReason } from "./HaltReason";
import { Notice } from "./Notice";

/** What just happened to a preset. */
export type PresetNews =
  | {
      kind: "loaded";
      name: string;
      /** Null if it was loaded. */
      error: PresetError | null;
      /** The tools that are not as before. */
      changed: ToolId[];
      /** The tools that do not follow the change right away. */
      toApply: ToolId[];
    }
  | { kind: "not-saved"; name: string; error: PresetError };

/** Says it all in one box, because it can be about every tool. */
export function PresetNotice({ news, onClose }: { news: PresetNews; onClose: () => void }) {
  const text = useMessages();
  const { name, error } = news;
  if (news.kind === "not-saved") {
    return (
      <Notice kind="problem" onClose={onClose}>
        <p className="font-semibold">{text.presetNotSaved(name)}</p>
        <p>{presetProblem(text, news.error)}</p>
      </Notice>
    );
  }
  const { changed, toApply } = news;
  return (
    <Notice kind={error ? "problem" : "info"} onClose={onClose}>
      <p className={error ? "font-semibold" : undefined}>
        {!error
          ? text.presetLoaded(name)
          : changed.length > 0
            ? text.presetPartlyLoaded(name)
            : text.presetNotLoaded(name)}
      </p>
      {error?.kind === "halted" ? (
        <HaltReason halt={error} />
      ) : (
        error && <p>{presetProblem(text, error)}</p>
      )}
      {changed.length > 0 && (
        <p className="mt-1">{text.undoPreset(changed.map((tool) => TOOL_NAMES[tool]))}</p>
      )}
      {toApply.map((tool) => (
        <p key={tool} className="mt-1">
          {text.toApply[tool]}
        </p>
      ))}
    </Notice>
  );
}
