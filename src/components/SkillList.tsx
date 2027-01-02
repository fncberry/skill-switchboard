import { type MouseEvent, useId, useLayoutEffect, useRef } from "react";
import type { ToolReport } from "../api";
import { type Messages, sourceLabel, useMessages } from "../i18n";
import {
  canChange,
  type Category,
  type countSkills,
  type Entry,
  type Filter,
  isPinned,
  type Line,
  type Pending,
  shownState,
  type Switchable,
  TOOL_NAMES,
} from "../tools";
import { Icon } from "./Icon";
import { PluginHeading } from "./PluginHeading";
import { Row, Rows } from "./Rows";
import { Lock, StateWord } from "./StateWord";
import { Switch } from "./Switch";
import { ToolStates } from "./ToolStates";

interface Props {
  title: string;
  tools: ToolReport[];
  /** The tool this list is about. Undefined for the list of all tools. */
  report: ToolReport | undefined;
  count: ReturnType<typeof countSkills>;
  /** Already filtered. */
  categories: Category[];
  /** Said when there is nothing to list. */
  empty: string;
  selected: Line | undefined;
  onSelect: (line: Line) => void;
  /** Keys of the categories that are not as they were at the start. */
  folded: ReadonlySet<string>;
  onFold: (key: string) => void;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  loading: boolean;
  onRefresh: () => void;
  pending: Pending;
  onChange: (report: ToolReport, item: Switchable, on: boolean) => void;
}

