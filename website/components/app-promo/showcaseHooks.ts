import { useLayoutEffect, useState, type RefObject } from "react";

// The progress animation is also the clock. Pausing it preserves the remaining time.
export function usePhoneAutoplay(count: number) {
  const [state, setState] = useState({ index: 0, cycle: 0 });
  const select = (index: number) =>
    setState((prev) => ({ index, cycle: prev.cycle + 1 }));
  const advance = () => select((state.index + 1) % count);
  return { ...state, select, advance };
}
export function useParallax(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stage = el.querySelector<HTMLElement>(".stage")!;
    const fit = () => {
      const scale = Math.min(1, el.clientWidth / 560);
      stage.style.transform = "scale(" + scale + ")";
      el.style.height = 600 * scale + "px";
      stage.style.setProperty("--hit", 44 / (scale || 1) + "px");
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    const enabled = matchMedia(
      "(pointer:fine) and (prefers-reduced-motion:no-preference)",
    );
    const move = (e: PointerEvent) => {
      if (!enabled.matches || e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      stage.style.setProperty(
        "--mx",
        String((2 * (e.clientX - r.left)) / r.width - 1),
      );
      stage.style.setProperty(
        "--my",
        String((2 * (e.clientY - r.top)) / r.height - 1),
      );
    };
    const reset = () => {
      stage.style.removeProperty("--mx");
      stage.style.removeProperty("--my");
    };
    enabled.addEventListener("change", reset);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", reset);
    return () => {
      observer.disconnect();
      enabled.removeEventListener("change", reset);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", reset);
    };
  }, [ref]);
}
