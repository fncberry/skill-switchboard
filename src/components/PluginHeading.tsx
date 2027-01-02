import { useId } from "react";
import { type Messages, useMessages } from "../i18n";
import { canChange, isOn, type Pending, type PluginLine, shownState } from "../tools";
import { Icon } from "./Icon";
import { MARK } from "./Rows";
import { Lock, StateWord } from "./StateWord";
import { Switch } from "./Switch";

/** Several hooks can be for the same event, which is then there several times. */
const withoutRepeats = (names: string[]) =>
  [...new Set(names)].map((name) => {
    const count = names.filter((other) => other === name).length;
    return count > 1 ? `${name} (${count})` : name;
  });

/** Everything that goes on and off with a plugin, without the kinds it has none of. */
export function partsOf(text: Messages, { skills, plugin }: PluginLine) {
  const names = { skills: skills.map(({ name }) => name), ...plugin.parts };
  return (Object.keys(names) as (keyof typeof names)[])
    .filter((part) => names[part].length > 0)
    .map((part) => ({
      count: text.partCount[part](names[part].length),
      names: withoutRepeats(names[part]),
    }));
}

interface Props {
  line: PluginLine;
  /** Only in the tab for all tools, which can each have a plugin with this name. */
  tool: string | undefined;
  current: boolean;
  onSelect: () => void;
  /** Undefined when there is nothing to fold. */
  open: boolean | undefined;
  /** During a search everything is open. */
  locked: boolean;
  onFold: (from: HTMLElement) => void;
  pending: Pending;
  onChange: (on: boolean) => void;
}

/**
 * The heading of a plugin: unlike the other ones it can be selected and switched.
 * It is always two lines high, so that no change moves the lines below.
 */
export function PluginHeading(props: Props) {
  const { line, tool, current, onSelect, open, locked, onFold, pending, onChange } = props;
  const text = useMessages();
  const id = useId();
  const { plugin } = line;
  const state = shownState(plugin, pending);
  const parts = partsOf(text, line).map(({ count }) => count);
  // For a screen reader, the tool on the second line is a part of the name. A hidden copy
  // of it next to a long name would stick out of the list, because "truncate" cannot cut it.
  const name = tool ? `${id}-name ${id}-tool` : `${id}-name`;

  return (
    <div
      className={`relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center rounded-control pb-1 pr-2 ${
        current ? `bg-pick ${MARK}` : "hover:bg-hover"
      }`}
    >
      {open === undefined ? (
        <span />
      ) : (
        <button
          type="button"
          data-step
          aria-expanded={open}
          aria-disabled={locked}
          aria-labelledby={`${name} ${id}-fold`}
          onClick={({ currentTarget }) => !locked && onFold(currentTarget)}
          className="z-1 grid h-8 place-items-center rounded-control text-on"
        >
          <Icon name="chevron" className={`size-4 ${open ? "" : "-rotate-90"}`} />
          <span id={`${id}-fold`} className="sr-only">
            {text.skillsInside}
          </span>
        </button>
      )}
      <h2 className="col-start-2 flex min-w-0 items-center gap-1.5 text-small text-on">
        {plugin.pinned && (
          <>
            <Icon name="pin" className="size-3" />
            <span id={`${id}-pinned`} className="sr-only">
              {text.category.pinned}
            </span>
          </>
        )}
        <button
          type="button"
          data-step="line"
          aria-labelledby={name}
          aria-current={current || undefined}
          aria-describedby={plugin.pinned ? `${id}-pinned ${id}-parts` : `${id}-parts`}
          tabIndex={current ? 0 : -1}
          onClick={onSelect}
          // Reaches over the whole heading, except for its other two buttons. So does the
          // outline when it has the focus. Around the name it would cut through the second line.
          className="min-w-0 truncate py-1.5 text-left font-semibold outline-none after:absolute after:inset-0 after:rounded-control focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-on"
        >
          <span id={`${id}-name`}>{text.category.plugin(line.title)}</span>
        </button>
      </h2>
      <div className="z-1 pl-2">
        {canChange(plugin) ? (
          <Switch
            state={state}
            labelledBy={name}
            describedBy={`${id}-parts`}
            tabIndex={current ? 0 : -1}
            // A second click has to wait until the first one is saved.
            onChange={(on) => pending[plugin.id] === undefined && onChange(on)}
          />
        ) : (
          <span className="flex h-8 items-center gap-1.5 text-note text-soft">
            <StateWord state={state} />
            <Lock />
          </span>
        )}
      </div>
      <p className="col-span-2 col-start-2 -mt-1 truncate text-note text-soft">
        {tool && (
          <>
            <span id={`${id}-tool`}>{tool}</span> ·{" "}
          </>
        )}
        <span id={`${id}-parts`}>
          {isOn({ state }) && plugin.missing.length > 0 && (
            <span className="text-bad">{text.notLoaded} · </span>
          )}
          {parts.length > 0 ? parts.join(" · ") : text.noParts}
        </span>
      </p>
    </div>
  );
}
