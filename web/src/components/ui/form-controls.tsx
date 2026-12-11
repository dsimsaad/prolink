"use client";

import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, ChevronDown } from "lucide-react";
import { cn } from "@/components/ui/cn";

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  helperText?: string;
  error?: string | null;
  rightSlot?: ReactNode;
  className?: string;
  children: (props: {
    id: string;
    describedBy?: string;
    hasError: boolean;
  }) => ReactNode;
}

export function FormField({
  label,
  htmlFor,
  required,
  error,
  rightSlot,
  className,
  children,
}: FormFieldProps) {
  const generatedId = useId();
  const fieldId = htmlFor ?? generatedId;
  const errorId = `${fieldId}-error`;
  const hasError = Boolean(error && error.trim().length > 0);
  const describedBy = hasError ? errorId : undefined;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={fieldId}
          className="block text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text)]"
        >
          {label}
          {required && (
            <span className="ms-0.5 text-[var(--danger)]" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {rightSlot}
      </div>

      {children({ id: fieldId, describedBy, hasError })}

      {hasError && (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 text-[13px] font-medium text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-2xl border-[1.5px] bg-[var(--surface-tint)] px-4 text-sm text-[var(--text)] placeholder:text-[var(--muted)] shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_4%,_transparent)] transition-all duration-150 hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-white)] focus:border-[var(--brand)] focus:bg-[var(--surface-white)] focus:outline-none focus:ring-4 focus:ring-[var(--brand)]/12 disabled:cursor-not-allowed disabled:border-[var(--border)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-muted)] disabled:shadow-none";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { hasError, className, ...props },
  ref
) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        CONTROL_BASE,
        "min-h-[44px] py-2.5",
        hasError
          ? "border-[var(--danger)] bg-[var(--danger-soft)] focus:border-[var(--danger)] focus:ring-[var(--danger)]/12"
          : "border-[var(--border)]",
        className
      )}
      {...props}
    />
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ hasError, className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          CONTROL_BASE,
          "py-3 leading-relaxed",
          hasError
            ? "border-[var(--danger)] bg-[var(--danger-soft)] focus:border-[var(--danger)] focus:ring-[var(--danger)]/12"
            : "border-[var(--border)]",
          className
        )}
        {...props}
      />
    );
  }
);

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function parseSelectOptions(children: ReactNode, group?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{
      value?: string | number;
      disabled?: boolean;
      label?: string;
      children?: ReactNode;
    }>;
    if (el.type === "option") {
      const text = extractText(el.props.children);
      const val = el.props.value !== undefined ? String(el.props.value) : text;
      result.push({
        value: val,
        label: text,
        disabled: Boolean(el.props.disabled),
        group,
      });
    } else if (el.type === "optgroup") {
      result.push(...parseSelectOptions(el.props.children, el.props.label));
    } else if (el.props && el.props.children !== undefined) {
      result.push(...parseSelectOptions(el.props.children, group));
    }
  });
  return result;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    hasError,
    className,
    children,
    value,
    defaultValue,
    onChange,
    disabled,
    id,
    name,
    required,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedBy,
    "aria-labelledby": ariaLabelledBy,
    ...restProps
  },
  ref
) {
  const options = useMemo(() => parseSelectOptions(children), [children]);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? "";
  });
  const currentValue = isControlled ? String(value ?? "") : internalValue;
  const selectedOption =
    options.find((opt) => opt.value === currentValue) ?? options[0] ?? null;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 8, width: 180, maxHeight: 260, ready: false });

  const hasExplicitWidth = Boolean(
    className && /\b(?:w-|sm:w-|md:w-|lg:w-|max-w-|min-w-)/.test(className)
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    if (
      (rect.width === 0 && rect.height === 0) ||
      rect.bottom < 0 ||
      rect.top > window.innerHeight
    ) {
      setOpen(false);
      return;
    }

    const gap = 8;
    const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const desiredMax = 260;
    const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      120,
      Math.min(desiredMax, openUp ? spaceAbove : spaceBelow)
    );
    const width = Math.max(Math.round(rect.width), 160);
    const clampedLeft = Math.min(
      Math.max(8, Math.round(rect.left)),
      Math.max(8, window.innerWidth - width - 8)
    );

    setPos({
      top: openUp ? undefined : Math.round(rect.bottom + gap),
      bottom: openUp ? Math.round(window.innerHeight - rect.top + gap) : undefined,
      left: clampedLeft,
      width,
      maxHeight,
      ready: true,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node;
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      const container = containerRef.current;
      const list = listRef.current;
      const insideTrigger =
        container !== null &&
        (path.includes(container) || container.contains(target));
      const insideList =
        list !== null && (path.includes(list) || list.contains(target));
      if (!insideTrigger && !insideList) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleScroll(e: Event) {
      const list = listRef.current;
      if (list && e.target instanceof Node && list.contains(e.target)) {
        return;
      }
      updatePosition();
    }

    function handleResize() {
      updatePosition();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, updatePosition]);

  const selectOption = useCallback(
    (opt: ParsedOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name ?? "" },
          currentTarget: { value: opt.value, name: name ?? "" },
        } as unknown as ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      setOpen(false);
      triggerRef.current?.focus();
    },
    [isControlled, name, onChange]
  );

  function handleTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        const currentIdx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
        setOpen(true);
        return;
      }
      const step = e.key === "ArrowDown" ? 1 : -1;
      let next = highlightedIndex;
      for (let i = 0; i < options.length; i += 1) {
        next = (next + step + options.length) % options.length;
        if (!options[next]?.disabled) {
          setHighlightedIndex(next);
          break;
        }
      }
    } else if (e.key === "Enter" || e.key === " ") {
      if (open && highlightedIndex >= 0 && options[highlightedIndex]) {
        e.preventDefault();
        selectOption(options[highlightedIndex]);
      } else if (!open) {
        e.preventDefault();
        const currentIdx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
        setOpen(true);
      }
    }
  }

  const menuNode = open ? (
    <div
      ref={listRef}
      id={listboxId}
      role="listbox"
      aria-label={ariaLabel}
      style={{
        top: pos.top !== undefined ? `${pos.top}px` : "auto",
        bottom: pos.bottom !== undefined ? `${pos.bottom}px` : "auto",
        left: `${pos.left}px`,
        width: `${pos.width}px`,
        maxHeight: `${pos.maxHeight}px`,
        opacity: pos.ready ? 1 : 0,
        pointerEvents: pos.ready ? "auto" : "none",
        isolation: "isolate",
        color: "var(--text)",
      }}
      className={cn(
        "fixed z-[85] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]",
        pos.ready && "dash-popover-in"
      )}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === currentValue;
        const isHighlighted = idx === highlightedIndex;
        const showGroupHeader =
          opt.group && (idx === 0 || options[idx - 1]?.group !== opt.group);

        return (
          <div key={`${opt.value}-${idx}`}>
            {showGroupHeader && (
              <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {opt.group}
              </div>
            )}
            <button
              type="button"
              role="option"
              aria-selected={isSelected}
              disabled={opt.disabled}
              onMouseEnter={() => setHighlightedIndex(idx)}
              onClick={() => selectOption(opt)}
              style={{
                color: isSelected
                  ? "var(--brand)"
                  : opt.disabled
                    ? "var(--text-muted)"
                    : "var(--text)",
              }}
              className={cn(
                "flex w-full min-h-[38px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-sm transition-colors duration-100",
                opt.disabled && "cursor-not-allowed opacity-50",
                isSelected
                  ? "bg-[var(--brand-soft)] font-semibold !text-[var(--brand)]"
                  : isHighlighted
                    ? "bg-[var(--surface-muted)] !text-[var(--text)]"
                    : "hover:bg-[var(--surface-muted)] !text-[var(--text)]"
              )}
            >
              <span className="truncate">{opt.label}</span>
              {isSelected && (
                <Check
                  className="h-4 w-4 shrink-0 text-[var(--brand)]"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        );
      })}
    </div>
  ) : null;

  return (
    <div
      ref={containerRef}
      className={cn("relative", hasExplicitWidth ? "inline-flex" : "w-full")}
    >
      {/* Hidden native select preserves form submission, ref access, and required semantics */}
      <select
        ref={ref}
        name={name}
        value={currentValue}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        onChange={onChange ?? (() => {})}
        className="pointer-events-none sr-only"
        {...restProps}
      >
        {children}
      </select>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-invalid={hasError || undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-labelledby={ariaLabelledBy}
        onKeyDown={handleTriggerKeyDown}
        onClick={() => {
          if (disabled) return;
          const currentIdx = options.findIndex((o) => o.value === currentValue);
          setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
          setOpen((v) => !v);
        }}
        className={cn(
          CONTROL_BASE,
          "flex cursor-pointer items-center justify-between gap-2 min-h-[44px] py-2.5 pe-3.5 text-start font-normal",
          hasError
            ? "border-[var(--danger)] bg-[var(--danger-soft)] focus:border-[var(--danger)] focus:ring-[var(--danger)]/12"
            : "border-[var(--border)]",
          open && "border-[var(--brand)] bg-[var(--surface-white)] ring-4 ring-[var(--brand)]/12",
          className
        )}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : ""}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-150",
            open && "rotate-180 text-[var(--brand)]"
          )}
          aria-hidden="true"
        />
      </button>

      {menuNode &&
        (typeof document !== "undefined"
          ? createPortal(menuNode, document.body)
          : menuNode)}
    </div>
  );
});

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
  className,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-2.5 rounded-full px-2 py-1 text-sm text-[var(--text)] select-none transition-colors duration-150 hover:bg-[var(--surface-tint)]",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded-md border-[var(--border-strong)] accent-[var(--brand)]"
      />
      <span>{label}</span>
    </label>
  );
}

