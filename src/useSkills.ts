import { useCallback, useRef, useState } from "react";
import {
  asChangeError,
  type ChangeError,
  listTools,
  type Overview,
  previewPreset,
  restoreSettings,
  setEnabled,
  setPinned,
  setTheme,
  type Theme,
  type ToolId,
  type ToolReport,
} from "./api";
import { isPlugin, type Pending, type Switchable } from "./tools";

export interface Failure {
  /** Null when restoring a backup failed. */
  item: Switchable | null;
  settingsFile: string;
  error: ChangeError;
}

/** The lists from Rust, and the only place that asks Rust to change something. */
export function useSkills() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** What the user asked for until Rust has answered. */
  const [pending, setPending] = useState<Pending>({});
  /** The theme the user picked, until Rust has saved it. */
  const [picked, setPicked] = useState<{ theme: Theme } | null>(null);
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
  const apply = (report: ToolReport, item: Switchable | null, run: () => Promise<Overview>) => {
    closeFailure(report.tool);
    return inOrder(async () => {
      try {
        setOverview(await run());
        return true;
      } catch (error) {
        const { settingsFiles, lastBackup } = report;
        const settingsFile = item
          ? settingsFiles[isPlugin(item) ? "plugins" : "skills"]
          : (lastBackup?.files.join(", ") ?? "");
        const failure = { item, settingsFile, error: asChangeError(error) };
        setFailures((now) => ({ ...now, [report.tool]: failure }));
        // The files may differ from what we showed, so read them again.
        await listTools().then(setOverview, () => {});
        return false;
      }
    });
  };

  /** Shows the new state at once, and the real one when Rust has answered. */
  const change = async (report: ToolReport, item: Switchable, on: boolean) => {
    const ids = [item.id];
    // The skills of a plugin go with it.
    if (isPlugin(item)) {
      ids.push(...report.skills.filter(({ plugin }) => plugin === item.name).map(({ id }) => id));
    }
    const wishes = Object.fromEntries(ids.map((id) => [id, on]));
    setPending((now) => ({ ...now, ...wishes }));
    const done = await apply(report, item, () => setEnabled(item.id, on));
    setPending((now) =>
      Object.fromEntries(Object.entries(now).filter(([id]) => !ids.includes(id))),
    );
    return done;
  };

  /** Runs a job in Rust and shows the lists it answers with. Rejects when it failed. */
  const run = (job: () => Promise<Overview>) =>
    inOrder(async () => {
      try {
        const overview = await job();
        setOverview(overview);
        return overview;
      } catch (error) {
        // Something else may have changed, so read the lists again.
        await listTools().then(setOverview, () => {});
        throw error;
      }
    });

  const pin = (ids: string[], on: boolean) => run(() => setPinned(ids, on));

  /** What a preset would do. Null if nobody wants to know any more when it is its turn. */
  const look = useCallback(
    (id: string, isWanted: () => boolean) =>
      inOrder(async () => (isWanted() ? previewPreset(id) : null)),
    [inOrder],
  );

  const restore = async (report: ToolReport) => {
    setRestoring(true);
    const done = await apply(report, null, () => restoreSettings(report.tool));
    setRestoring(false);
    return done;
  };

  /** Shows the theme at once, and the old one again when this rejects. */
  const changeTheme = async (theme: Theme) => {
    const pick = { theme };
    setPicked(pick);
    try {
      await inOrder(() => setTheme(theme));
      setOverview((now) => now && { ...now, theme });
    } finally {
      // Another one may have been picked meanwhile.
      setPicked((now) => (now === pick ? null : now));
    }
  };

  return {
    overview: overview && { ...overview, theme: picked?.theme ?? overview.theme },
    loading,
    loadError,
    pending,
    restoring,
    failures,
    load,
    change,
    run,
    pin,
    look,
    restore,
    changeTheme,
    closeFailure,
  };
}
