import { useState } from "react";
import { type ConfigError, revealSettings, type ToolId } from "../api";
import { useMessages } from "../i18n";
import { Button } from "./Button";

/** Says which settings file is broken and where. The parser's words stay folded. */
export function ConfigErrorNotice({ tool, error }: { tool: ToolId; error: ConfigError }) {
  const text = useMessages();
  const [failed, setFailed] = useState(false);

  return (
    <div
      role="alert"
      className="border-t border-line bg-bad-soft px-7 py-2.5 text-small text-bad max-wide:px-5"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-48 flex-1">
          <p className="font-semibold">{text.configError(error.file)}</p>
          {error.position && (
            <p>{text.configErrorNear(error.position.line, error.position.column)}</p>
          )}
        </div>
        <Button
          onClick={() =>
            revealSettings(tool).then(
              () => setFailed(false),
              () => setFailed(true),
            )
          }
        >
          {text.showFile}
        </Button>
      </div>
      <details className="text-note">
        <summary>{text.configErrorDetails}</summary>
        <pre className="mt-1 font-sans whitespace-pre-wrap select-text">{error.message}</pre>
      </details>
      {failed && <p>{text.showFileFailed}</p>}
    </div>
  );
}