export function RadioGroup<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
  columns = 2,
  required,
}: {
  legend: string;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; description?: string }[];
  columns?: 1 | 2;
  required?: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text)]">
        {legend}
        {required && (
          <span className="ml-0.5 text-[var(--danger)]" aria-hidden="true">
            *
          </span>
        )}
      </legend>
      <div
        className={cn(
          "grid gap-3",
          columns === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
        )}
      >
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <label
              key={opt.value}
              className={cn(
                "flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-2xl border-[1.5px] p-3.5 text-sm transition-all duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--primary)]",
                selected
                  ? "border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--text)] shadow-[0_4px_14px_-6px_color-mix(in_srgb,_var(--brand)_22%,_transparent)]"
                  : "border-[var(--border)] bg-[var(--surface-tint)] text-[var(--text)] hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-white)]"
              )}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={selected}
                onChange={() => onChange(opt.value)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
              />
              <span className="min-w-0">
                <span className="block font-medium">{opt.label}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-medium text-[var(--text)]">
          {label}
        </label>
        {description && (
          <p className="text-[13px] text-[var(--text-muted)]">{description}</p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
          checked
            ? "border-[var(--primary)] bg-[var(--primary)]"
            : "border-[var(--border-strong)] bg-[var(--surface-muted)]"
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-[var(--surface)] transition-transform duration-150",
            checked
              ? "ltr:translate-x-5 rtl:-translate-x-5"
              : "ltr:translate-x-1 rtl:-translate-x-1"
          )}
        />
      </button>
    </div>
  );
}

export function StickyFormBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-16 z-20 -mx-4 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:static sm:z-auto sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0",
        className
      )}
    >
      {children}
    </div>
  );
}
