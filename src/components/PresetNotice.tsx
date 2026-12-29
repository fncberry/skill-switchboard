import type { PresetError, ToolId } from "../api";
import { presetProblem, useMessages } from "../i18n";
import { HaltReason } from "./HaltReason";
import { Notice } from "./Notice";

/** How loading a preset went. */
export interface Loaded {
  name: string;
  /** Null if it was loaded. */
  error: PresetError | null;
  /** The tools that do not follow the change right away. */
  toApply: ToolId[];
}

/** Says it all in one box, because it can be about every tool. */
export function PresetNotice({ name, error, toApply, onClose }: Loaded & { onClose: () => void }) {
  const text = useMessages();
  const halt = error?.kind === "halted" ? error : null;
  return (
    <Notice kind={error ? "problem" : "info"} onClose={onClose}>
      <p className={error ? "font-semibold" : undefined}>
        {!error
          ? text.presetLoaded(name)
          : halt?.written.length
            ? text.presetPartlyLoaded(name)
            : text.presetNotLoaded(name)}
      </p>
      {halt ? <HaltReason halt={halt} /> : error && <p>{presetProblem(text, error)}</p>}
      {toApply.map((tool) => (
        <p key={tool} className="mt-1">
          {text.toApply[tool]}
        </p>
      ))}
    </Notice>
  );
}
