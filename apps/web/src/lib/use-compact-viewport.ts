"use client";

import { useSyncExternalStore } from "react";

/** Phones and small tablets use the compact roster view. */
export const COMPACT_VIEWPORT_QUERY = "(max-width: 760px)";

function subscribe(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const mediaQuery = window.matchMedia(COMPACT_VIEWPORT_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
}

function getServerSnapshot() {
  // The roster starts in its loading state, so the desktop table is not
  // painted before the client resolves the breakpoint.
  return false;
}

export function useCompactViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
