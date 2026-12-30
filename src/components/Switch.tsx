import { type ReactNode, useId, useState } from "react";
import type { SkillState } from "../api";
import { useMessages } from "../i18n";
import { isOn } from "../tools";

interface Props {
  state: SkillState;
  /** IDs of the elements that name the switch. */
  labelledBy: string;
  /** IDs of what else to know before using it. */
  describedBy?: string;
  tabIndex?: number;
  onChange: (on: boolean) => void;
}

/** The small switch at the end of a line. */
export function Switch(props: Props) {
  const text = useMessages();
  const { state } = props;
  const look = {
    on: "justify-end border-on bg-on *:bg-on-ink",
    partial: "justify-end border-on *:bg-on",
  }[state as string];
  return (
    <Base {...props} className="flex h-8 shrink-0 items-center gap-2 text-note text-soft">
      {(wordId) => (
        <>
          {/* Wide enough for "partly on", so that the name next to it does not wrap anew. */}
          <span id={wordId} className="min-w-13 text-right whitespace-nowrap">
            {text.state[state]}
          </span>
          <span
            className={`flex h-4.5 w-8 items-center rounded-switch border px-0.75 ${look ?? "border-edge *:bg-edge"}`}
          >
            <span className="size-2.75 rounded-switch" />
          </span>
        </>
      )}
    </Base>
  );
}

/** The large switch with both words, on the page of a skill. */
export function WordSwitch(props: Props) {
  const text = useMessages();
  const { state } = props;
  // It keeps the room for "partly on" when it is switched, so that it does not move away.
  const [wide, setWide] = useState(false);
  if (state === "partial" && !wide) setWide(true);
  const word = "rounded-small px-3 py-1 text-center";
  return (
    <Base
      {...props}
      className="flex shrink-0 rounded-control border border-edge bg-list p-0.5 text-small whitespace-nowrap text-soft"
    >
      {(wordId) => (
        <>
          <span
            className={`${word} min-w-14 ${isOn({ state }) ? "" : "bg-page font-semibold text-ink outline-1 outline-edge"}`}
          >
            {text.state.off}
          </span>
          <span
            id={wordId}
            className={`${word} ${wide ? "min-w-20" : "min-w-14"} ${
              state === "on"
                ? "bg-on font-semibold text-on-ink forced-color-adjust-none"
                : state === "partial"
                  ? "bg-page font-semibold text-on outline-2 -outline-offset-2 outline-on"
                  : ""
            }`}
          >
            {state === "partial" ? text.state.partial : text.state.on}
          </span>
        </>
      )}
    </Base>
  );
}

function Base({
  state,
  labelledBy,
  describedBy,
  tabIndex,
  onChange,
  className,
  children,
}: Props & { className: string; children: (wordId: string) => ReactNode }) {
  const wordId = useId();
  const on = isOn({ state });
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      // "On" would not be the whole truth.
      aria-describedby={state === "partial" ? wordId : describedBy}
      tabIndex={tabIndex}
      onClick={() => onChange(!on)}
      className={className}
    >
      {children(wordId)}
    </button>
  );
}
