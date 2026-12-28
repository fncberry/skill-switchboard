interface Props {
  on: boolean;
  /** ID of the element that names the skill. */
  labelledBy: string;
  /** ID of the element that says why it cannot be switched, if so. */
  lockedBy: string | null;
  onChange: (on: boolean) => void;
}

export function Switch({ on, labelledBy, lockedBy, onChange }: Props) {
  return (
    // aria-disabled keeps it reachable by keyboard, so the reason can be read.
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-describedby={lockedBy ?? undefined}
      aria-disabled={lockedBy !== null}
      onClick={() => lockedBy === null && onChange(!on)}
      className={`my-0.5 flex h-5 w-9 shrink-0 items-center rounded-switch border px-0.5 aria-disabled:opacity-50 ${
        on ? "justify-end border-accent bg-accent" : "border-ink-soft"
      }`}
    >
      <span className={`size-3.5 rounded-switch ${on ? "bg-surface" : "bg-ink-soft"}`} />
    </button>
  );
}
