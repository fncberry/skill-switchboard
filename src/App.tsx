import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import {
  asChangeError,
  type ChangeError,
  asPresetError,
  detailOf,
  forgetFolder,
  type Language,
  loadPreset,
  osLanguage,
  type Overview,
  pickFolder,
  type Preview,
  setLanguage,
  type ToolId,
  type ToolReport,
  undoPreset,
} from "./api";
import { BackupBar } from "./components/BackupBar";
import { Button } from "./components/Button";
import { ConfigErrorNotice } from "./components/ConfigErrorNotice";
import { Details } from "./components/Details";
import { FailureNotice } from "./components/FailureNotice";
import { ModeNotice } from "./components/ModeNotice";
import { Notice } from "./components/Notice";
import { PluginPage } from "./components/PluginPage";
import {
  LoadedNotice,
  type LoadedPreset,
  type PresetNews,
  PresetNotice,
} from "./components/PresetNotice";
import { NEW, PresetsPanel } from "./components/PresetsPanel";
import { type SettingsItem, SettingsPanel } from "./components/SettingsPanel";
import { SkillList } from "./components/SkillList";
import { SkillPage } from "./components/SkillPage";
import { PANEL_ID, tabId, Tabs } from "./components/Tabs";
import { messages, MessagesContext, pickLanguage } from "./i18n";
import {
  canChange,
  type Category,
  categorized,
  countSkills,
  type Entry,
  type Filter,
  groupSkills,
  hasPlugin,
  isPlugin,
  type Line,
  NO_FILTER,
  pluginLines,
  type PluginLine,
  type Switchable,
  toolEntries,
  TOOL_NAMES,
  toolNames,
  type View,
} from "./tools";
import { useKeepFocus } from "./useKeepFocus";
import { useSkills } from "./useSkills";

type Unsaved = "languageFailed" | "themeFailed" | "pinFailed";

/** What the list of a tab shows. */
function listOf(tools: ToolReport[], view: View, filter: Filter) {
  const report = tools.find(({ tool }) => tool === view);
  const entries = report ? toolEntries(report) : groupSkills(tools);
  const categories = categorized(entries, pluginLines(report ? [report] : tools), filter);
  return { report, entries, categories };
}

const linesOf = (categories: Category[]) =>
  categories.flatMap(({ line, entries }) => [...(line ? [line] : []), ...entries]);

/** The line itself, or the one of the same skill if it was picked in another tab. */
function lineIn(categories: Category[], { key, folder }: Pick<Line, "key" | "folder">) {
  const lines = linesOf(categories);
  return lines.find((line) => line.key === key) ?? lines.find((line) => line.folder === folder);
}

