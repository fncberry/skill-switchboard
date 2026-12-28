import { useCallback, useEffect, useState } from "react";
import { listTools, osLanguage, type ToolId, type ToolReport } from "./api";
import { PANEL_ID, tabId, ToolTabs } from "./components/ToolTabs";
import { ToolPanel } from "./components/ToolPanel";
import { type Language, messages, MessagesContext, pickLanguage } from "./i18n";
import { countSkills, TOOL_NAMES } from "./tools";

export function App() {
  const [language, setLanguage] = useState<Language>(() => pickLanguage(navigator.language));
  const [tools, setTools] = useState<ToolReport[] | null>(null);
  const [selected, setSelected] = useState<ToolId>("claude-code");
  const [onlyChangeable, setOnlyChangeable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const text = messages[language];

  const load = useCallback(async () => {
    setLoading(true);
    setAnnouncement("");
    try {
      setTools(await listTools());
      setFailure(null);
      return true;
    } catch (error) {
      setFailure(String(error));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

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
    if (await load()) setAnnouncement(text.refreshed);
  };

  const report = tools?.find(({ tool }) => tool === selected);
  const count = report?.installed ? countSkills(report) : null;

  return (
    <MessagesContext value={text}>
      <div className="flex h-full">
        {tools && <ToolTabs tools={tools} selected={selected} onSelect={setSelected} />}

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

          {failure && (
            <div role="alert" className="border-b border-line bg-warn-soft px-6 py-3 text-warn">
              <p className="font-semibold">{text.loadFailed}</p>
              <p className="mt-1 text-small">{failure}</p>
            </div>
          )}
          {!tools && !failure && <p className="px-6 py-5 text-ink-soft">{text.loading}</p>}
          {report && (
            <div
              key={selected}
              role="tabpanel"
              id={PANEL_ID}
              aria-labelledby={tabId(selected)}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <ToolPanel report={report} onlyChangeable={onlyChangeable} />
            </div>
          )}
          <p role="status" className="sr-only">
            {announcement}
          </p>
        </main>
      </div>
    </MessagesContext>
  );
}
