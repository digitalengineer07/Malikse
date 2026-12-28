import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppErrorBoundary, {
  CHUNK_RELOAD_COOLDOWN_MS,
  isChunkLoadError,
  tryOneShotChunkReload,
} from "./AppErrorBoundary";

function installMockWindow() {
  const store = new Map<string, string>();
  const reload = vi.fn();
  const mockWindow = {
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    location: { reload, assign: vi.fn() },
  };
  vi.stubGlobal("window", mockWindow);
  return { store, reload };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AppErrorBoundary & chunk recovery", () => {
  it("detects dynamic-import and stale-chunk errors", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/foo.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/foo.css"))).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of null"))).toBe(false);
  });

  it("reloads once per cooldown window to prevent infinite reload loops", () => {
    const { reload } = installMockWindow();
    const t0 = 1_700_000_000_000;
    expect(tryOneShotChunkReload(t0)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    expect(tryOneShotChunkReload(t0 + 5_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    expect(tryOneShotChunkReload(t0 + CHUNK_RELOAD_COOLDOWN_MS + 1)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("renders children when healthy and renders friendly recovery UI on error", () => {
    const okHtml = renderToStaticMarkup(
      React.createElement(AppErrorBoundary, null, React.createElement("div", null, "Healthy")),
    );
    expect(okHtml).toContain("Healthy");

    const instance = new AppErrorBoundary({ children: null });
    instance.state = AppErrorBoundary.getDerivedStateFromError(
      new Error("Failed to fetch dynamically imported module"),
    );
    const errHtml = renderToStaticMarkup(instance.render() as React.ReactElement);
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain("Updating MalikSe");
    expect(errHtml).toContain("Reload page");
    expect(errHtml).toContain("Go Home");
  });
});
