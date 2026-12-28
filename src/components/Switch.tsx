interface Props {
  on: boolean;
  /** ID of the element that names the skill. */
  labelledBy: string;
  onChange: (on: boolean) => void;
}

export function Switch({ on, labelledBy, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!on)}
      className={`my-0.5 flex h-5 w-9 shrink-0 items-center rounded-switch border px-0.5 ${
        on ? "justify-end border-accent bg-accent" : "border-ink-soft"
      }`}
    >
      <span className={`size-3.5 rounded-switch ${on ? "bg-surface" : "bg-ink-soft"}`} />
    </button>
  );
}
