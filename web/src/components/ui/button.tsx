"use client";

import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ComponentPropsWithoutRef, type MouseEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Tooltip } from "@/components/ui/tooltip";
import { useRipple } from "@/components/ui/use-ripple";

export type ButtonVariant =
  | "primary"
  | "coral"
  | "secondary"
  | "ghost"
  | "destructive";
export type ButtonSize = "md" | "sm";

const BASE_CLASSES =
  "relative overflow-hidden inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap rounded-full transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--primary)] text-[var(--surface-white)]! hover:bg-[var(--primary-hover)] hover:text-[var(--surface-white)]!",
  coral:
    "bg-[var(--secondary)] font-semibold text-[var(--ink)] hover:bg-[#f25842] active:bg-[#e54b35] focus-visible:outline-[var(--secondary)]",
  secondary:
    "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--text)] hover:bg-[var(--surface-muted)]",
  destructive:
    "bg-[var(--danger)] text-[var(--surface-white)]! hover:opacity-90 hover:text-[var(--surface-white)]!",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] sm:min-h-0 sm:h-10 px-5 text-sm",
  sm: "min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 text-[13px]",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    icon,
    disabled,
    className,
    style,
    children,
    type = "button",
    onClick,
    ...props
  },
  ref
) {
  const triggerRipple = useRipple();
  const isSolidWhiteText = variant === "primary" || variant === "destructive";
  const mergedStyle = isSolidWhiteText ? { color: "var(--surface-white)", ...style } : style;

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    triggerRipple(e);
    onClick?.(e);
  }

  return (
    <button
      ref={ref}
      type={type}
      data-button-variant={variant}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      style={mergedStyle}
      onClick={handleClick}
      className={cn(BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        icon
      )}
      <span style={isSolidWhiteText ? { color: "var(--surface-white)" } : undefined}>
        {children}
      </span>
    </button>
  );
});

export interface ButtonLinkProps extends ComponentPropsWithoutRef<typeof Link> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  icon,
  className,
  style,
  children,
  onClick,
  ...props
}: ButtonLinkProps) {
  const triggerRipple = useRipple();
  const isSolidWhiteText = variant === "primary" || variant === "destructive";
  const mergedStyle = isSolidWhiteText ? { color: "var(--surface-white)", ...style } : style;

  return (
    <Link
      data-button-variant={variant}
      style={mergedStyle}
      onClick={(e) => {
        triggerRipple(e);
        onClick?.(e);
      }}
      className={cn(BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className)}
      {...props}
    >
      {icon}
      <span style={isSolidWhiteText ? { color: "var(--surface-white)" } : undefined}>
        {children}
      </span>
    </Link>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "secondary" | "ghost";
  tooltip?: boolean;
  tooltipSide?: "right" | "bottom" | "top";
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      label,
      variant = "ghost",
      tooltip = true,
      tooltipSide = "bottom",
      className,
      children,
      type = "button",
      ...props
    },
    ref
  ) {
    const btn = (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        className={cn(
          "inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50",
          variant === "secondary"
            ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
            : "bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
          className
        )}
        {...props}
      >
        {children}
      </button>
    );

    if (!tooltip) return btn;
    return (
      <Tooltip label={label} side={tooltipSide}>
        {btn}
      </Tooltip>
    );
  }
);
