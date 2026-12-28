import React from "react";

const RELOAD_STAMP_KEY = "malikse_chunk_reload_at";
export const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk \S+ failed/i.test(
    message
  );
}

export function tryOneShotChunkReload(nowMs = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage?.getItem(RELOAD_STAMP_KEY);
    const last = raw ? Number(raw) : 0;
    if (Number.isFinite(last) && last > 0 && nowMs - last < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage?.setItem(RELOAD_STAMP_KEY, String(nowMs));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function clearChunkReloadFlag(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage?.removeItem(RELOAD_STAMP_KEY);
  } catch {
    // ignore storage restrictions
  }
}

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const chunkError = isChunkLoadError(error);
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Something unexpected interrupted this screen.";
    return {
      hasError: true,
      isChunkError: chunkError,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error("[MalikSe] Uncaught UI error:", error, info.componentStack);
    if (isChunkLoadError(error)) {
      tryOneShotChunkReload();
    }
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false, errorMessage: "" });
    }
  }

  handleReload = (): void => {
    clearChunkReloadFlag();
    if (typeof window !== "undefined") window.location.reload();
  };

  handleGoHome = (): void => {
    clearChunkReloadFlag();
    if (typeof window !== "undefined") window.location.assign("/home");
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <main
        role="alert"
        style={{
          minHeight: "70vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "32px 18px",
          background: "#faf6ee",
          color: "#14213d",
          fontFamily: '"Inter", "Manrope", system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: "100%",
            background: "#ffffff",
            border: "1px solid #ece6d9",
            borderRadius: 28,
            padding: "36px 28px",
            textAlign: "center",
            boxShadow: "0 1px 0 #ece6d9, 0 20px 40px -28px rgba(20, 33, 61, 0.45)",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "#fff3cc",
              color: "#14213d",
              display: "grid",
              placeItems: "center",
              margin: "0 auto 16px",
              fontSize: 24,
              fontWeight: 800,
            }}
          >
            !
          </div>
          <h1
            style={{
              margin: "0 0 8px",
              fontFamily: '"Fraunces", Georgia, serif',
              fontSize: 24,
              fontWeight: 700,
              color: "#14213d",
              lineHeight: 1.25,
            }}
          >
            {this.state.isChunkError
              ? "Updating MalikSe…"
              : "This screen ran into an issue"}
          </h1>
          <p
            style={{
              margin: "0 0 22px",
              fontSize: 14.5,
              lineHeight: 1.5,
              color: "#667085",
            }}
          >
            {this.state.isChunkError
              ? "A newer version of the page is available or a file failed to load. Reload to continue seamlessly."
              : "Reload the page or return home to keep browsing."}
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                minHeight: 44,
                padding: "0 22px",
                borderRadius: 999,
                border: 0,
                background: "#ffc21a",
                color: "#14213d",
                fontSize: 14,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Reload page
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              style={{
                minHeight: 44,
                padding: "0 22px",
                borderRadius: 999,
                border: "1.5px solid #ece6d9",
                background: "#ffffff",
                color: "#14213d",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Go Home
            </button>
          </div>
        </div>
      </main>
    );
  }
}

export default AppErrorBoundary;
