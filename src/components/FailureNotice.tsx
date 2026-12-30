import { detailOf, type ToolId } from "../api";
import { changeReason, useMessages } from "../i18n";
import { isPlugin, TOOL_NAMES } from "../tools";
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
  const { item, settingsFile, error } = failure;
  const detail = detailOf(error);
  return (
    <Notice kind="problem" onClose={onClose}>
      <p className="font-semibold">
        {tool && `${TOOL_NAMES[tool]}: `}
        {item === null
          ? text.restoreFailed
          : (isPlugin(item) ? text.pluginSwitchFailed : text.switchFailed)(item.name)}
      </p>
      <p>{changeReason(text, error, settingsFile)}</p>
      {detail && <p className="mt-1 select-text">{detail}</p>}
    </Notice>
  );
}
