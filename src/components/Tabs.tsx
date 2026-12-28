import type { KeyboardEvent } from "react";
import type { ToolReport } from "../api";
import { useMessages } from "../i18n";
import { countSkills, type Entry, toolEntries, TOOL_NAMES, type View } from "../tools";
import { MARK } from "./Rows";

interface Props {
  tools: ToolReport[];
  /** The skills of all tools, not filtered. */
  groups: Entry[];
  selected: View;
  onSelect: (view: View) => void;
}

/** A tab list with counts. Arrow keys, Home and End move between the tabs. */
export function Tabs({ tools, groups, selected, onSelect }: Props) {
  const text = useMessages();
  const counted = (entries: Entry[], reports: ToolReport[]) => {
    const { on, total } = countSkills(entries, reports);
    return on === null ? text.total(total) : text.onOf(on, total);
  };
  const tabs: { view: View; label: string; note?: string }[] = [
    { view: "all", label: text.all, note: counted(groups, tools) },
    ...tools.map((report) => ({
      view: report.tool,
      label: TOOL_NAMES[report.tool],
      note: report.installed ? counted(toolEntries(report), [report]) : text.notInstalled,
    })),
    { view: "settings", label: text.settings },
  ];

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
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

  return (
    <div
      role="tablist"
      aria-label={text.views}
      aria-orientation="vertical"
      onKeyDown={move}
      className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-2.5 max-wide:flex-row max-wide:pb-0"
    >
      {tabs.map(({ view, label, note }) => {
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
            className={`flex flex-col justify-center rounded-control border px-3 py-1.75 text-left max-wide:px-2.5 max-wide:py-1 ${
              view === "settings" ? "mt-3 max-wide:mt-0 max-wide:ml-auto" : ""
            } ${active ? `border-line bg-page text-on ${MARK}` : "border-transparent hover:bg-hover"}`}
          >
            <span id={`${tabId(view)}-name`} className="font-semibold">
              {label}
            </span>
            {note && (
              <span id={`${tabId(view)}-note`} className="text-note text-soft">
                {note}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const PANEL_ID = "panel";
export const tabId = (view: View) => `tab-${view}`;
