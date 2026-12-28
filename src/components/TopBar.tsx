import { useMessages } from "../i18n";
import type { countSkills, Filter } from "../tools";

interface Props {
  title: string;
  /** Null when there is no list to count, search or refresh. */
  list: {
    count: ReturnType<typeof countSkills>;
    /** The count is about skills in any tool. */
    ofAllTools: boolean;
    /** How many are left after filtering. */
    found: number;
  } | null;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  loading: boolean;
  /** Null hides the button. */
  onRefresh: (() => void) | null;
}

/** The title of a tab, and above a list its counts, search, filter and refresh. */
export function TopBar({ title, list, filter, onFilter, loading, onRefresh }: Props) {
  const text = useMessages();
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-6 py-3">
      <h1 className="text-title font-semibold">{title}</h1>
      <p className="flex flex-1 flex-wrap gap-x-3 whitespace-nowrap text-ink-soft">
        {list && (
          <>
            <span>
              {list.count.on === null
                ? text.total(list.count.total)
                : (list.ofAllTools ? text.countAnywhere : text.count)(
                    list.count.on,
                    list.count.total,
                  )}
            </span>
            <span>{text.changeable(list.count.changeable)}</span>
          </>
        )}
        {/* Always there, because a screen reader only notices changes. */}
        <span aria-live="polite">{list && filter.search.trim() && text.found(list.found)}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 whitespace-nowrap">
        {list && (
          <>
            <input
              type="search"
              value={filter.search}
              onChange={(event) => onFilter({ ...filter, search: event.target.value })}
              aria-label={text.search}
              placeholder={text.search}
              spellCheck={false}
              className="w-search rounded-control border border-line bg-surface px-3 py-1.5 placeholder:text-ink-soft"
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={filter.onlyChangeable}
                onChange={(event) => onFilter({ ...filter, onlyChangeable: event.target.checked })}
                className="size-4 accent-accent"
              />
              {text.onlyChangeable}
            </label>
          </>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            aria-disabled={loading}
            className="rounded-control border border-line px-3 py-1.5 hover:bg-hover"
          >
            {text.refresh}
          </button>
        )}
      </div>
    </header>
  );
}
