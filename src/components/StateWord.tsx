import type { SkillState } from "../api";
import { useMessages } from "../i18n";
import { isOn } from "../tools";
import { Icon } from "./Icon";

/** The state of a skill that cannot be switched. */
export function StateWord({ state }: { state: SkillState }) {
  const text = useMessages();
  return (
    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-soft">
      <Lamp state={state} />
      {text.state[state]}
    </span>
  );
}

/** Marks a line of the list. The page next to it says "read-only" in words, and why. */
export function Lock() {
  const text = useMessages();
  return (
    <>
      <Icon name="lock" className="size-3" />
      <span className="sr-only">{text.readOnly}</span>
    </>
  );
}

/** The same on a page, where there is room to say it. */
export function ReadOnlyState({ state }: { state: SkillState }) {
  const text = useMessages();
  return (
    <div className="flex flex-wrap justify-end gap-x-3 text-soft">
      <StateWord state={state} />
      <span className="flex items-center gap-1 text-small whitespace-nowrap">
        <Icon name="lock" className="size-3" />
        {text.readOnly}
      </span>
    </div>
  );
}

/** Every state has its own shape, so that color is never the only sign. */
function Lamp({ state }: { state: SkillState }) {
  return (
    <svg
      viewBox="0 0 12 12"
      className={`size-3 ${isOn({ state }) ? "text-on" : ""}`}
      aria-hidden="true"
    >
      <circle
        cx="6"
        cy="6"
        r="4.7"
        fill={state === "on" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray={state === "unknown" ? "2.2 2" : undefined}
      />
      {state === "partial" && <path d="M6 1.3a4.7 4.7 0 0 0 0 9.4z" fill="currentColor" />}
      {state === "not-loaded" && <path d="m3 9 6-6" stroke="currentColor" strokeWidth="1.4" />}
    </svg>
  );
}
