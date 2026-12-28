import { useTip } from "./useTip";

interface Props {
  on: boolean;
  /** ID of the element that names the skill. */
  labelledBy: string;
  /** Something to know before switching, or why it cannot be switched. */
  hint: string | null;
  disabled: boolean;
  onChange: (on: boolean) => void;
}

export function Switch({ on, labelledBy, hint, disabled, onChange }: Props) {
  const { trigger, tip } = useTip(hint);

  return (
    <>
      {/* aria-disabled keeps it reachable by keyboard, so the hint can be read. */}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelledBy}
        aria-disabled={disabled}
        {...trigger}
        onClick={() => !disabled && onChange(!on)}
        className={`my-0.5 flex h-5 w-9 shrink-0 items-center rounded-switch border px-0.5 aria-disabled:opacity-50 ${
          on ? "justify-end border-accent bg-accent" : "border-ink-soft"
        }`}
      >
        <span className={`size-3.5 rounded-switch ${on ? "bg-surface" : "bg-ink-soft"}`} />
      </button>
      {tip}
    </>
  );
}
