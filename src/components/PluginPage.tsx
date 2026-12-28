import { useId } from "react";
import { useMessages } from "../i18n";
import { canChange, isOn, type Pending, type PluginLine, shownState, TOOL_NAMES } from "../tools";
import { PinButton } from "./PinButton";
import { partsOf } from "./PluginHeading";
import { ReadOnlyState } from "./StateWord";
import { WordSwitch } from "./Switch";

interface Props {
  line: PluginLine;
  pending: Pending;
  onChange: (on: boolean) => void;
  onPin: (on: boolean) => void;
}

/** Everything about one plugin, and what goes off with it. */
export function PluginPage({ line, pending, onChange, onPin }: Props) {
  const text = useMessages();
  const id = useId();
  const { title, plugin, report } = line;
  const state = shownState(plugin, pending);
  const parts = partsOf(text, line);

  return (
    <article className="max-w-text">
      <div className="flex items-start justify-between gap-4">
        <h2 id={`${id}-title`} className="text-title font-semibold select-text">
          {title}
        </h2>
        <PinButton pinned={plugin.pinned} onPin={onPin} />
      </div>
      <p className="mt-2 text-lead select-text">{plugin.description ?? text.noDescription}</p>

      <section
        aria-labelledby={`${id}-tool`}
        className="mt-5 border-t border-line py-3.5 text-small"
      >
        <div className="flex min-h-8.5 items-center justify-between gap-4 text-body">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 id={`${id}-tool`} className="text-lead font-semibold">
              {TOOL_NAMES[report.tool]}
            </h3>
            <span className="text-small text-soft">{text.source.plugin}</span>
          </div>
          {canChange(plugin) ? (
            <WordSwitch
              state={state}
              labelledBy={`${id}-title ${id}-tool`}
              describedBy={`${id}-parts`}
              // A second click has to wait until the first one is saved.
              onChange={(on) => pending[plugin.id] === undefined && onChange(on)}
            />
          ) : (
            <ReadOnlyState state={state} />
          )}
        </div>
        {plugin.readOnly && (
          <p className="mt-1 text-soft">
            {plugin.readOnly === "account"
              ? text.syncedPlugin
              : text.readOnlyReason[plugin.readOnly](title)}
          </p>
        )}
        {plugin.missing.length > 0 && (
          <p className={`mt-1 ${isOn({ state }) ? "text-bad" : "text-soft"}`}>
            {text.missing(plugin.missing.join(", "))}
          </p>
        )}
        {plugin.neededBy.length > 0 && (
          <p className="mt-1 text-soft">{text.neededBy(plugin.neededBy.join(", "))}</p>
        )}

        <div id={`${id}-parts`}>
          <h4 className="mt-4 font-semibold">{text.parts}</h4>
          {parts.length > 0 ? (
            <dl className="mt-1 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
              {parts.map(({ count, names }) => (
                <div key={count} className="contents">
                  <dt className="text-soft">{count}</dt>
                  <dd className="select-text">{names.join(", ")}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-1">{text.noParts}</p>
          )}
        </div>
        <p className="mt-2 text-soft">{text.otherParts}</p>
        <p className="mt-4 text-soft select-text">{plugin.location}</p>
      </section>
    </article>
  );
}
