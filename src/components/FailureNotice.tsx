import type { ToolId } from "../api";
import { useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";
import type { Failure } from "../useSkills";
import { Notice } from "./Notice";

interface Props {
  /** Named when the tab does not say which tool it is about. */
  tool: ToolId | null;
  failure: Failure;
  onClose: () => void;
}

/** Says that a settings file was not changed, and why. */
export function FailureNotice({ tool, failure, onClose }: Props) {
  const text = useMessages();
  const { skill, settingsFile, error } = failure;
  const detail =
    error.kind === "leads-outside"
      ? error.target
      : error.kind === "failed"
        ? `${error.file} ${error.message}`
        : null;
  return (
    <Notice kind="problem" onClose={onClose}>
      <p className="font-semibold">
        {tool && `${TOOL_NAMES[tool]}: `}
        {skill === null ? text.restoreFailed : text.switchFailed(skill)}
      </p>
      <p className="mt-1">{text.changeError[error.kind](settingsFile)}</p>
      {detail && <p className="mt-1 text-small select-text">{detail}</p>}
    </Notice>
  );
}
