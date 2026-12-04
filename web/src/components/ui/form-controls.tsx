"use client";

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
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
  helperText,
  error,
  rightSlot,
  className,
  children,
}: FormFieldProps) {
  const generatedId = useId();
  const fieldId = htmlFor ?? generatedId;
  const helperId = `${fieldId}-helper`;
  const errorId = `${fieldId}-error`;
  const hasError = Boolean(error && error.trim().length > 0);
  const describedBy =
    [hasError ? errorId : null, helperText ? helperId : null]
      .filter(Boolean)
      .join(" ") || undefined;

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

      {helperText && (
        <p id={helperId} className="text-xs text-[var(--text-muted)]">
          {helperText}
        </p>
      )}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-2xl border-[1.5px] bg-[#FAFCFB] px-4 text-sm text-[var(--text)] placeholder:text-[#788A80] shadow-[0_1px_2px_rgba(12,42,27,0.04)] transition-all duration-150 hover:border-[#8BBFA1] hover:bg-[#FFFFFF] focus:border-[#0F6B3E] focus:bg-[#FFFFFF] focus:outline-none focus:ring-4 focus:ring-[#0F6B3E]/12 disabled:cursor-not-allowed disabled:border-[#E1E6DE] disabled:bg-[#F2F5F3] disabled:text-[var(--text-muted)] disabled:shadow-none";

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
          ? "border-[#DC2626] bg-[#FFFBFB] focus:border-[#DC2626] focus:ring-[#DC2626]/12"
          : "border-[#CFE0D5]",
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
            ? "border-[#DC2626] bg-[#FFFBFB] focus:border-[#DC2626] focus:ring-[#DC2626]/12"
            : "border-[#CFE0D5]",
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

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { hasError, className, children, ...props },
  ref
) {
  const hasExplicitWidth = Boolean(
    className && /\b(?:w-|sm:w-|md:w-|lg:w-|max-w-|min-w-)/.test(className)
  );

  return (
    <div className={cn("relative", hasExplicitWidth ? "inline-flex" : "w-full")}>
      <select
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          CONTROL_BASE,
          "appearance-none cursor-pointer min-h-[44px] py-2.5 pe-10 font-normal",
          hasError
            ? "border-[#DC2626] bg-[#FFFBFB] focus:border-[#DC2626] focus:ring-[#DC2626]/12"
            : "border-[#CFE0D5]",
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4E6357]"
        aria-hidden="true"
      />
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
        "inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-2.5 rounded-full px-2 py-1 text-sm text-[var(--text)] select-none transition-colors duration-150 hover:bg-[#F1FAF4]",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded-md border-[#B9D0C1] accent-[#0F6B3E]"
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
                  ? "border-[#0F6B3E] bg-gradient-to-br from-[#F1FAF4] to-[#E9F7F5] text-[var(--text)] shadow-[0_4px_14px_-6px_rgba(15,107,62,0.22)]"
                  : "border-[#CFE0D5] bg-[#FAFCFB] text-[var(--text)] hover:border-[#8BBFA1] hover:bg-[#FFFFFF]"
              )}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={selected}
                onChange={() => onChange(opt.value)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#0F6B3E]"
              />
              <span className="min-w-0">
                <span className="block font-medium">{opt.label}</span>
                {opt.description && (
                  <span className="mt-0.5 block text-[13px] text-[var(--text-muted)]">
                    {opt.description}
                  </span>
                )}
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
