import { useId } from "react";
import type { Skill, SkillState, ToolId, ToolReport } from "../api";
import { type Messages, useMessages } from "../i18n";
import { type Entry, isOn, type Pending, shownState, TOOL_NAMES } from "../tools";
import { DRAWINGS, LINES } from "./ViewIcon";

interface Props {
  entry: Entry;
  tools: ToolReport[];
  pending: Pending;
}

/**
 * At the end of a line in the tab for all tools: where the skill is, and whether it is on
 * there. Every tool has its own column. It is empty if the tool does not have the skill.
 */
export function ToolStates({ entry, tools, pending }: Props) {
  const text = useMessages();
  return (
    <span className="flex shrink-0 gap-0.75">
      {tools.map(({ tool }) => {
        const skills = entry.byTool[tool];
        if (!skills) return <span key={tool} className="w-5.5" />;
        const { state, words } = stateOf(text, skills, pending);
        const label = `${TOOL_NAMES[tool]}: ${words}`;
        return (
          // The title is for the mouse, the label for a screen reader.
          <span key={tool} role="img" aria-label={label} title={label}>
            <Tile tool={tool} state={state} />
          </span>
        );
      })}
    </span>
  );
}

/** A tool can have the skill in several places, and it can be on in only some of them. */
function stateOf(text: Messages, skills: Skill[], pending: Pending) {
  const states = skills.map((skill) => shownState(skill, pending));
  const on = states.filter((state) => isOn({ state })).length;
  const others = states.find((state) => state !== "off") ?? "off";
  const state: SkillState =
    on === 0 ? others : states.every((state) => state === "on") ? "on" : "partial";
  return { state, words: on > 0 && on < states.length ? text.count(on, states.length) : text.state[state] };
}

/**
 * Every state has its own shape, so that color is never the only sign. They look like the
 * switches: filled is on, an outline is partly on. What is off has nothing around it.
 */
function Tile({ tool, state }: { tool: ToolId; state: SkillState }) {
  const gap = useId();
  const crossedOut = state === "not-loaded";
  return (
    <svg
      viewBox="0 0 24 24"
      {...LINES}
      aria-hidden="true"
      className={`size-5.5 ${isOn({ state }) ? "text-on" : "text-off"}`}
    >
      {state === "on" && <rect x="1" y="1" width="22" height="22" rx="6" fill="currentColor" stroke="none" />}
      {(state === "partial" || state === "unknown") && (
        <rect
          x="1.75"
          y="1.75"
          width="20.5"
          height="20.5"
          rx="5.5"
          strokeWidth="1.5"
          strokeDasharray={state === "unknown" ? "2.2 3.1" : undefined}
        />
      )}
      {crossedOut && (
        <>
          <mask id={gap} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <path d="M0 0h24v24H0Z" fill="#fff" stroke="none" />
            <path d="M3 21 21 3" stroke="#000" strokeWidth="5" />
          </mask>
          <path d="M4 20 20 4" strokeWidth="1.6" />
        </>
      )}
      {/* The mask is for the whole square, so it may not get smaller with the drawing. */}
      <g mask={crossedOut ? `url(#${gap})` : undefined}>
        <g
          transform="translate(4 4) scale(.8)"
          strokeWidth="1.75"
          className={state === "on" ? "text-on-ink" : ""}
        >
          {DRAWINGS[tool]}
        </g>
      </g>
    </svg>
  );
}
