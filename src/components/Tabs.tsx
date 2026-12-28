import type { KeyboardEvent } from "react";
import type { ToolReport } from "../api";
import { useMessages } from "../i18n";
import { TOOL_NAMES, type View } from "../tools";

interface Props {
  tools: ToolReport[];
  selected: View;
  onSelect: (view: View) => void;
}

/** A vertical tab list. Arrow keys, Home and End move between the tabs. */
export function Tabs({ tools, selected, onSelect }: Props) {
  const text = useMessages();
  const tabs: { view: View; label: string; note?: string }[] = [
    { view: "all", label: text.all },
    ...tools.map(({ tool, installed }) => ({
      view: tool,
      label: TOOL_NAMES[tool],
      note: installed ? undefined : text.notInstalled,
    })),
    { view: "settings", label: text.settings },
  ];

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = tabs.findIndex(({ view }) => view === selected);
    const last = tabs.length - 1;
    const next = {
      ArrowDown: current === last ? 0 : current + 1,
      ArrowUp: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(tabs[next].view);
    document.getElementById(tabId(tabs[next].view))?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={text.views}
      aria-orientation="vertical"
      onKeyDown={move}
      className="flex w-side shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-side p-3"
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
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(view)}
            className={`rounded-control px-3 py-2 text-left ${view === "settings" ? "mt-auto" : ""} ${
              active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-hover"
            }`}
          >
            {label}
            {note && <span className="block text-small font-normal text-ink-soft">{note}</span>}
          </button>
        );
      })}
    </div>
  );
}

export const PANEL_ID = "panel";
export const tabId = (view: View) => `tab-${view}`;
