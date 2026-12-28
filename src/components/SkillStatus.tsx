import type { Skill, SkillState } from "../api";
import { useMessages } from "../i18n";
import { canChange, isOn } from "../tools";
import { Switch } from "./Switch";

interface Props {
  skill: Skill;
  /** What it is being switched to, until that is saved. */
  pending: boolean | undefined;
  /** IDs of the elements that name the switch. */
  labelledBy: string;
  onChange: (on: boolean) => void;
}

/** A switch, or the state in words when the skill cannot be switched. */
export function SkillStatus({ skill, pending, labelledBy, onChange }: Props) {
  const text = useMessages();
  if (!canChange(skill)) {
    return (
      <>
        <StateLamp state={skill.state} />
        <span className={skill.state === "on" ? "" : "text-ink-soft"}>
          {text.state[skill.state]}
        </span>
      </>
    );
  }
  const on = pending ?? isOn(skill);
  return (
    <>
      <Switch
        on={on}
        labelledBy={labelledBy}
        // A second click has to wait until the first one is saved.
        onChange={(next) => pending === undefined && onChange(next)}
      />
      {skill.state === "partial" && on && (
        <span className="text-ink-soft">{text.state.partial}</span>
      )}
    </>
  );
}

/** Filled when on, half filled when partly on, an empty ring otherwise. */
function StateLamp({ state }: { state: SkillState }) {
  return (
    <svg viewBox="0 0 12 12" className="size-3 shrink-0 text-accent" aria-hidden="true">
      <circle
        cx="6"
        cy="6"
        r="5"
        stroke="currentColor"
        strokeWidth="1.5"
        fill={state === "on" ? "currentColor" : "none"}
        className={state === "on" || state === "partial" ? "" : "text-ink-off"}
        strokeDasharray={state === "unknown" ? "2 2" : undefined}
      />
      {state === "partial" && <path d="M6 1a5 5 0 0 0 0 10z" fill="currentColor" />}
    </svg>
  );
}
