import type { ReactNode } from "react";
// As files, because the security policy of the window refuses pictures inside of the code.
import antigravity from "../logos/antigravity.svg?no-inline";
import claude from "../logos/claude.svg?no-inline";
import openaiBlack from "../logos/openai-black.svg?no-inline";
import openaiWhite from "../logos/openai-white.svg?no-inline";
import type { View } from "../tools";

/**
 * All are drawn for a square of 20 by 20 with lines of the same width. Those of the tools are
 * our own: a talk about code, a codex, and something that floats. The list needs drawings
 * whose color says what is on, and nobody may change the color of the logos (see SPEC.md).
 */
export const DRAWINGS: Record<View, ReactNode> = {
  all: (
    <>
      <rect x="2.75" y="2.75" width="5.75" height="5.75" rx="1.5" />
      <rect x="11.5" y="2.75" width="5.75" height="5.75" rx="1.5" />
      <rect x="2.75" y="11.5" width="5.75" height="5.75" rx="1.5" />
      <rect x="11.5" y="11.5" width="5.75" height="5.75" rx="1.5" />
    </>
  ),
  "claude-code": (
    <>
      <path d="M5.5 3h9a2.75 2.75 0 0 1 2.75 2.75v5.5A2.75 2.75 0 0 1 14.5 14h-4L7 17v-3H5.5a2.75 2.75 0 0 1-2.75-2.75v-5.5A2.75 2.75 0 0 1 5.5 3Z" />
      <path d="M8.4 6.4 6.3 8.5l2.1 2.1m3.2-4.2 2.1 2.1-2.1 2.1" />
    </>
  ),
  codex: (
    <path d="M10 5.6c-1.6-1.3-4-1.85-7.25-1.85v11c3.25 0 5.65.55 7.25 1.85 1.6-1.3 4-1.85 7.25-1.85v-11C14 3.75 11.6 4.3 10 5.6Zm0 0v11" />
  ),
  antigravity: (
    <>
      <circle cx="10" cy="10" r="4.75" />
      <path d="M5.2 12.2C3 13.9 1.8 15.4 2.3 16.1c.8 1.1 5-.9 9.3-4.3s7-7 6.2-8.1c-.5-.7-2.4-.2-4.9 1.1" />
    </>
  ),
  presets: (
    <>
      <rect x="2.75" y="3" width="14.5" height="6" rx="3" />
      <circle cx="14.1" cy="6" r=".75" fill="currentColor" />
      <rect x="2.75" y="11" width="14.5" height="6" rx="3" />
      <circle cx="5.9" cy="14" r=".75" fill="currentColor" />
    </>
  ),
  settings: (
    <>
      <path d="M8.4 4.63 8.76 2.76h2.48l.36 1.87 1.07.44 1.57-1.07 1.76 1.76-1.07 1.57.44 1.07 1.87.36v2.48l-1.87.36-.44 1.07 1.07 1.57-1.76 1.76-1.57-1.07-1.07.44-.36 1.87H8.76l-.36-1.87-1.07-.44-1.57 1.07L4 14.24l1.07-1.57-.44-1.07-1.87-.36V8.76l1.87-.36.44-1.07L4 5.76 5.76 4l1.57 1.07Z" />
      <circle cx="10" cy="10" r="2.4" />
    </>
  ),
};

/** What `DRAWINGS` need around them. */
export const LINES = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/**
 * The logos exactly as their owners offer them (see src/logos/README.md). Without a line here,
 * a tab shows our own drawing. The files have a different amount of empty space around the
 * logo. It may not be cut off, so `size` makes up for it.
 */
const LOGOS: Partial<Record<View, { file: string; inTheDark?: string; size: string }>> = {
  "claude-code": { file: claude, size: "" },
  codex: { file: openaiBlack, inTheDark: openaiWhite, size: "scale-200" },
  antigravity: { file: antigravity, size: "scale-120" },
};

interface Props {
  view: View;
  className: string;
}

/** For the tabs on the left. */
export function ViewIcon({ view, className }: Props) {
  const logo = LOGOS[view];
  if (logo) {
    return (
      <picture className={className}>
        {logo.inTheDark && (
          <source media="(prefers-color-scheme: dark)" srcSet={logo.inTheDark} />
        )}
        <img src={logo.file} alt="" draggable={false} className={`size-full ${logo.size}`} />
      </picture>
    );
  }
  return <Drawing view={view} className={className} strokeWidth="1.5" />;
}

/** Shows in a tab with a logo which drawing stands for that tool in the list. */
export function ListIcon({ view, className }: Props) {
  return LOGOS[view] && <Drawing view={view} className={className} strokeWidth="1.75" />;
}

function Drawing({ view, ...look }: Props & { strokeWidth: string }) {
  return (
    <svg viewBox="0 0 20 20" {...LINES} aria-hidden="true" {...look}>
      {DRAWINGS[view]}
    </svg>
  );
}
