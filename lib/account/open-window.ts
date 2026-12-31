// Google's window when an ad blocker has taken `window.open` away. AdBlock does
// it on every *.vercel.app address (seen 2026-12-31): Firebase then failed on a
// bare TypeError. A real link still opens a tab, and it is Firebase's own way in
// an iPhone's installed app; its helper page answers through a hidden frame, so
// it does not need the window's handle.

/** Back on Mila for this long without an answer: the student gave up. */
const GIVEN_UP_MS = 8_000;

interface Handle {
  readonly closed: boolean;
  focus(): void;
  close(): void;
}

/**
 * What Firebase polls instead of a real window: « closed » once the page has
 * lost the focus, found it again and kept it a while.
 */
export const linkHandle = (hasFocus: () => boolean, now: () => number): Handle => {
  let left = false;
  let backAt: number | null = null;
  return {
    get closed() {
      if (!hasFocus()) {
        left = true;
        backAt = null;
        return false;
      }
      if (!left) return false;
      backAt ??= now();
      return now() - backAt >= GIVEN_UP_MS;
    },
    focus() {},
    close() {}
  };
};

const openLink = (url?: string | URL, target?: string): Handle => {
  const link = document.createElement("a");
  link.href = String(url ?? "");
  link.target = target || "_blank";
  // Keeps the opener, which lets Google's page close itself at the end.
  link.rel = "opener";
  document.body.append(link);
  link.click();
  link.remove();
  return linkHandle(() => document.hasFocus(), () => Date.now());
};

/** Runs `task` with a `window.open` that works, the page's own if it is there. */
export const withWindowOpen = async <T>(task: () => Promise<T>): Promise<T> => {
  if (typeof window.open === "function") {
    return task();
  }
  const before = Object.getOwnPropertyDescriptor(window, "open");
  Object.defineProperty(window, "open", { value: openLink, configurable: true, writable: true });
  try {
    return await task();
  } finally {
    if (before) {
      Object.defineProperty(window, "open", before);
    } else {
      delete (window as { open?: unknown }).open;
    }
  }
};
