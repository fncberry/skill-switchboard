import type { ToolReport } from "../api";
import { useMessages } from "../i18n";
import { canChange, TOOL_NAMES } from "../tools";
import { ConfigErrorNotice } from "./ConfigErrorNotice";
import { SkillRow } from "./SkillRow";

interface Props {
  report: ToolReport;
  onlyChangeable: boolean;
}

/** Everything below the top bar for one tool. */
export function ToolPanel({ report, onlyChangeable }: Props) {
  const text = useMessages();
  const skills = onlyChangeable ? report.skills.filter(canChange) : report.skills;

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
      {report.configError && <ConfigErrorNotice tool={report.tool} error={report.configError} />}
      {report.tool === "claude-code" && (
        <p className="border-b border-line px-6 py-2 text-small text-ink-soft">
          {text.claudeProjectNote}
        </p>
      )}
      {skills.length === 0 ? (
        <p className="px-6 py-5 text-ink-soft">
          {report.skills.length === 0 ? text.empty : text.noneChangeable}
        </p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {skills.map((skill) => (
            <SkillRow key={skill.id} skill={skill} />
          ))}
        </ul>
      )}
    </>
  );
}
