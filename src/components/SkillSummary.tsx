import { type ReactNode, useId, useState } from "react";
import type { Skill } from "../api";
import { type Messages, useMessages } from "../i18n";

interface Props {
  /** ID for the title, so that a switch can be named after it. */
  titleId: string;
  title: string;
  badge: string | null;
  skills: Skill[];
  /** Lines that are always shown below the description. */
  notes: string[];
  dimmed: boolean;
  /** Shown after a click, above the folders. */
  help?: string;
  /** Folders by heading. */
  folders: { label: string; skills: Skill[] }[];
}

/** What a skill is. Clicking it shows the whole description and the folders. */
export function SkillSummary(props: Props) {
  const { titleId, title, badge, skills, notes, dimmed, help, folders } = props;
  const text = useMessages();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const soft = dimmed ? "" : "text-ink-soft";
  const description = skills.find((skill) => skill.description)?.description;
  const problems = new Set(skills.flatMap(({ problem }) => problem ?? []));

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen(!open)}
        className="block w-full py-3 text-left"
      >
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span id={titleId} className="font-semibold">
            {title}
          </span>
          {badge && (
            <span className={`rounded-control border border-line px-1.5 text-small ${soft}`}>
              {badge}
            </span>
          )}
        </span>
        {description && (
          <Line className={`max-w-text ${soft} ${open ? "block" : "line-clamp-2"}`}>
            {description}
          </Line>
        )}
        {[...problems].map((problem) => (
          <Line key={problem} className="block text-warn">
            {text.problem[problem]}
          </Line>
        ))}
        {notes.map((note) => (
          <Line key={note} className={`block ${soft}`}>
            {note}
          </Line>
        ))}
      </button>

      <div id={detailsId} hidden={!open} className="mb-3 max-w-text text-small">
        {help && <p className="mb-1 text-ink-soft">{help}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3">
          {folders.map(({ label, skills }) => (
            <Folders key={label} label={label} skills={skills} />
          ))}
        </dl>
      </div>
    </>
  );
}

function Line({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`mt-0.5 text-small ${className}`}>{children}</span>;
}

function Folders({ label, skills }: { label: string; skills: Skill[] }) {
  return (
    <>
      <dt className="text-ink-soft">{label}</dt>
      <dd className="select-text">
        {skills
          .flatMap(({ locations }) => locations)
          .map((location) => (
            <span key={location} className="block">
              {location}
            </span>
          ))}
      </dd>
    </>
  );
}

/** Where a skill came from, such as "Plugin · tools". */
export const sourceLabel = (text: Messages, { source, plugin }: Skill) =>
  [text.source[source], plugin].filter(Boolean).join(" · ");
