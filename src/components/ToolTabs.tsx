import type { KeyboardEvent } from "react";
import type { ToolId, ToolReport } from "../api";
import { useMessages } from "../i18n";
import { TOOL_NAMES } from "../tools";

interface Props {
  tools: ToolReport[];
  selected: ToolId;
  onSelect: (tool: ToolId) => void;
}

/** A vertical tab list. Arrow keys, Home and End move between the tabs. */
export function ToolTabs({ tools, selected, onSelect }: Props) {
  const text = useMessages();

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = tools.findIndex(({ tool }) => tool === selected);
    const last = tools.length - 1;
    const next = {
      ArrowDown: current === last ? 0 : current + 1,
      ArrowUp: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(tools[next].tool);
    document.getElementById(tabId(tools[next].tool))?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={text.tools}
      aria-orientation="vertical"
      onKeyDown={move}
      className="flex w-side shrink-0 flex-col gap-1 border-r border-line bg-side p-3"
    >
      {tools.map(({ tool, installed }) => {
        const active = tool === selected;
        return (
          <button
            key={tool}
            type="button"
            role="tab"
            id={tabId(tool)}
            aria-selected={active}
            aria-controls={PANEL_ID}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(tool)}
            className={`rounded-control px-3 py-2 text-left ${
              active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-hover"
            }`}
          >
            {TOOL_NAMES[tool]}
            {!installed && (
              <span className="block text-small font-normal text-ink-soft">
                {text.notInstalled}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const PANEL_ID = "tool-panel";
export const tabId = (tool: ToolId) => `tab-${tool}`;
