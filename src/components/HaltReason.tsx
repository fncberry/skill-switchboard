import { detailOf, type Halt, type SettingsFile } from "../api";
import { changeReason, useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";

/** Which file or plugin stopped a preset and why, and how far it got. */
export function HaltReason({ halt }: { halt: Halt }) {
  const text = useMessages();
  const { at, item, error, written, left } = halt;
  const detail = detailOf(error);
  // The advice for a single switch could lead in circles here.
  const reason =
    "plugins" in error
      ? text.presetPlugins[error.kind](error.plugins.join(", "))
      : changeReason(text, error, at.file);
  return (
    <>
      <p>
        {TOOL_NAMES[at.tool]}: {item && `${item}. `}
        {reason}
      </p>
      {detail && <p className="mt-1 select-text">{detail}</p>}
      {written.length > 0 && (
        <dl className="mt-2">
          <Files label={text.written} files={written} />
          <Files label={text.notWritten} files={[at, ...left]} />
        </dl>
      )}
    </>
  );
}

function Files({ label, files }: { label: string; files: SettingsFile[] }) {
  return (
    <div>
      <dt className="inline font-semibold">{label}: </dt>
      <dd className="inline select-text">
        {files.map(({ tool, file }) => `${TOOL_NAMES[tool]} (${file})`).join(", ")}
      </dd>
    </div>
  );
}
