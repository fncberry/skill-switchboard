import { useMessages } from "../i18n";

/** Always says whether switching changes a made-up home or the real settings. */
export function ModeNotice({ testHome }: { testHome: string | null }) {
  const text = useMessages();
  return (
    <div
      className={`rounded-control border p-3 text-note max-wide:px-2.5 max-wide:py-1.5 ${
        testHome ? "border-line bg-page text-soft" : "border-ink bg-ink text-page"
      }`}
    >
      <strong
        className={`mb-0.5 block text-body font-semibold max-wide:mr-2 max-wide:mb-0 max-wide:inline max-wide:text-small ${
          testHome ? "text-on" : ""
        }`}
      >
        {testHome ? text.testMode : text.realMode}
      </strong>
      {testHome ? (
        <>
          {text.testModeHelp} <span className="block select-text max-wide:inline">{testHome}</span>
        </>
      ) : (
        text.realHome
      )}
    </div>
  );
}
