import { MaterialIcons } from "@/web/icons";
import { useEffect, useId, useRef, useState } from "react";
import "./ExploreBudgetDropdown.css";

const options = [
  { value: "", label: "Any budget" },
  { value: "2500000", label: "Up to ₹25 lakh" },
  { value: "5000000", label: "Up to ₹50 lakh" },
  { value: "10000000", label: "Up to ₹1 crore" },
  { value: "25000000", label: "Up to ₹2.5 crore" },
  { value: "50000000", label: "Up to ₹5 crore" },
];

export default function ExploreBudgetDropdown({ value, onChange, fullWidth }: {
  value: string;
  onChange: (value: string) => void;
  fullWidth: boolean;
}) {
  return <ChoiceDropdown
    heading="Maximum budget"
    value={value}
    options={options}
    onChange={onChange}
    icon="payments"
    fullWidth={fullWidth}
    fallbackLabel={`Up to ₹${Number(value).toLocaleString("en-IN")}`}
  />;
}

export function ChoiceDropdown<T extends string>({
  heading, value, options, onChange, icon, fullWidth = true, fallbackLabel,
}: {
  heading: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  icon?: string;
  fullWidth?: boolean;
  fallbackLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const label = options.find((option) => option.value === value)?.label ?? fallbackLabel ?? "";

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  return (
    <div
      ref={root}
      className="explore-budget"
      data-full-width={fullWidth}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="explore-budget-trigger"
        data-filtered={Boolean(value)}
        aria-label={`${heading}, ${label}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        {icon && <MaterialIcons name={icon} size={17} />}
        <span className="explore-budget-value">{label}</span>
        <MaterialIcons name={open ? "keyboard-arrow-up" : "keyboard-arrow-down"} size={18} />
      </button>
      {open && (
        <div id={panelId} className="explore-budget-panel" role="group" aria-label={heading}>
          <div className="explore-budget-heading">{heading}</div>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              {option.label}
              {option.value === value && <MaterialIcons name="check" size={17} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
