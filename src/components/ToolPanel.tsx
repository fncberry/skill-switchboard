import type { ToolReport } from "../api";
import { useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";
import { SkillRow } from "./SkillRow";

/** Everything below the top bar for one tool. */
export function ToolPanel({ report }: { report: ToolReport }) {
  const text = useMessages();

  if (!report.installed) {
    return (
      <div className="max-w-text px-6 py-5">
        <p className="font-semibold">{text.notInstalled}</p>
        <p className="mt-1 text-ink-soft">{text.notInstalledHelp(TOOL_NAMES[report.tool])}</p>
      </div>
    );
  }

  return (
    <>
      {report.configError && (
        <div role="alert" className="border-b border-line bg-warn-soft px-6 py-3 text-warn">
          <p className="font-semibold">{text.configError(report.configError.file)}</p>
          <p className="mt-1 text-small whitespace-pre-wrap">{report.configError.message}</p>
        </div>
      )}
      {report.tool === "claude-code" && (
        <p className="border-b border-line px-6 py-2 text-small text-ink-soft">
          {text.claudeProjectNote}
        </p>
      )}
      {report.skills.length === 0 ? (
        <p className="px-6 py-5 text-ink-soft">{text.empty}</p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {report.skills.map((skill) => (
            <SkillRow key={skill.id} skill={skill} />
          ))}
        </ul>
      )}
    </>
  );
}
