import { useId } from "react";
import type { Skill } from "../api";
import { useMessages } from "../i18n";
import { canChange, isOn } from "../tools";
import { LockTip } from "./LockTip";
import { SkillStatus } from "./SkillStatus";
import { SkillSummary, sourceLabel } from "./SkillSummary";

interface Props {
  skill: Skill;
  /** What it is being switched to, until that is saved. */
  pending: boolean | undefined;
  onChange: (on: boolean) => void;
}

/** One skill of one tool. */
export function SkillRow({ skill, pending, onChange }: Props) {
  const text = useMessages();
  const titleId = useId();
  const dimmed = canChange(skill)
    ? !(pending ?? isOn(skill))
    : ["off", "not-loaded"].includes(skill.state);
  const places = skill.locations.length;

  return (
    <li data-row className={`flex items-start gap-4 px-6 ${dimmed ? "text-ink-off" : ""}`}>
      <div className="min-w-0 flex-1">
        <SkillSummary
          titleId={titleId}
          title={skill.name}
          badge={sourceLabel(text, skill)}
          skills={[skill]}
          notes={places > 1 ? [text.sameName(places)] : []}
          dimmed={dimmed}
          folders={[{ label: text.folder, skills: [skill] }]}
        />
      </div>

      {/* Both columns keep their width, so states and locks line up in every row. */}
      <div
        data-state-column
        className="flex w-state shrink-0 items-center gap-2 py-3 whitespace-nowrap"
      >
        <SkillStatus skill={skill} pending={pending} labelledBy={titleId} onChange={onChange} />
      </div>
      <div className="w-lock shrink-0 py-3">
        {skill.readOnly && (
          <LockTip reason={text.readOnlyReason[skill.readOnly](skill.plugin ?? "")} />
        )}
      </div>
    </li>
  );
}
