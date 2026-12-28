import { useEffect, useState } from "react";
import { osLanguage, type Skill, type ToolId, type ToolReport } from "./api";
import { ModeNotice } from "./components/ModeNotice";
import { PANEL_ID, tabId, ToolTabs } from "./components/ToolTabs";
import { ToolPanel } from "./components/ToolPanel";
import { type Language, messages, MessagesContext, pickLanguage } from "./i18n";
import { countSkills, TOOL_NAMES } from "./tools";
import { useSkills } from "./useSkills";

export function App() {
  const [language, setLanguage] = useState<Language>(() => pickLanguage(navigator.language));
  const { overview, loading, loadError, pending, failure, load, change } = useSkills();
  const [selected, setSelected] = useState<ToolId>("claude-code");
  const [onlyChangeable, setOnlyChangeable] = useState(false);
  const [restartCodex, setRestartCodex] = useState(false);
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

  const changeSkill = async (report: ToolReport, skill: Skill, on: boolean) => {
    setAnnouncement("");
    if ((await change(report, skill, on)) && report.tool === "codex") {
      setRestartCodex(true);
      setAnnouncement(text.restartCodex);
    }
  };

  const report = overview?.tools.find(({ tool }) => tool === selected);
  const count = report?.installed ? countSkills(report) : null;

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

            {loadError && (
              <div role="alert" className="border-b border-line bg-warn-soft px-6 py-3 text-warn">
                <p className="font-semibold">{text.loadFailed}</p>
                <p className="mt-1 text-small">{loadError}</p>
              </div>
            )}
            {failure && (
              <div role="alert" className="border-b border-line bg-warn-soft px-6 py-3 text-warn">
                <p className="font-semibold">{text.switchFailed(failure.skill)}</p>
                <p className="mt-1">
                  {text.switchError[failure.error.kind](failure.settingsFile)}
                </p>
                {failure.error.kind === "failed" && (
                  <p className="mt-1 text-small select-text">
                    {failure.error.file} {failure.error.message}
                  </p>
                )}
              </div>
            )}
            {restartCodex && selected === "codex" && (
              <div className="flex items-center gap-4 border-b border-line bg-accent-soft px-6 py-2 text-accent">
                <p className="flex-1">{text.restartCodex}</p>
                <button
                  type="button"
                  onClick={() => setRestartCodex(false)}
                  className="shrink-0 rounded-control border border-current px-3 py-1"
                >
                  {text.close}
                </button>
              </div>
            )}
            {!overview && !loadError && <p className="px-6 py-5 text-ink-soft">{text.loading}</p>}
            {overview && report && (
              <div
                key={selected}
                role="tabpanel"
                id={PANEL_ID}
                aria-labelledby={tabId(selected)}
                // The space for the scroll bar is always there, so the columns stay in place.
                className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
              >
                <ToolPanel
                  report={report}
                  onlyChangeable={onlyChangeable}
                  realHome={overview.testHome === null}
                  pending={pending}
                  onChange={(skill, on) => changeSkill(report, skill, on)}
                />
              </div>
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
