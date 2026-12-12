import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MaterialIcons } from "@/web/icons";

const queueViews = ["all", "awaiting", "advisor_queue", "verifier_queue", "recent", "history"];

export default function QueueStatusFilter({ value, labels, onChange }: {
  value: string; labels: Record<string, string>; onChange: (value: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const term = useRef({ text: "", time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value);
  const [position, setPosition] = useState({ above: false, height: 340 });
  const groups = [
    { label: "Queue views", keys: queueViews.filter(key => Object.hasOwn(labels, key)) },
    { label: "Listing status", keys: Object.keys(labels).filter(key => !queueViews.includes(key)) },
  ];
  const keys = groups.flatMap(group => group.keys);
  const label = (key: string) => key === "all" ? "All statuses" : labels[key];

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const rect = button.current!.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 84;
      const flip = below < 280 && above > below;
      const height = Math.min(340, Math.max(80, flip ? above : below));
      setPosition(old => old.above === flip && old.height === height ? old : { above: flip, height });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const panel = list.current;
    const option = document.getElementById(id + "-" + active);
    if (!open || !panel || !option) return;
    const box = panel.getBoundingClientRect(), row = option.getBoundingClientRect();
    if (row.top < box.top + 6) panel.scrollTop += row.top - box.top - 6;
    else if (row.bottom > box.bottom - 6) panel.scrollTop += row.bottom - box.bottom + 6;
  }, [open, active, id, position.height]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function choose(key: string) {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
    if (key !== value) onChange(key);
  }
  function keyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const key = event.key;
    if (key === "Tab" || key === "Escape") {
      if (open && key === "Escape") event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const index = keys.indexOf(open ? active : value);
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else { setActive(value); setOpen(true); }
      return;
    }
    let target: string | undefined;
    if (key === "ArrowDown") target = keys[Math.min(index + 1, keys.length - 1)];
    else if (key === "ArrowUp") target = keys[Math.max(index - 1, 0)];
    else if (key === "Home") target = keys[0];
    else if (key === "End") target = keys[keys.length - 1];
    else if (key.length === 1) {
      const now = Date.now();
      const char = key.toLowerCase();
      const prefix = now - term.current.time < 700 && term.current.text !== char ? term.current.text + char : char;
      term.current = { text: prefix, time: now };
      target = [...keys.slice(index + 1), ...keys.slice(0, index + 1)].find(k => label(k).toLowerCase().startsWith(prefix));
    } else return;
    event.preventDefault();
    if (target) { setActive(target); setOpen(true); }
  }
  return <div className="vq-filter" ref={root}>
    <button ref={button} type="button" role="combobox" className="vq-filter-trigger"
      aria-label={`Filter status, ${label(value)}`} aria-expanded={open} aria-controls={id}
      aria-haspopup="listbox" aria-activedescendant={open ? id + "-" + active : undefined}
      onBlur={() => setOpen(false)} onKeyDown={keyDown}
      onClick={() => { setActive(value); setOpen(!open); }}>
      <span className="vq-filter-icon"><MaterialIcons name="filter-list" size={18} color="currentColor" /></span>
      <span>{label(value)}</span><MaterialIcons name="expand-more" size={20} color="currentColor" />
    </button>
    {open && <div ref={list} id={id} role="listbox" aria-label="Filter status" className="vq-filter-list site-scrollbar"
      data-above={position.above} style={{ maxHeight: position.height }}
      onMouseDown={event => event.preventDefault()}>
      {groups.map(group => <div role="group" aria-label={group.label} key={group.label}>
        <div className="vq-filter-caption" aria-hidden="true">{group.label}</div>
        {group.keys.map(key => <div role="option" id={id + "-" + key} key={key} aria-selected={key === value}
          data-active={key === active} onClick={() => choose(key)}>
          {label(key)}{key === value && <MaterialIcons name="check" size={18} color="currentColor" />}
        </div>)}
      </div>)}
    </div>}
  </div>;
}
