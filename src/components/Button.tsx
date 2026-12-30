import type { ComponentProps } from "react";

export const Button = (props: ComponentProps<"button">) => (
  <button
    type="button"
    {...props}
    // Dimmed is for what cannot be done now. A button that only waits looks as always.
    className="shrink-0 rounded-control border border-edge bg-page px-3 py-1.5 text-small whitespace-nowrap text-ink hover:bg-hover data-dimmed:border-line data-dimmed:text-off data-dimmed:hover:bg-page"
  />
);
