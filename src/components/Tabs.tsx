import type { KeyboardEvent, ReactNode } from "react";
import type { Overview, ToolReport } from "../api";
import { useMessages } from "../i18n";
import { countSkills, type Entry, toolEntries, TOOL_NAMES, type View } from "../tools";
import { MARK } from "./Rows";
import { ListIcon, ViewIcon } from "./ViewIcon";

interface Props {
  tools: ToolReport[];
  /** The skills of all tools, not filtered. */
  groups: Entry[];
  presets: Overview["presets"];
  selected: View;
  onSelect: (view: View) => void;
  /** Lies above the settings, which are at the very bottom. */
  children: ReactNode;
}

/**
 * The column on the left: tabs with counts, and the one for the settings at the
 * bottom. Arrow keys, Home and End move between all of them.
 */
export function Tabs({ tools, groups, presets, selected, onSelect, children }: Props) {
  const text = useMessages();
  const counted = (entries: Entry[], reports: ToolReport[]) => {
    const { on, total } = countSkills(entries, reports);
    if (on === null) return { note: text.total(total) };
    return { note: text.onOf(on, total), widest: text.onOf(total, total) };
  };
  const tabs: { view: View; label: string; note?: string; widest?: string }[] = [
    { view: "all", label: text.all, ...counted(groups, tools) },
    ...tools.map((report) => ({
      view: report.tool,
      label: TOOL_NAMES[report.tool],
      ...(report.installed ? counted(toolEntries(report), [report]) : { note: text.notInstalled }),
    })),
    {
      view: "presets",
      label: text.presets,
      note: presets.error ? text.presetsUnreadable : text.presetCount(presets.list.length),
    },
    { view: "settings", label: text.settings },
  ];

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    // What lies between the tabs can have the focus, too.
    if (!(event.target as HTMLElement).matches('[role="tab"]')) return;
    const current = tabs.findIndex(({ view }) => view === selected);
    const last = tabs.length - 1;
    const next = current === last ? 0 : current + 1;
    const before = current === 0 ? last : current - 1;
    // Left and right as well, because the tabs lie side by side in a narrow window.
    const to = {
      ArrowDown: next,
      ArrowRight: next,
      ArrowUp: before,
      ArrowLeft: before,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onSelect(tabs[to].view);
    document.getElementById(tabId(tabs[to].view))?.focus();
  };

  const buttons = tabs.map(({ view, label, note, widest }) => {
    const active = view === selected;
    return (
      <button
        key={view}
        type="button"
        role="tab"
        id={tabId(view)}
        aria-selected={active}
        aria-controls={PANEL_ID}
        aria-labelledby={`${tabId(view)}-name`}
        aria-describedby={note ? `${tabId(view)}-note` : undefined}
        tabIndex={active ? 0 : -1}
        onClick={() => onSelect(view)}
        className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 rounded-control border px-3 py-1.75 text-left max-wide:gap-x-1.5 max-wide:px-2 max-wide:py-1 ${
          active ? `border-line bg-page text-on ${MARK}` : "border-transparent hover:bg-hover"
        }`}
      >
        {/* In a narrow window the count goes below the icon, too. There is no room beside it. */}
        <ViewIcon view={view} className="row-span-2 size-5 max-wide:row-span-1 max-wide:size-4" />
        <span id={`${tabId(view)}-name`} className="font-semibold">
          {label}
        </span>
        {note && (
          <span className="col-start-2 flex items-center gap-1 text-note text-soft max-wide:col-span-2 max-wide:col-start-1 max-wide:gap-0.5">
            <ListIcon view={view} className="size-3.5 shrink-0 max-wide:size-3" />
            <span
              id={`${tabId(view)}-note`}
              // As wide as it can get, so that a switch does not move the tabs next to it.
              data-widest={widest}
              className="tabular-nums after:invisible after:block after:h-0 after:overflow-hidden after:content-[attr(data-widest)]"
            >
              {note}
            </span>
          </span>
        )}
      </button>
    );
  });

  return (
    <div
      onKeyDown={move}
      className="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 max-wide:grid max-wide:grid-cols-[minmax(0,1fr)_auto] max-wide:gap-y-2"
    >
      <div
        role="tablist"
        aria-label={text.views}
        aria-orientation="vertical"
        // It lies somewhere else, but it is one of these tabs.
        aria-owns={tabId("settings")}
        // The padding is room for the outline of what has the focus.
        className="-m-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1 max-wide:flex-row"
      >
        {buttons.slice(0, -1)}
      </div>
      <div className="shrink-0 max-wide:order-last max-wide:col-span-full">{children}</div>
      {buttons.slice(-1)}
    </div>
  );
}

export const PANEL_ID = "panel";
export const tabId = (view: View) => `tab-${view}`;
