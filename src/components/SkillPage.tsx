import { useId } from "react";
import type { Skill, ToolReport } from "../api";
import { type Messages, useMessages } from "../i18n";
import { canChange, type Entry, type Pending, shownState, TOOL_NAMES } from "../tools";
import { Icon } from "./Icon";
import { StateWord } from "./StateWord";
import { WordSwitch } from "./Switch";

interface Props {
  entry: Entry;
  tools: ToolReport[];
  /** The tool of the tab. Undefined in the tab for all tools. */
  report: ToolReport | undefined;
  pending: Pending;
  onChange: (report: ToolReport, skill: Skill, on: boolean) => void;
}

/** Everything about one skill, with a part for each tool that has it. */
export function SkillPage({ entry, tools, report, pending, onChange }: Props) {
  const text = useMessages();
  const titleId = useId();
  const { title, skills, byTool, differs } = entry;
  const description = skills.find((skill) => skill.description)?.description;
  const hasProblem = skills.some(({ problem }) => problem);
  const missing = report ? [] : tools.filter(({ tool }) => !byTool[tool]);

  return (
    <article className="max-w-text">
      <h2 id={titleId} className="text-title font-semibold select-text">
        {title}
      </h2>
      {differs ? (
        <p className="mt-2 text-lead text-soft">
          <strong className="font-semibold text-ink">{text.differs}.</strong> {text.differsHelp}
        </p>
      ) : (
        (description || !hasProblem) && (
          <p className="mt-2 text-lead select-text">{description ?? text.noDescription}</p>
        )
      )}

      <div className="mt-5 divide-y divide-line border-t border-line">
        {tools.flatMap((report) =>
          byTool[report.tool]?.map((skill, _, together) => (
            <ToolPart
              key={skill.id}
              titleId={titleId}
              tool={TOOL_NAMES[report.tool]}
              skill={skill}
              together={together}
              ownDescription={differs}
              pending={pending}
              onChange={(on) => onChange(report, skill, on)}
            />
          )),
        )}
        {missing.length > 0 && (
          <p className="py-3.5 text-small text-soft">
            {text.notIn(missing.map(({ tool }) => TOOL_NAMES[tool]))}
          </p>
        )}
      </div>
    </article>
  );
}

interface PartProps {
  titleId: string;
  tool: string;
  skill: Skill;
  /** All skills with this folder name in the same tool. */
  together: Skill[];
  /** The tools do not have the same description. */
  ownDescription: boolean;
  pending: Pending;
  onChange: (on: boolean) => void;
}

function ToolPart(props: PartProps) {
  const { titleId, tool, skill, together, ownDescription, pending, onChange } = props;
  const text = useMessages();
  const id = useId();
  const source = sourceLabel(text, skill);
  // Tells a switch from the other one of the same tool. Two skills from the same
  // source only differ in their folder.
  const sourceIsEnough =
    together.filter((other) => sourceLabel(text, other) === source).length === 1;
  const label = [titleId, `${id}-tool`];
  if (together.length > 1) label.push(sourceIsEnough ? `${id}-source` : `${id}-folder`);

  return (
    <section aria-labelledby={`${id}-tool`} className="py-3.5 text-small">
      <div className="flex min-h-8.5 items-center justify-between gap-4 text-body">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 id={`${id}-tool`} className="text-lead font-semibold">
            {tool}
          </h3>
          <span id={`${id}-source`} className="text-small text-soft">
            {source}
          </span>
        </div>
        {canChange(skill) ? (
          <WordSwitch
            state={shownState(skill, pending)}
            labelledBy={label.join(" ")}
            // A second click has to wait until the first one is saved.
            onChange={(on) => pending[skill.id] === undefined && onChange(on)}
          />
        ) : (
          <div className="flex flex-wrap justify-end gap-x-3 text-soft">
            <StateWord state={skill.state} />
            <span className="flex items-center gap-1 text-small whitespace-nowrap">
              <Icon name="lock" className="size-3" />
              {text.readOnly}
            </span>
          </div>
        )}
      </div>
      {ownDescription && (
        <p className="mt-1 text-body select-text">{skill.description ?? text.noDescription}</p>
      )}
      {skill.problem && <p className="mt-1 text-bad">{text.problem[skill.problem]}</p>}
      {skill.readOnly && (
        <p className="mt-1 text-soft">{text.readOnlyReason[skill.readOnly](skill.plugin ?? "")}</p>
      )}
      {skill.locations.length > 1 && (
        <p className="mt-1 text-soft">{text.sameName(skill.locations.length)}</p>
      )}
      <p id={`${id}-folder`} className="mt-1 text-soft select-text">
        {skill.locations.map((location) => (
          <span key={location} className="block">
            {location}
          </span>
        ))}
      </p>
    </section>
  );
}

/** Where a skill came from, such as "Plugin · tools". */
const sourceLabel = (text: Messages, { source, plugin }: Skill) =>
  [text.source[source], plugin].filter(Boolean).join(" · ");
