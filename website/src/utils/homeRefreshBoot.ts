export function isHomePathname(path: string): boolean {
  const clean = (path || "/").replace(/\/+$/, "") || "/";
  return clean === "/" || clean === "/home";
}

function readInitialNavigationType(): string {
  if (typeof window === "undefined" || typeof performance === "undefined") return "navigate";
  try {
    const entries = performance.getEntriesByType?.("navigation") as
      | PerformanceNavigationTiming[]
      | undefined;
    if (entries && entries.length > 0 && entries[0]?.type) {
      return entries[0].type;
    }
    const legacy = (performance as Performance & { navigation?: { type?: number } }).navigation;
    if (legacy?.type === 1) return "reload";
  } catch {
    // Ignore unsupported Navigation Timing API environments
  }
  return "navigate";
}

const INITIAL_ENTRY_PATH =
  typeof window !== "undefined" ? (window.location.pathname.replace(/\/+$/, "") || "/") : "";
const INITIAL_NAVIGATION_TYPE = readInitialNavigationType();
let homeShowcasePopupConsumed = false;

export function getInitialEntryPath(): string {
  return INITIAL_ENTRY_PATH;
}

export function getHomeShowcaseBootSnapshot() {
  return {
    initialPathname: INITIAL_ENTRY_PATH,
    navigationType: INITIAL_NAVIGATION_TYPE,
    hasConsumed: homeShowcasePopupConsumed,
  };
}

export function consumeHomeShowcasePopup(): void {
  homeShowcasePopupConsumed = true;
}

export function shouldOpenHomeShowcasePopup(params: {
  currentPathname: string;
  initialPathname: string;
  navigationType: string;
  hasConsumed: boolean;
  viewportWidth?: number;
}): boolean {
  const isMobileViewport =
    typeof params.viewportWidth === "number" && params.viewportWidth < 768;
  return (
    !isMobileViewport &&
    !params.hasConsumed &&
    params.navigationType === "reload" &&
    isHomePathname(params.initialPathname) &&
    isHomePathname(params.currentPathname)
  );
}
