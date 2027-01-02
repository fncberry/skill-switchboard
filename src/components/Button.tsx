import type { ComponentProps } from "react";

const LOOKS = {
  plain: "border-edge bg-page text-ink hover:bg-hover",
  primary:
    "border-on bg-on text-on-ink hover:border-on-hover hover:bg-on-hover forced-color-adjust-none",
  danger:
    "border-bad bg-bad text-page hover:border-bad-hover hover:bg-bad-hover forced-color-adjust-none",
  // What cannot be done now.
  dimmed: "border-line bg-page text-off",
};

interface Props extends ComponentProps<"button"> {
  /**
   * "primary" is for what a page is there for, so there is only one of them at a time.
   * "danger" is for the answer that deletes something, not for the button that asks.
   */
  look?: "plain" | "primary" | "danger";
  /** For what cannot be done now. A button that only waits looks as always. */
  dimmed?: boolean;
}

export const Button = ({ look = "plain", dimmed = false, ...props }: Props) => (
  <button
    type="button"
    {...props}
    className={`shrink-0 rounded-control border px-3 py-1.5 text-small whitespace-nowrap ${LOOKS[dimmed ? "dimmed" : look]}`}
  />
);
