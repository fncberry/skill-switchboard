import { useMessages } from "../i18n";

/** Always says whether switching changes a made-up home or the real settings. */
export function ModeNotice({ testHome }: { testHome: string | null }) {
  const text = useMessages();
  return (
    <p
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
