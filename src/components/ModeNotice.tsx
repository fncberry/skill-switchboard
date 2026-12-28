import { useMessages } from "../i18n";

/** Always says whether switching changes a made-up home or the real settings. */
export function ModeNotice({ testHome }: { testHome: string | null }) {
  const text = useMessages();
  return (
    <div
      className={`m-2.5 mt-auto shrink-0 rounded-control border p-3 text-note max-wide:mt-2 max-wide:px-2.5 max-wide:py-1.5 ${
        testHome ? "border-line bg-test text-soft" : "border-real bg-real text-real-ink"
      }`}
    >
      <strong
        className={`mb-0.5 block text-body font-semibold max-wide:mr-2 max-wide:mb-0 max-wide:inline max-wide:text-small ${
          testHome ? "text-test-ink" : ""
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
