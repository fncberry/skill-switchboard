import { useId, useLayoutEffect, useRef } from "react";
import type { Skill, ToolReport } from "../api";
import { type Messages, sourceLabel, useMessages } from "../i18n";
import {
  canChange,
  type Category,
  type countSkills,
  type Entry,
  type Filter,
  isOn,
  type Pending,
  shownState,
  TOOL_NAMES,
} from "../tools";
import { Icon } from "./Icon";
import { Row, Rows } from "./Rows";
import { Lock, StateWord } from "./StateWord";
import { Switch } from "./Switch";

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
  selected: Entry | undefined;
  onSelect: (entry: Entry) => void;
  /** Keys of the categories that are folded. */
  folded: ReadonlySet<string>;
  onFold: (key: string) => void;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  loading: boolean;
  onRefresh: () => void;
  pending: Pending;
  onChange: (report: ToolReport, skill: Skill, on: boolean) => void;
}

/** The column in the middle: search, counts, and the skills sorted by where they come from. */
export function SkillList(props: Props) {
  const { title, report, count, categories, empty, selected, filter, onFilter } = props;
  const text = useMessages();
  const searching = filter.search.trim() !== "";
  const found = categories.reduce((sum, { entries }) => sum + entries.length, 0);

  // The selected skill stays selected in another tab and after a search, so bring
  // it into view there.
  const rows = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = rows.current?.querySelector("[aria-current]")?.closest("li");
    if (line) rows.current!.scrollTop = line.offsetTop - rows.current!.clientHeight / 3;
  }, [searching]);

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
        <Rows ref={rows} className="scroll-pt-10 px-1.5 pb-3">
          {categories.map((category) => {
            // What a search found has to be visible.
            const open = searching || !props.folded.has(category.key);
            return (
              <section key={category.key} className="not-first:mt-1.5">
                <h2 className="sticky top-0 z-1 bg-list pt-1.5 pb-0.5">
                  <button
                    type="button"
                    data-step
                    aria-expanded={open}
                    aria-disabled={searching}
                    onClick={() => !searching && props.onFold(category.key)}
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
                {open && (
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

  const onIn = tools
    .filter(({ tool }) =>
      entry.byTool[tool]?.some((skill) => isOn({ state: shownState(skill, pending) })),
    )
    .map(({ tool }) => TOOL_NAMES[tool]);
  const summary =
    onIn.length > 0
      ? text.onIn(onIn)
      : states.every((state) => state === "off")
        ? text.offEverywhere
        : text.state[states.find((state) => state !== "off")!];

  return (
    <Row
      current={current}
      dimmed={states.every((state) => state === "off" || state === "not-loaded")}
      onSelect={() => onSelect(entry)}
      title={<span id={nameId}>{entry.title}</span>}
      note={
        // One line, so that switching a skill cannot move the lines below.
        <span className="flex gap-2">
          <span className="truncate">
            {mark && (
              <>
                <span id={markId}>{mark}</span> ·{" "}
              </>
            )}
            {!report ? summary : skill.problem ? text.problem[skill.problem] : skill.description}
          </span>
          {!report && entry.differs && <span className="shrink-0 text-on">{text.differs}</span>}
        </span>
      }
    >
      {report &&
        (canChange(skill) ? (
          <Switch
            state={states[0]}
            labelledBy={mark ? `${nameId} ${markId}` : nameId}
            // Reached from its line, so that the page is not 70 stops away.
            tabIndex={current ? 0 : -1}
            // A second click has to wait until the first one is saved.
            onChange={(on) => pending[skill.id] === undefined && onChange(report, skill, on)}
          />
        ) : (
          <span className="flex shrink-0 items-center gap-1.5 text-note text-soft">
            <StateWord state={skill.state} />
            <Lock />
          </span>
        ))}
    </Row>
  );
}
