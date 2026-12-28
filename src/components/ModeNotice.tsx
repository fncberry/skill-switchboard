import { useMessages } from "../i18n";

export const MODE_NOTICE_ID = "mode-notice";

/** Always says whether switching changes a made-up home or nothing at all. */
export function ModeNotice({ testHome }: { testHome: string | null }) {
  const text = useMessages();
  return (
    <p
      id={MODE_NOTICE_ID}
      className={`border-b border-line px-6 py-2 text-small ${
        testHome ? "bg-accent-soft text-accent" : "bg-side text-ink-soft"
      }`}
    >
      {testHome ? (
        <>
          <strong className="mr-2 font-semibold">{text.testMode}</strong>
          {text.testModeHelp}{" "}
          <span className="select-text">{testHome}</span>
        </>
      ) : (
        text.realHome
      )}
    </p>
  );
}
