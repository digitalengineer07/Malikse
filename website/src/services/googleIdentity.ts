const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let inFlightLoader: Promise<any> | null = null;

export function normalizeGoogleClientId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  if (trimmed.length < 10) return null;
  if (trimmed.includes("your-client-id") || trimmed.includes("YOUR_")) return null;
  return trimmed;
}

export function getEnvGoogleClientId(): string | null {
  const viteId =
    typeof import.meta !== "undefined"
      ? (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID ||
        (import.meta as any).env?.EXPO_PUBLIC_GOOGLE_CLIENT_ID
      : undefined;
  const procId =
    typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_GOOGLE_CLIENT_ID : undefined;
  return normalizeGoogleClientId(viteId) || normalizeGoogleClientId(procId);
}

/**
 * Ensures Google Identity Services (`window.google.accounts.id`) is loaded.
 * Safely awaits an existing async/defer tag or injects the GIS script on demand.
 */
export function ensureGoogleIdentityScript(timeoutMs = 8000): Promise<any> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Google Sign-In is only supported in a browser."));
  }

  const existingGis = (window as any).google?.accounts?.id;
  if (existingGis) {
    return Promise.resolve(existingGis);
  }

  if (inFlightLoader) {
    return inFlightLoader;
  }

  inFlightLoader = new Promise<any>((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poller);
      if (err) {
        inFlightLoader = null;
        reject(err);
      } else {
        resolve((window as any).google.accounts.id);
      }
    };

    const pollForGis = () => {
      if ((window as any).google?.accounts?.id) {
        finish();
        return true;
      }
      return false;
    };

    const timer = setTimeout(() => {
      if (!pollForGis()) {
        finish(
          new Error(
            "Google Sign-In library did not finish loading. Allow accounts.google.com and try again."
          )
        );
      }
    }, timeoutMs);

    const poller = setInterval(pollForGis, 100);

    let script = document.querySelector<HTMLScriptElement>(
      `script[src^="${GIS_SCRIPT_SRC}"]`
    );
    if (!script) {
      script = document.createElement("script");
      script.src = GIS_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => {
      // Wait briefly for synchronous initialization after script load
      if (!pollForGis()) {
        setTimeout(() => {
          if (!pollForGis()) {
            finish(
              new Error("Google Sign-In loaded unexpectedly without google.accounts.id.")
            );
          }
        }, 250);
      }
    };

    const onError = () => {
      finish(
        new Error(
          "Could not load Google Sign-In script. Check network/ad-blocker or Content-Security-Policy for accounts.google.com."
        )
      );
    };

    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
  });

  return inFlightLoader;
}
