import { useEffect, useRef } from "react";

/**
 * When the element with the focus goes away, such as a notice that is closed, the
 * keyboard would start over at the top of the window. This moves the focus to the
 * selected line instead, or to the selected tab if there is none.
 */
export function useKeepFocus() {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const remember = ({ target }: FocusEvent) => (last.current = target as Element);
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, []);
  // Without a list of dependencies, because anything can take an element away.
  useEffect(() => {
    if (!last.current || last.current.isConnected) return;
    if (document.activeElement !== document.body) return;
    const line = document.querySelector<HTMLElement>("main [aria-current]");
    const tab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    (line ?? tab)?.focus({ preventScroll: true });
  });
}
