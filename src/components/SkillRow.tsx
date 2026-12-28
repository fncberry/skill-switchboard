import { useId, useState } from "react";
import type { Skill, SkillState } from "../api";
import { useMessages } from "../i18n";
import { canChange, isOn } from "../tools";
import { LockTip } from "./LockTip";
import { Switch } from "./Switch";

interface Props {
  skill: Skill;
  /** What it is being switched to, until that is saved. */
  pending: boolean | undefined;
  /** ID of the element that says why nothing can be switched, if so. */
  lockedBy: string | null;
  onChange: (on: boolean) => void;
}

/** One skill. Clicking the text shows the whole description and the folders. */
export function SkillRow({ skill, pending, lockedBy, onChange }: Props) {
  const text = useMessages();
  const [open, setOpen] = useState(false);
  const nameId = useId();
  const detailsId = useId();
  const on = pending ?? isOn(skill);
  const dimmed = canChange(skill) ? !on : ["off", "not-loaded"].includes(skill.state);

  return (
    <li className={`flex items-start gap-4 px-6 ${dimmed ? "text-ink-off" : ""}`}>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen(!open)}
          className="block w-full py-3 text-left"
        >
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span id={nameId} className="font-semibold">
              {skill.name}
            </span>
            <span
              className={`rounded-control border border-line px-1.5 text-small ${dimmed ? "" : "text-ink-soft"}`}
            >
              {text.source[skill.source]}
              {skill.plugin && ` · ${skill.plugin}`}
            </span>
          </span>
          {skill.description && (
            <span
              className={`mt-0.5 max-w-text text-small ${dimmed ? "" : "text-ink-soft"} ${
                open ? "block" : "line-clamp-2"
              }`}
            >
              {skill.description}
            </span>
          )}
          {skill.problem && (
            <span className="mt-0.5 block text-small text-warn">{text.problem[skill.problem]}</span>
          )}
          {skill.locations.length > 1 && (
            <span className={`mt-0.5 block text-small ${dimmed ? "" : "text-ink-soft"}`}>
              {text.sameName(skill.locations.length)}
            </span>
          )}
        </button>

        <dl
          id={detailsId}
          hidden={!open}
          className="mb-3 grid max-w-text grid-cols-[auto_1fr] gap-x-3 text-small"
        >
          <dt className="text-ink-soft">{text.folder}</dt>
          <dd className="select-text">
            {skill.locations.map((location) => (
              <span key={location} className="block">
                {location}
              </span>
            ))}
          </dd>
        </dl>
      </div>

      {/* Both columns keep their width, so states and locks line up in every row. */}
      <div
        data-state-column
        className="flex w-state shrink-0 items-center gap-2 py-3 whitespace-nowrap"
      >
        {canChange(skill) ? (
          <>
            <Switch
              on={on}
              labelledBy={nameId}
              lockedBy={lockedBy}
              // A second click has to wait until the first one is saved.
              onChange={(next) => pending === undefined && onChange(next)}
            />
            {skill.state === "partial" && on && (
              <span className="text-ink-soft">{text.state.partial}</span>
            )}
          </>
        ) : (
          <>
            <StateLamp state={skill.state} />
            <span className={skill.state === "on" ? "" : "text-ink-soft"}>
              {text.state[skill.state]}
            </span>
          </>
        )}
      </div>
      <div className="w-lock shrink-0 py-3">
        {skill.readOnly && (
          <LockTip reason={text.readOnlyReason[skill.readOnly](skill.plugin ?? "")} />
        )}
      </div>
    </li>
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
