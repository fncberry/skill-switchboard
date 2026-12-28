import { useState } from "react";
import { type ConfigError, revealSettings, type ToolId } from "../api";
import { useMessages } from "../i18n";

/** Says which settings file is broken and where. The parser's words stay folded. */
export function ConfigErrorNotice({ tool, error }: { tool: ToolId; error: ConfigError }) {
  const text = useMessages();
  const [failed, setFailed] = useState(false);

  return (
    <div role="alert" className="border-b border-line bg-warn-soft px-6 py-3 text-warn">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{text.configError(error.file)}</p>
          {error.position && (
            <p className="mt-1">
              {text.configErrorNear(error.position.line, error.position.column)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => revealSettings(tool).then(() => setFailed(false), () => setFailed(true))}
          className="shrink-0 rounded-control border border-current px-3 py-1.5"
        >
          {text.showFile}
        </button>
      </div>
      <details className="mt-2 text-small">
        <summary>{text.configErrorDetails}</summary>
        <pre className="mt-1 font-sans whitespace-pre-wrap select-text">{error.message}</pre>
      </details>
      {failed && <p className="mt-2">{text.showFileFailed}</p>}
    </div>
  );
}