export function App({ initialView = "all" }: { initialView?: View }) {
  const skills = useSkills();
  const { overview, loading, loadError, load } = skills;
  const [systemLanguage, setSystemLanguage] = useState(() => pickLanguage(navigator.language));
  const [view, setView] = useState<View>(initialView);
  const [filter, setFilter] = useState(NO_FILTER);
  const [selected, setSelected] = useState({ key: "", folder: "" });
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [settingsItem, setSettingsItem] = useState<SettingsItem>("language");
  const [presetId, setPresetId] = useState<string | null>(null);
  /** The last preset that changed something, until it is undone. */
  const [loadedPreset, setLoadedPreset] = useState<LoadedPreset | null>(null);
  const [presetNews, setPresetNews] = useState<PresetNews | null>(null);
  /** While a preset is loaded or undone. */
  const [presetBusy, setPresetBusy] = useState(false);
  /** The tools that do not follow a change right away. */
  const [waiting, setWaiting] = useState<ReadonlySet<ToolId>>(new Set());
  /** The tool whose settings were just brought back. */
  const [restored, setRestored] = useState<ToolId | null>(null);
  /** A choice that could not be saved. */
  const [unsaved, setUnsaved] = useState<{
    message: Unsaved;
    error: ChangeError;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const select = ({ key, folder }: Line) => setSelected({ key, folder });
  const language = overview?.language ?? systemLanguage;
  const text = messages[language];
  useKeepFocus();

  useEffect(() => {
    void load();
    osLanguage().then(
      (locale) => locale && setSystemLanguage(pickLanguage(locale)),
      () => {}, // Keep the language the web view reported.
    );
  }, [load]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Until Rust has answered, tokens.css shows the default theme.
  const theme = overview?.theme;
  useLayoutEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
  }, [theme]);

  const refresh = async () => {
    if (loading) return;
    setAnnouncement("");
    if (await load()) setAnnouncement(text.refreshed);
  };

  /** What was said about the last change is no longer of interest. */
  const startOver = () => {
    setAnnouncement("");
    setRestored(null);
    setPresetNews(null);
    setLoadedPreset((now) => now && { ...now, notUndone: null });
  };

  const waitFor = (tool: ToolId) => setWaiting((now) => new Set([...now, tool]));

  /** What to say after a change that worked. */
  const changed = (report: ToolReport, plugins: boolean, message = "") => {
    const { tool } = report;
    // The other two notice by themselves when a skill is switched.
    const waits = plugins || tool === "codex";
    if (waits) waitFor(tool);
    setAnnouncement(`${message} ${waits ? text.toApply[tool] : ""}`.trim());
  };

  const applied = (tool: ToolId) =>
    setWaiting((now) => new Set([...now].filter((other) => other !== tool)));

  const change = async (report: ToolReport, item: Switchable, on: boolean) => {
    startOver();
    if (await skills.change(report, item, on)) changed(report, isPlugin(item));
  };

  const restore = async (report: ToolReport) => {
    startOver();
    if (await skills.restore(report)) {
      setRestored(report.tool);
      const files = report.lastBackup?.files ?? [];
      const plugins = report.plugins.length > 0 && files.includes(report.settingsFiles.plugins);
      changed(report, plugins, text.restored);
    }
  };

  const loadShown = async (name: string, { id, tools }: Preview) => {
    startOver();
    setPresetBusy(true);
    const error = await skills.run(() => loadPreset(id)).then(() => null, asPresetError);
    setPresetBusy(false);
    const written = error?.kind === "halted" ? error.written : [];
    const [changed, toApply]: ToolId[][] = [[], []];
    for (const { tool, turnOn, turnOff } of tools) {
      const files = overview?.tools.find((report) => report.tool === tool)?.settingsFiles;
      // If it stopped halfway, only what is in the files before that.
      const switched = [...turnOn, ...turnOff].filter(
        ({ plugin }) =>
          !error ||
          written.some(
            (place) =>
              place.tool === tool && place.file === files?.[plugin ? "plugins" : "skills"],
          ),
      );
      if (switched.length > 0) changed.push(tool);
      if (switched.some(({ plugin }) => plugin || tool === "codex")) toApply.push(tool);
    }
    if (error && changed.length === 0) {
      setPresetNews({ kind: "not-loaded", name, error });
      return;
    }
    setLoadedPreset({ name, error, toApply, notUndone: null });
    presetApplied(changed, toApply);
    if (!error) {
      const next = toApply.map((tool) => text.toApply[tool]);
      setAnnouncement([text.presetLoaded(name), ...next].join(" "));
    }
  };

  /** The files of these tools are different now, whatever was said about them before. */
  const presetApplied = (changed: ToolId[], toApply: ToolId[]) => {
    toApply.forEach(waitFor);
    changed.forEach(skills.closeFailure);
  };

  const undoLoaded = async (loaded: LoadedPreset, tools: ToolId[]) => {
    const { name } = loaded;
    // Not those that were restored one by one before.
    const toApply = loaded.toApply.filter((tool) => tools.includes(tool));
    startOver();
    setPresetBusy(true);
    const error = await skills.run(undoPreset).then(() => null, asPresetError);
    setPresetBusy(false);
    if (error) {
      // Also if the notice was closed meanwhile. Otherwise it would look as if it had worked.
      setLoadedPreset({ ...loaded, notUndone: error });
      return;
    }
    setLoadedPreset(null);
    setPresetNews({ kind: "undone", name, tools, toApply });
    presetApplied(tools, toApply);
    const next = toApply.map((tool) => text.toApply[tool]);
    setAnnouncement([text.presetUndone(name, toolNames(tools)), ...next].join(" "));
  };

  /** Changes the saved presets, and nothing else. Rejects with a PresetError. */
  const savePresets = async (job: () => Promise<Overview>, done: string) => {
    setAnnouncement("");
    setPresetNews((now) => (now?.kind === "not-saved" ? null : now));
    const next = await skills.run(job);
    setAnnouncement(done);
    return next;
  };

  const foldersChanged = async () => {
    startOver();
    if (await load()) setAnnouncement(text.folderChanged);
  };

  const save = async (message: Unsaved, run: () => Promise<void>) => {
    setUnsaved(null);
    try {
      await run();
      // An earlier try that failed in the meantime no longer matters.
      setUnsaved(null);
    } catch (error) {
      setUnsaved({ message, error: asChangeError(error) });
    }
  };

  const changeLanguage = async (next: Language | null) => {
    await setLanguage(next);
    await load();
  };

  /**
   * What is on the page also has to be in the list. If it is a skill of a folded plugin
   * there, that is unfolded. During a search all of them are open anyway.
   */
  const reveal = (line: Pick<Line, "key" | "folder">, tools: ToolReport[], view: View, filter: Filter) => {
    if (filter.search.trim()) return;
    const { categories } = listOf(tools, view, filter);
    const shown = lineIn(categories, line);
    const home = categories.find(
      ({ kind, entries }) => kind === "plugin" && entries.some((entry) => entry === shown),
    );
    if (home) setFolded((now) => new Set([...now, home.key]));
  };

  const pin = (line: Entry | PluginLine, on: boolean) => {
    const ids = hasPlugin(line) ? [line.plugin.id] : line.skills.map(({ id }) => id);
    // It has to stay on the page when the list changes.
    select(line);
    setAnnouncement("");
    void save("pinFailed", async () => {
      const { tools } = await skills.pin(ids, on);
      reveal(line, tools, view, filter);
      setAnnouncement(on ? text.pinned : text.unpinned);
    });
  };

  const toggleCategory = (key: string) =>
    setFolded((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const loadProblem = loadError && (
    <Notice kind="problem">
      <p className="font-semibold">{text.loadFailed}</p>
      <p className="mt-1">{loadError}</p>
    </Notice>
  );

  // Always there, because a screen reader only notices changes.
  const inFrame = (window: ReactNode) => (
    <MessagesContext value={text}>
      {window}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </MessagesContext>
  );

  if (!overview) {
    return inFrame(
      <main className="flex flex-col items-start gap-4 p-6">
        {loadProblem || <p className="text-soft">{text.loading}</p>}
        {loadError && (
          <Button aria-disabled={loading} onClick={refresh}>
            {text.refresh}
          </Button>
        )}
      </main>,
    );
  }

  const { tools } = overview;
  const groups = groupSkills(tools);
  const { report, entries, categories } = listOf(tools, view, filter);
  const current =
    lineIn(categories, selected) ??
    // Not a skill of a plugin, because those start folded. A search unfolds them.
    categories.find(
      ({ kind, entries }) => entries.length > 0 && (filter.search.trim() || kind !== "plugin"),
    )?.entries[0] ??
    linesOf(categories)[0];
  const changeFilter = (next: Filter) => {
    setFilter(next);
    // When a search ends, the plugins are folded again.
    if (filter.search.trim() && selected.key) reveal(selected, tools, view, next);
  };
  const openView = (next: View) => {
    // Nobody picked the skill on the page, but it was the one to look at. One that was
    // picked stays so, even if this tab or the search does not show it.
    const inList = view === "all" || report;
    if (!selected.key && inList && current) select(current);
    const line = selected.key || !inList ? selected : current;
    if (line && next !== view) reveal(line, tools, next, filter);
    setView(next);
  };
  const inView = ({ tool }: ToolReport) => view === "all" || view === tool;
  const nothingFound =
    entries.length === 0 && !filter.search.trim()
      ? text.empty
      : filter.search.trim()
        ? text.noMatch
        : text.noneChangeable;

  let content: ReactNode;
  if (view === "settings") {
    content = (
      <SettingsPanel
        overview={overview}
        selected={settingsItem}
        onSelect={setSettingsItem}
        onPickFolder={async (tool) => {
          if (await pickFolder(tool)) await foldersChanged();
        }}
        onForgetFolder={async (tool) => {
          await forgetFolder(tool);
          await foldersChanged();
        }}
        onLanguage={(next) => save("languageFailed", () => changeLanguage(next))}
        onTheme={(next) => save("themeFailed", () => skills.changeTheme(next))}
      />
    );
  } else if (view === "presets") {
    content = (
      <PresetsPanel
        overview={overview}
        selected={presetId}
        onSelect={setPresetId}
        // Not if the user has gone on to another one.
        onSaved={(id) => setPresetId((now) => (now === null || now === NEW ? id : now))}
        run={savePresets}
        look={skills.look}
        onLoad={loadShown}
        onNotSaved={(name, error) => setPresetNews({ kind: "not-saved", name, error })}
        onRefresh={refresh}
        notices={
          <>
            {loadedPreset && (loadedPreset.error || overview.canUndoPresetIn.length > 0) && (
              <LoadedNotice
                loaded={loadedPreset}
                undoIn={overview.canUndoPresetIn}
                busy={presetBusy}
                onUndo={() => undoLoaded(loadedPreset, overview.canUndoPresetIn)}
                onClose={() => setLoadedPreset(null)}
              />
            )}
            {presetNews && <PresetNotice news={presetNews} onClose={() => setPresetNews(null)} />}
          </>
        }
      />
    );
  } else if (report && !report.installed) {
    content = (
      <div className="col-span-full max-w-text p-10 max-wide:p-5">
        <h1 className="text-title font-semibold">{TOOL_NAMES[report.tool]}</h1>
        <p className="mt-2 text-lead font-semibold">{text.notInstalled}</p>
        <p className="text-lead text-soft">{text.notInstalledHelp(TOOL_NAMES[report.tool])}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setSettingsItem(report.tool);
              setView("settings");
            }}
          >
            {text.pickInSettings}
          </Button>
          <Button aria-disabled={loading} onClick={refresh}>
            {text.refresh}
          </Button>
        </div>
      </div>
    );
  } else {
    const note =
      current && hasPlugin(current)
        ? canChange(current.plugin) && text.pluginNote[current.report.tool]
        : report &&
          // These are about the skills of the user.
          !current?.skills[0].plugin &&
          { "claude-code": text.claudeProjectNote, codex: null, antigravity: text.antigravityNote }[
            report.tool
          ];
    const changeOnPage = (report: ToolReport, item: Switchable, on: boolean) => {
      // It has to stay on the page when the list changes.
      if (current) select(current);
      void change(report, item, on);
    };
    content = (
      <>
        <SkillList
          title={report ? TOOL_NAMES[report.tool] : text.all}
          tools={tools}
          report={report}
          count={countSkills(entries, report ? [report] : tools)}
          categories={categories}
          empty={nothingFound}
          selected={current}
          onSelect={select}
          folded={folded}
          onFold={toggleCategory}
          filter={filter}
          onFilter={changeFilter}
          loading={loading}
          onRefresh={refresh}
          pending={skills.pending}
          onChange={change}
        />
        <Details
          page={current?.key}
          notices={
            <>
              {tools
                .filter(inView)
                .map(
                  ({ tool }) =>
                    skills.failures[tool] && (
                      <FailureNotice
                        key={tool}
                        tool={view === "all" ? tool : null}
                        failure={skills.failures[tool]}
                        onClose={() => skills.closeFailure(tool)}
                      />
                    ),
                )}
              {restored === view && (
                <Notice kind="info" onClose={() => setRestored(null)}>
                  <p>{text.restored}</p>
                </Notice>
              )}
              {tools
                .filter((report) => inView(report) && waiting.has(report.tool))
                .map(({ tool }) => (
                  <Notice key={tool} kind="info" onClose={() => applied(tool)}>
                    <p>{text.toApply[tool]}</p>
                  </Notice>
                ))}
            </>
          }
          below={
            <>
              <div className="max-h-1/2 shrink-0 overflow-y-auto">
                {tools
                  .filter(inView)
                  .flatMap(({ tool, configErrors }) =>
                    configErrors.map((error) => (
                      <ConfigErrorNotice key={error.file} tool={tool} error={error} />
                    )),
                  )}
              </div>
              {report && (
                <BackupBar
                  key={view}
                  report={report}
                  busy={skills.restoring}
                  onRestore={() => restore(report)}
                />
              )}
            </>
          }
        >
          {current &&
            (hasPlugin(current) ? (
              <PluginPage
                line={current}
                pending={skills.pending}
                onChange={(on) => changeOnPage(current.report, current.plugin, on)}
                onPin={(on) => pin(current, on)}
              />
            ) : (
              <SkillPage
                entry={current}
                tools={tools}
                report={report}
                pending={skills.pending}
                onChange={changeOnPage}
                onPin={(on) => pin(current, on)}
              />
            ))}
          {note && (
            <p className="mt-6 max-w-text rounded-control bg-list px-3.5 py-3 text-small text-soft">
              {note}
            </p>
          )}
        </Details>
      </>
    );
  }

  return inFrame(
    <div className="grid h-full grid-cols-[var(--container-side)_minmax(0,1fr)] max-wide:grid-cols-1 max-wide:grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col border-r border-line bg-side max-wide:border-r-0 max-wide:border-b">
        <Tabs
          tools={tools}
          groups={groups}
          presets={overview.presets}
          selected={view}
          onSelect={openView}
        >
          <ModeNotice testHome={overview.testHome} />
        </Tabs>
      </div>
      <main className="relative min-h-0">
        <div
          key={view}
          role="tabpanel"
          id={PANEL_ID}
          aria-labelledby={`${tabId(view)}-name`}
          className="grid h-full grid-cols-[var(--container-list)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-wide:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]"
        >
          {content}
        </div>
        {/* About the whole window, whatever the tab. */}
        <div className="absolute inset-x-5 bottom-3 flex flex-col gap-2 empty:hidden">
          {loadProblem}
          {unsaved && (
            <Notice kind="problem" onClose={() => setUnsaved(null)}>
              <p className="font-semibold">{text[unsaved.message]}</p>
              <p className="mt-1 select-text">
                {detailOf(unsaved.error) ?? text.changeError[unsaved.error.kind]("")}
              </p>
            </Notice>
          )}
        </div>
      </main>
    </div>,
  );
}