/** The column in the middle: search, counts, and the skills sorted by where they come from. */
export function SkillList(props: Props) {
  const { title, report, count, categories, empty, selected, filter, onFilter } = props;
  const text = useMessages();
  const searching = filter.search.trim() !== "";
  // A plugin can be found without any of its skills.
  const found = categories.reduce((sum, { entries }) => sum + (entries.length || 1), 0);

  // The selected skill stays selected in another tab and after a search, so bring
  // it into view there.
  const rows = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = rows.current?.querySelector("[aria-current]")?.closest<HTMLElement>("li, section");
    if (line) rows.current!.scrollTop = line.offsetTop - rows.current!.clientHeight / 3;
  }, [searching]);

  const fold = (category: Category, open: boolean, from: HTMLElement) => {
    const section = from.closest("section")!;
    // A heading that sticks to the top would leave with its lines, and the next click would
    // fold another one. So it stays where it was clicked, if there is enough below it.
    if (open) rows.current!.scrollTop = Math.min(rows.current!.scrollTop, section.offsetTop);
    props.onFold(category.key);
  };

  const byTitle = new Map<string, Entry[]>();
  for (const entry of categories.flatMap(({ entries }) => entries)) {
    byTitle.set(entry.title, [...(byTitle.get(entry.title) ?? []), entry]);
  }

  return (
    <section
      aria-label={text.list}
      className="flex min-h-0 min-w-0 flex-col border-r border-line bg-list"
    >
      <header className="border-b border-line px-3.5 pt-3.5 pb-2.5 text-small">
        <h1 className="sr-only">{title}</h1>
        <div className="flex gap-1.5">
          <label className="relative min-w-0 flex-1">
            <Icon name="search" className="absolute top-2.25 left-2.5 size-4 text-soft" />
            <input
              type="search"
              value={filter.search}
              onChange={(event) => onFilter({ ...filter, search: event.target.value })}
              aria-label={text.search}
              placeholder={text.search}
              spellCheck={false}
              className="h-8.5 w-full rounded-control border border-edge bg-page pr-2 pl-8 placeholder:text-soft"
            />
          </label>
          <button
            type="button"
            onClick={props.onRefresh}
            aria-disabled={props.loading}
            aria-label={text.refresh}
            title={text.refresh}
            className="grid size-8.5 shrink-0 place-items-center rounded-control text-soft hover:bg-pick"
          >
            <Icon name="refresh" />
          </button>
        </div>
        <p className="mt-2 text-soft">
          {!searching &&
            (count.on === null
              ? text.total(count.total)
              : (report ? text.count : text.countAnywhere)(count.on, count.total))}
          {/* Always there, because a screen reader only notices changes. */}
          <span aria-live="polite">{searching && text.found(found)}</span>
        </p>
        <label className="flex items-center gap-1.75">
          <input
            type="checkbox"
            checked={filter.onlyChangeable}
            onChange={(event) => onFilter({ ...filter, onlyChangeable: event.target.checked })}
            className="size-3.75 accent-on"
          />
          {text.onlyChangeable(count.changeable)}
        </label>
      </header>

      {categories.length === 0 ? (
        <p className="p-5 text-soft">{empty}</p>
      ) : (
        <Rows ref={rows} className="scroll-pt-16 scroll-pb-5 px-1.5 pb-3">
          {categories.map((category) => {
            const { line } = category;
            // Plugins start folded. Mostly they are there for their switch, and their skills
            // would push down the rest. What a search found has to be visible.
            const starts = category.kind !== "plugin";
            const open = searching || props.folded.has(category.key) !== starts;
            return (
              // Folded plugins lie closer together, like the lines of a list.
              <section
                key={category.key}
                className={category.kind === "plugin" ? "" : "not-first:mt-1.5"}
              >
                {line ? (
                  <div className="sticky top-0 z-2 bg-list pt-1.5 pb-0.5">
                    <PluginHeading
                      line={line}
                      tool={report ? undefined : TOOL_NAMES[line.report.tool]}
                      current={line.key === selected?.key}
                      onSelect={() => props.onSelect(line)}
                      open={category.entries.length > 0 ? open : undefined}
                      locked={searching}
                      onFold={(from) => fold(category, open, from)}
                      pending={props.pending}
                      onChange={(on) => props.onChange(line.report, line.plugin, on)}
                    />
                  </div>
                ) : (
                  <h2 className="sticky top-0 z-2 bg-list pt-1.5 pb-0.5">
                    <button
                      type="button"
                      data-step
                      aria-expanded={open}
                      aria-disabled={searching}
                      onClick={({ currentTarget }) =>
                        !searching && fold(category, open, currentTarget)
                      }
                      className="flex w-full items-center gap-1.5 rounded-control py-1.5 pr-2 pl-1 text-left text-small font-semibold text-on hover:bg-hover"
                    >
                      <Icon name="chevron" className={`size-4 ${open ? "" : "-rotate-90"}`} />
                      <span className="flex-1">
                        {category.kind === "plugin"
                          ? text.category.plugin(category.plugin)
                          : text.category[category.kind]}
                      </span>
                      <span className="text-note font-normal text-soft">
                        {text.countOf(category.entries.length)}
                      </span>
                    </button>
                  </h2>
                )}
                {open && category.entries.length > 0 && (
                  <ul>
                    {category.entries.map((entry) => (
                      <SkillRow
                        key={entry.key}
                        {...props}
                        entry={entry}
                        current={entry.key === selected?.key}
                        mark={markOf(text, entry, byTitle.get(entry.title)!, report)}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </Rows>
      )}
    </section>
  );
}

/** Tells an entry from the others with the same title. Null if there are none. */
function markOf(text: Messages, entry: Entry, alike: Entry[], report?: ToolReport) {
  if (alike.length === 1) return null;
  if (!report) return entry.folder;
  const label = ({ skills }: Entry) => sourceLabel(text, skills[0]);
  const sourceIsEnough = alike.filter((other) => label(other) === label(entry)).length === 1;
  return sourceIsEnough ? label(entry) : entry.skills[0].locations[0];
}

function SkillRow({
  entry,
  current,
  mark,
  tools,
  report,
  pending,
  onSelect,
  onChange,
}: Props & { entry: Entry; current: boolean; mark: string | null }) {
  const text = useMessages();
  const nameId = useId();
  const markId = useId();
  const states = entry.skills.map((skill) => shownState(skill, pending));
  const [skill] = entry.skills;

  const places = tools.flatMap(
    (report) => entry.byTool[report.tool]?.map((skill) => ({ report, skill })) ?? [],
  );
  const ownNameIds = mark ? `${nameId} ${markId}` : nameId;
  const control = ({ report, skill }: (typeof places)[number], labelledBy: string) =>
    canChange(skill) ? (
      <Switch
        state={shownState(skill, pending)}
        labelledBy={labelledBy}
        // Reached from its line, so that the page is not 70 stops away.
        tabIndex={current ? 0 : -1}
        // A second click has to wait until the first one is saved.
        onChange={(on) => pending[skill.id] === undefined && onChange(report, skill, on)}
      />
    ) : (
      // As wide as the longest word, so that a title never needs another line when a plugin
      // is switched. That would move the lines below.
      <span className="flex h-8 min-w-28 shrink-0 items-center justify-end gap-1.5 text-note text-soft">
        <StateWord state={shownState(skill, pending)} />
        <Lock />
      </span>
    );

  const line = {
    current,
    dimmed: states.every((state) => state === "off" || state === "not-loaded"),
    onSelect: () => onSelect(entry),
  };
  if (report) {
    return (
      <Row
        {...line}
        title={<span id={nameId}>{entry.title}</span>}
        note={
          // One line, so that switching a skill cannot move the lines below.
          <span className="block truncate">
            {mark && (
              <>
                <span id={markId}>{mark}</span> ·{" "}
              </>
            )}
            {skill.problem ? text.problem[skill.problem] : skill.description}
          </span>
        }
      >
        {control(places[0], ownNameIds)}
      </Row>
    );
  }
  return (
    <Row
      {...line}
      title={
        <span className="flex items-center gap-2">
          <span onMouseEnter={showWhole} className="flex min-w-0 flex-auto items-baseline">
            <span id={nameId} className="truncate">
              {entry.title}
            </span>
            {mark && (
              <>
                {" "}
                {/* More important than the title, which others have as well. If there is no room,
                    its start is cut off, because folders like that mostly differ at the end. */}
                <span
                  id={markId}
                  className="ml-2 max-w-2/3 shrink-0 truncate text-note font-normal text-soft [direction:rtl]"
                >
                  <bdi dir="ltr">{mark}</bdi>
                </span>
              </>
            )}
          </span>
          {entry.differs && (
            <span
              onMouseEnter={showWhole}
              // The page has it in full, so it gives up its room for the name of a folder.
              className={`text-note font-normal text-on ${mark ? "min-w-8 shrink-9999 truncate" : "shrink-0"}`}
            >
              {text.differs}
            </span>
          )}
          <ToolStates entry={entry} tools={tools} pending={pending} />
        </span>
      }
      below={
        // Pinned skills can be switched right here, too. Below the line, so that the columns
        // of the tools stay where they are.
        isPinned(entry) && (
          <ul className="pb-1 pl-3.5 text-note text-soft">
            {places.map((place, index) => {
              const { report, skill } = place;
              const label = sourceLabel(text, skill);
              const inTool = entry.byTool[report.tool]!;
              const alike = inTool.filter((other) => sourceLabel(text, other) === label);
              return (
                <li key={skill.id} className="flex items-center justify-between gap-2">
                  <span id={`${nameId}-${index}`} className="min-w-0 truncate">
                    {TOOL_NAMES[report.tool]}
                    {inTool.length > 1 && ` · ${alike.length > 1 ? skill.locations[0] : label}`}
                  </span>
                  {control(place, `${ownNameIds} ${nameId}-${index}`)}
                </li>
              );
            })}
          </ul>
        )
      }
    />
  );
}

/** The whole text for the mouse, if there was no room for it. */
function showWhole({ currentTarget: it }: MouseEvent<HTMLElement>) {
  const cutOff = [it, ...it.children].some((part) => part.scrollWidth > part.clientWidth);
  it.title = cutOff ? it.textContent : "";
}
