import { useCallback, useRef, useState } from "react";
import {
  type ChangeError,
  listTools,
  type Overview,
  restoreSettings,
  setEnabled,
  setTheme,
  type Skill,
  type Theme,
  type ToolId,
  type ToolReport,
} from "./api";

export interface Failure {
  /** Null when restoring a backup failed. */
  skill: string | null;
  settingsFile: string;
  error: ChangeError;
}

/** The lists from Rust, and the only place that asks Rust to change something. */
export function useSkills() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** What the user asked for, by skill ID, until Rust has answered. */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  /** The theme the user picked, until Rust has saved it. */
  const [pickedTheme, setPickedTheme] = useState<Theme | null>(null);
  const [restoring, setRestoring] = useState(false);
  /** The last failed change of each tool, until it is closed or tried again. */
  const [failures, setFailures] = useState<Partial<Record<ToolId, Failure>>>({});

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
    setFailures({});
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

  const closeFailure = (tool: ToolId) => setFailures(({ [tool]: _, ...others }) => others);

  /** Runs one change in Rust and shows the result. Resolves to false when it failed. */
  const apply = (report: ToolReport, skill: string | null, run: () => Promise<Overview>) => {
    closeFailure(report.tool);
    return inOrder(async () => {
      try {
        setOverview(await run());
        return true;
      } catch (error) {
        const { settingsFile } = report;
        const failure = { skill, settingsFile, error: asChangeError(error) };
        setFailures((now) => ({ ...now, [report.tool]: failure }));
        // The files may differ from what we showed, so read them again.
        await listTools().then(setOverview, () => {});
        return false;
      }
    });
  };

  /** Shows the new state at once, and the real one when Rust has answered. */
  const change = async (report: ToolReport, skill: Skill, on: boolean) => {
    setPending((now) => ({ ...now, [skill.id]: on }));
    const done = await apply(report, skill.name, () => setEnabled(skill.id, on));
    setPending(({ [skill.id]: _, ...others }) => others);
    return done;
  };

  const restore = async (report: ToolReport) => {
    setRestoring(true);
    const done = await apply(report, null, () => restoreSettings(report.tool));
    setRestoring(false);
    return done;
  };

  /** Shows the theme at once, and the old one again when this rejects. */
  const changeTheme = async (theme: Theme) => {
    setPickedTheme(theme);
    try {
      await inOrder(() => setTheme(theme));
      setOverview((now) => now && { ...now, theme });
    } finally {
      // Another one may have been picked meanwhile.
      setPickedTheme((now) => (now === theme ? null : now));
    }
  };

  return {
    overview: overview && { ...overview, theme: pickedTheme ?? overview.theme },
    loading,
    loadError,
    pending,
    restoring,
    failures,
    load,
    change,
    restore,
    changeTheme,
    closeFailure,
  };
}

/** Tauri itself reports its own problems as plain text. */
function asChangeError(error: unknown): ChangeError {
  return typeof error === "object" && error !== null && "kind" in error
    ? (error as ChangeError)
    : { kind: "failed", file: "", message: String(error) };
}
