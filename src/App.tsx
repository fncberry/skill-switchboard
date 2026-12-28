import { useEffect, useState } from "react";
import { osLanguage, type Skill, type ToolId, type ToolReport } from "./api";
import { BackupBar } from "./components/BackupBar";
import { ModeNotice } from "./components/ModeNotice";
import { Notice } from "./components/Notice";
import { PANEL_ID, tabId, ToolTabs } from "./components/ToolTabs";
import { ToolPanel } from "./components/ToolPanel";
import { type Language, messages, MessagesContext, pickLanguage } from "./i18n";
import { countSkills, TOOL_NAMES } from "./tools";
import { useSkills } from "./useSkills";

export function App() {
  const [language, setLanguage] = useState<Language>(() => pickLanguage(navigator.language));
  const skills = useSkills();
  const { overview, loading, loadError, load } = skills;
  const [selected, setSelected] = useState<ToolId>("claude-code");
  const [onlyChangeable, setOnlyChangeable] = useState(false);
  const [restartCodex, setRestartCodex] = useState(false);
  /** The tool whose settings were just brought back. */
  const [restored, setRestored] = useState<ToolId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const text = messages[language];

  useEffect(() => {
    void load();
    osLanguage().then(
      (locale) => locale && setLanguage(pickLanguage(locale)),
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

  const report = overview?.tools.find(({ tool }) => tool === selected);
  const count = report?.installed ? countSkills(report) : null;
  const failure = skills.failures[selected];

  return (
    <MessagesContext value={text}>
      <div className="flex h-full flex-col">
        {overview && <ModeNotice testHome={overview.testHome} />}
        <div className="flex min-h-0 flex-1">
          {overview && (
            <ToolTabs tools={overview.tools} selected={selected} onSelect={setSelected} />
          )}

          <main className="flex min-w-0 flex-1 flex-col">
            <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-6 py-3">
              <h1 className="text-title font-semibold">{TOOL_NAMES[selected]}</h1>
              <p className="flex flex-1 flex-wrap gap-x-3 whitespace-nowrap text-ink-soft">
                {count && (
                  <>
                    <span>
                      {count.on === null
                        ? text.total(count.total)
                        : text.count(count.on, count.total)}
                    </span>
                    <span>{text.changeable(count.changeable)}</span>
                  </>
                )}
              </p>
              <div className="flex items-center gap-4 whitespace-nowrap">
                {count && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={onlyChangeable}
                      onChange={(event) => setOnlyChangeable(event.target.checked)}
                      className="size-4 accent-accent"
                    />
                    {text.onlyChangeable}
                  </label>
                )}
                <button
                  type="button"
                  onClick={refresh}
                  aria-disabled={loading}
                  className="rounded-control border border-line px-3 py-1.5 hover:bg-hover"
                >
                  {text.refresh}
                </button>
              </div>
            </header>

            {/* Notices lie on top of the lower edge of the list. They must not push it
                around, or a second click would hit another skill. */}
            <div className="relative min-h-0 flex-1">
              {!overview && !loadError && (
                <p className="px-6 py-5 text-ink-soft">{text.loading}</p>
              )}
              {overview && report && (
                <div
                  key={selected}
                  role="tabpanel"
                  id={PANEL_ID}
                  aria-labelledby={tabId(selected)}
                  // There is always space for the scroll bar, so the columns stay in
                  // place, and space to scroll the last skill out from under a notice.
                  className="h-full overflow-y-auto pb-32 [scrollbar-gutter:stable]"
                >
                  <ToolPanel
                    report={report}
                    onlyChangeable={onlyChangeable}
                    pending={skills.pending}
                    onChange={(skill, on) => changeSkill(report, skill, on)}
                  />
                </div>
              )}
              <div className="absolute inset-x-6 bottom-3 flex flex-col gap-2">
                {loadError && (
                  <Notice kind="problem">
                    <p className="font-semibold">{text.loadFailed}</p>
                    <p className="mt-1 text-small">{loadError}</p>
                  </Notice>
                )}
                {failure && (
                  <Notice kind="problem" onClose={() => skills.closeFailure(selected)}>
                    <p className="font-semibold">
                      {failure.skill === null
                        ? text.restoreFailed
                        : text.switchFailed(failure.skill)}
                    </p>
                    <p className="mt-1">
                      {text.changeError[failure.error.kind](failure.settingsFile)}
                    </p>
                    {failure.error.kind === "leads-outside" && (
                      <p className="mt-1 text-small select-text">{failure.error.target}</p>
                    )}
                    {failure.error.kind === "failed" && (
                      <p className="mt-1 text-small select-text">
                        {failure.error.file} {failure.error.message}
                      </p>
                    )}
                  </Notice>
                )}
                {restored === selected && (
                  <Notice kind="info" onClose={() => setRestored(null)}>
                    <p>{text.restored}</p>
                  </Notice>
                )}
                {restartCodex && selected === "codex" && (
                  <Notice kind="info" onClose={() => setRestartCodex(false)}>
                    <p>{text.restartCodex}</p>
                  </Notice>
                )}
              </div>
            </div>
            {report?.installed && (
              <BackupBar
                key={selected}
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
