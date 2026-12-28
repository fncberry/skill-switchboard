import { useId } from "react";
import type { Skill, ToolReport } from "../api";
import { useMessages } from "../i18n";
import { isOn, type SkillGroup, TOOL_NAMES } from "../tools";
import { ConfigErrorNotice } from "./ConfigErrorNotice";
import { LockTip } from "./LockTip";
import { SkillStatus } from "./SkillStatus";
import { SkillSummary, sourceLabel } from "./SkillSummary";

interface Changes {
  /** Skills being switched right now, and to what. */
  pending: Record<string, boolean>;
  onChange: (report: ToolReport, skill: Skill, on: boolean) => void;
}

interface Props extends Changes {
  tools: ToolReport[];
  /** Already filtered. */
  groups: SkillGroup[];
  /** Said when there is no group. */
  empty: string;
}

const columnId = ({ tool }: ToolReport) => `column-${tool}`;

/** A table with one row for each folder name and one column for each tool. */
export function AllPanel({ tools, groups, empty, ...changes }: Props) {
  const text = useMessages();
  return (
    <>
      {tools.map(
        ({ tool, configError }) =>
          configError && <ConfigErrorNotice key={tool} tool={tool} error={configError} />,
      )}
      {/* Roles instead of <table>, because the cells wrap in a narrow window. */}
      <div role="table" aria-label={text.all}>
        <div role="rowgroup" className="sticky top-0 z-1 border-b border-line bg-surface">
          <Row>
            <div role="columnheader" className="min-w-40 flex-1 py-2 text-small text-ink-soft">
              {text.skill}
            </div>
            <Cells>
              {tools.map((report) => (
                <div
                  key={report.tool}
                  role="columnheader"
                  className="w-tool py-2 text-small text-ink-soft"
                >
                  <span id={columnId(report)}>{TOOL_NAMES[report.tool]}</span>
                  {!report.installed && <span className="block">{text.notInstalled}</span>}
                </div>
              ))}
            </Cells>
          </Row>
        </div>
        <div role="rowgroup" className="divide-y divide-line border-b border-line">
          {groups.map((group) => (
            <GroupRow key={group.key} group={group} tools={tools} {...changes} />
          ))}
        </div>
      </div>
      {groups.length === 0 && <p className="px-6 py-5 text-ink-soft">{empty}</p>}
    </>
  );
}

function GroupRow({ group, tools, ...changes }: { group: SkillGroup; tools: ToolReport[] } & Changes) {
  const text = useMessages();
  const titleId = useId();
  const dimmed = !group.skills.some((skill) => changes.pending[skill.id] ?? isOn(skill));
  const present = tools.filter(({ tool }) => group.byTool[tool]);

  return (
    <Row dimmed={dimmed}>
      <div role="rowheader" className="min-w-40 flex-1">
        <SkillSummary
          titleId={titleId}
          title={group.title}
          badge={group.differs ? text.differs : null}
          help={group.differs ? text.differsHelp : undefined}
          skills={group.skills}
          notes={present.flatMap(({ tool }) =>
            group.byTool[tool]!.filter(({ locations }) => locations.length > 1).map(
              ({ locations }) => `${TOOL_NAMES[tool]}: ${text.sameName(locations.length)}`,
            ),
          )}
          dimmed={dimmed}
          folders={present.map(({ tool }) => ({
            label: TOOL_NAMES[tool],
            skills: group.byTool[tool]!,
          }))}
        />
      </div>
      <Cells>
        {tools.map((report) => (
          <Cell
            key={report.tool}
            report={report}
            skills={group.byTool[report.tool] ?? []}
            labelledBy={`${titleId} ${columnId(report)}`}
            {...changes}
          />
        ))}
      </Cells>
    </Row>
  );
}

interface CellProps extends Changes {
  report: ToolReport;
  skills: Skill[];
  labelledBy: string;
}

function Cell({ report, skills, labelledBy, pending, onChange }: CellProps) {
  const text = useMessages();
  const id = useId();
  const sources = skills.map((skill) => sourceLabel(text, skill));
  // Two skills from the same source can only be told apart by their folder.
  const labels =
    new Set(sources).size === sources.length ? sources : skills.map(({ locations }) => locations[0]);

  return (
    <div role="cell" className="flex w-tool flex-col gap-2 py-3 text-small">
      {skills.length === 0 && (
        <span className="text-ink-off">
          <span aria-hidden="true">-</span>
          <span className="sr-only">{text.notInTool}</span>
        </span>
      )}
      {skills.map((skill, index) => {
        const labelId = `${id}-${index}`;
        return (
          <div key={skill.id} className="flex flex-wrap items-center gap-x-2">
            {skills.length > 1 && (
              <span id={labelId} className="w-full text-ink-soft">
                {labels[index]}
              </span>
            )}
            <SkillStatus
              skill={skill}
              pending={pending[skill.id]}
              labelledBy={skills.length > 1 ? `${labelledBy} ${labelId}` : labelledBy}
              onChange={(on) => onChange(report, skill, on)}
            />
            {skill.readOnly && (
              <LockTip reason={text.readOnlyReason[skill.readOnly](skill.plugin ?? "")} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Row({ dimmed = false, children }: { dimmed?: boolean; children: React.ReactNode }) {
  return (
    <div
      role="row"
      data-row
      className={`flex flex-wrap items-start gap-x-4 px-6 ${dimmed ? "text-ink-off" : ""}`}
    >
      {children}
    </div>
  );
}

/** Stays in one piece, so the columns line up even when it wraps below the name. */
function Cells({ children }: { children: React.ReactNode }) {
  return (
    <div role="presentation" data-state-column className="ml-auto flex gap-x-2">
      {children}
    </div>
  );
}
