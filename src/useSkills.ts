import { useCallback, useRef, useState } from "react";
import {
  listTools,
  type Overview,
  setEnabled,
  type Skill,
  type SwitchError,
  type ToolReport,
} from "./api";

export interface SwitchFailure {
  skill: string;
  settingsFile: string;
  error: SwitchError;
}

/** The lists from Rust, and the only place that asks Rust to change something. */
export function useSkills() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** What the user asked for, by skill ID, until Rust has answered. */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState<SwitchFailure | null>(null);

  // Every answer describes all skills. One at a time, so that an older answer
  // cannot replace a newer one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inOrder = useCallback(<T>(job: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(job);
    queue.current = result.catch(() => {});
    return result;
  }, []);

  /** Resolves to false when it failed. */
  const load = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      setOverview(await inOrder(listTools));
      setLoadError(null);
      return true;
    } catch (error) {
      setLoadError(String(error));
      return false;
    } finally {
      setLoading(false);
    }
  }, [inOrder]);

  /** Shows the new state at once, and the real one when Rust has answered. */
  const change = async (report: ToolReport, skill: Skill, on: boolean) => {
    setFailure(null);
    setPending((now) => ({ ...now, [skill.id]: on }));
    const done = await inOrder(async () => {
      try {
        setOverview(await setEnabled(skill.id, on));
        return true;
      } catch (error) {
        setFailure({
          skill: skill.name,
          settingsFile: report.settingsFile,
          error: asSwitchError(error),
        });
        // The files may differ from what we showed, so read them again.
        await listTools().then(setOverview, () => {});
        return false;
      }
    });
    setPending(({ [skill.id]: _, ...others }) => others);
    return done;
  };

  return { overview, loading, loadError, pending, failure, load, change };
}

/** Tauri itself reports its own problems as plain text. */
function asSwitchError(error: unknown): SwitchError {
  return typeof error === "object" && error !== null && "kind" in error
    ? (error as SwitchError)
    : { kind: "failed", file: "", message: String(error) };
}
