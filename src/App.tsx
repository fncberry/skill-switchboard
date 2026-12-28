import { useEffect, useState } from "react";
import {
  forgetFolder,
  type Language,
  osLanguage,
  pickFolder,
  setLanguage,
  type Skill,
  type ToolId,
  type ToolReport,
} from "./api";
import { AllPanel } from "./components/AllPanel";
import { BackupBar } from "./components/BackupBar";
import { FailureNotice } from "./components/FailureNotice";
import { ModeNotice } from "./components/ModeNotice";
import { Notice } from "./components/Notice";
import { SettingsPanel } from "./components/SettingsPanel";
import { PANEL_ID, tabId, Tabs } from "./components/Tabs";
import { ToolPanel } from "./components/ToolPanel";
import { TopBar } from "./components/TopBar";
import { messages, MessagesContext, pickLanguage } from "./i18n";
import {
  countSkills,
  type Filter,
  filtered,
  groupSkills,
  type SkillGroup,
  TOOL_NAMES,
  type View,
} from "./tools";
import { useSkills } from "./useSkills";

const NO_FILTER: Filter = { search: "", onlyChangeable: false };
const itself = (skill: Skill) => [skill];
const inGroup = (group: SkillGroup) => group.skills;

export function App({ initialView = "all" }: { initialView?: View }) {
  const skills = useSkills();
  const { overview, loading, loadError, load } = skills;
  const [systemLanguage, setSystemLanguage] = useState(() => pickLanguage(navigator.language));
  const [view, setView] = useState<View>(initialView);
  const [filter, setFilter] = useState(NO_FILTER);
  const [restartCodex, setRestartCodex] = useState(false);
  /** The tool whose settings were just brought back. */
  const [restored, setRestored] = useState<ToolId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const language = overview?.language ?? systemLanguage;
  const text = messages[language];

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

  const refresh = async () => {
    setAnnouncement("");
    if (await load()) setAnnouncement(text.refreshed);
  };

  /** What to say after a change that worked. */
  const changed = (report: ToolReport, message = "") => {
    const codex = report.tool === "codex";
    if (codex) setRestartCodex(true);
    setAnnouncement([message, codex ? text.restartCodex : ""].join(" ").trim());
  };

  const changeSkill = async (report: ToolReport, skill: Skill, on: boolean) => {
    setAnnouncement("");
    setRestored(null);
    if (await skills.change(report, skill, on)) changed(report);
  };

  const restore = async (report: ToolReport) => {
    setAnnouncement("");
    setRestored(null);
    if (await skills.restore(report)) {
      setRestored(report.tool);
      changed(report, text.restored);
    }
  };

  const foldersChanged = async () => {
    setRestored(null);
    if (await load()) setAnnouncement(text.folderChanged);
  };

  const changeLanguage = async (next: Language | null) => {
    await setLanguage(next);
    await load();
  };

  const tools = overview?.tools ?? [];
  const report = tools.find(({ tool }) => tool === view);
  const groups = view === "all" ? groupSkills(tools) : [];
  const foundGroups = filtered(groups, inGroup, filter);
  const foundSkills = filtered(report?.skills ?? [], itself, filter);
  const failures = tools.filter(({ tool }) => skills.failures[tool] && [tool, "all"].includes(view));

  const nothingFound = (total: number) =>
    total === 0 ? text.empty : filter.search.trim() ? text.noMatch : text.noneChangeable;

  const list =
    view === "all" && overview
      ? {
          count: countSkills(groups, inGroup, tools),
          ofAllTools: true,
          found: foundGroups.length,
        }
      : report?.installed
        ? {
            count: countSkills(report.skills, itself, [report]),
            ofAllTools: false,
            found: foundSkills.length,
          }
        : null;

  return (
    <MessagesContext value={text}>
      <div className="flex h-full flex-col">
        {overview && <ModeNotice testHome={overview.testHome} />}
        <div className="flex min-h-0 flex-1">
          {overview && <Tabs tools={tools} selected={view} onSelect={setView} />}

          <main className="flex min-w-0 flex-1 flex-col">
            <TopBar
              title={view === "all" ? text.all : view === "settings" ? text.settings : TOOL_NAMES[view]}
              list={list}
              filter={filter}
              onFilter={setFilter}
              loading={loading}
              onRefresh={view === "settings" ? null : refresh}
            />

            {/* Notices lie on top of the lower edge of the list. They must not push it
                around, or a second click would hit another skill. */}
            <div className="relative min-h-0 flex-1">
              {!overview && !loadError && (
                <p className="px-6 py-5 text-ink-soft">{text.loading}</p>
              )}
              {overview && (
                <div
                  key={view}
                  role="tabpanel"
                  id={PANEL_ID}
                  aria-labelledby={tabId(view)}
                  // There is always space for the scroll bar, so the columns stay in
                  // place, and space to scroll the last skill out from under a notice.
                  // `relative` keeps text for screen readers from making the page longer.
                  className="relative h-full overflow-y-auto pb-32 [scrollbar-gutter:stable]"
                >
                  {view === "all" && (
                    <AllPanel
                      tools={tools}
                      groups={foundGroups}
                      empty={nothingFound(groups.length)}
                      pending={skills.pending}
                      onChange={changeSkill}
                    />
                  )}
                  {report && (
                    <ToolPanel
                      report={report}
                      skills={foundSkills}
                      empty={nothingFound(report.skills.length)}
                      pending={skills.pending}
                      onChange={changeSkill}
                      onOpenSettings={() => setView("settings")}
                    />
                  )}
                  {view === "settings" && (
                    <SettingsPanel
                      overview={overview}
                      onPickFolder={async (tool) => {
                        if (await pickFolder(tool)) await foldersChanged();
                      }}
                      onForgetFolder={async (tool) => {
                        await forgetFolder(tool);
                        await foldersChanged();
                      }}
                      onLanguage={changeLanguage}
                    />
                  )}
                </div>
              )}
              <div className="absolute inset-x-6 bottom-3 flex flex-col gap-2">
                {loadError && (
                  <Notice kind="problem">
                    <p className="font-semibold">{text.loadFailed}</p>
                    <p className="mt-1 text-small">{loadError}</p>
                  </Notice>
                )}
                {failures.map(({ tool }) => (
                  <FailureNotice
                    key={tool}
                    tool={view === "all" ? tool : null}
                    failure={skills.failures[tool]!}
                    onClose={() => skills.closeFailure(tool)}
                  />
                ))}
                {restored === view && (
                  <Notice kind="info" onClose={() => setRestored(null)}>
                    <p>{text.restored}</p>
                  </Notice>
                )}
                {restartCodex && ["codex", "all"].includes(view) && (
                  <Notice kind="info" onClose={() => setRestartCodex(false)}>
                    <p>{text.restartCodex}</p>
                  </Notice>
                )}
              </div>
            </div>
            {report?.installed && (
              <BackupBar
                key={view}
                report={report}
                busy={skills.restoring}
                onRestore={() => restore(report)}
              />
            )}
            <p role="status" className="sr-only">
              {announcement}
            </p>
          </main>
        </div>
      </div>
    </MessagesContext>
  );
}
