"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/components/ui/cn";

export function Popover({
  open,
  onOpenChange,
  trigger,
  align = "right",
  widthClass = "w-72",
  ariaLabel,
  children,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  trigger: (props: {
    onClick: () => void;
    "aria-expanded": boolean;
    "aria-haspopup": "dialog";
  }) => ReactNode;
  align?: "left" | "right";
  widthClass?: string;
  ariaLabel: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      const container = containerRef.current;
      if (!container) return;
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (path.includes(container) || container.contains(e.target as Node)) {
        return;
      }
      onOpenChange(false);
    }
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        onOpenChange(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={containerRef} className="relative inline-flex">
      {trigger({
        onClick: () => onOpenChange(!open),
        "aria-expanded": open,
        "aria-haspopup": "dialog",
      })}

      {open && (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className={cn(
            "dash-popover-in absolute top-full z-50 mt-2 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-popover)]",
            align === "right" ? "end-0" : "start-0",
            widthClass
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  href?: string;
  onClick?: () => void;
  tone?: "default" | "destructive";
  disabled?: boolean;
  dividerBefore?: boolean;
}

export function ActionMenu({
  ariaLabel,
  items,
  header,
  align = "right",
  widthClass = "w-56",
  trigger,
}: {
  ariaLabel: string;
  items: MenuItem[];
  header?: ReactNode;
  align?: "left" | "right";
  widthClass?: string;
  trigger: (props: {
    onClick: () => void;
    "aria-expanded": boolean;
    "aria-haspopup": "menu";
  }) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const container = containerRef.current;
    const menu = menuRef.current;
    if (!container || !menu) return;

    const rect = container.getBoundingClientRect();
    if (
      (rect.width === 0 && rect.height === 0) ||
      rect.bottom < 0 ||
      rect.top > window.innerHeight
    ) {
      setOpen(false);
      return;
    }

    const menuHeight = menu.offsetHeight || 160;
    const menuWidth = menu.offsetWidth || 224;
    const isRtl = document.documentElement.dir === "rtl";
    const openUp =
      rect.bottom + 8 + menuHeight > window.innerHeight &&
      rect.top > menuHeight;

    menu.style.top = openUp ? "" : `${rect.bottom + 8}px`;
    menu.style.bottom = openUp ? `${window.innerHeight - rect.top + 8}px` : "";

    // Logical alignment: align="right" means inline-end (right in LTR, left in RTL)
    const alignPhysicalLeft = isRtl ? align === "right" : align === "left";
    const desiredLeft = alignPhysicalLeft
      ? rect.left
      : rect.right - menuWidth;
    const clampedLeft = Math.min(
      Math.max(8, desiredLeft),
      Math.max(8, window.innerWidth - menuWidth - 8)
    );
    menu.style.left = `${clampedLeft}px`;
    menu.style.right = "";
  }, [align]);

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
      const menu = menuRef.current;

      const insideTrigger =
        container !== null &&
        (path.includes(container) || container.contains(target));
      const insideMenu =
        menu !== null && (path.includes(menu) || menu.contains(target));

      if (!insideTrigger && !insideMenu) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function handleScroll(e: Event) {
      const menu = menuRef.current;
      if (menu && e.target instanceof Node && menu.contains(e.target)) {
        return;
      }
      updatePosition();
    }
    function handleResize() {
      updatePosition();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, updatePosition]);

  function handleMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const focusables = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []
    );
    if (focusables.length === 0) return;

    const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusables[(currentIndex + 1) % focusables.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusables[(currentIndex - 1 + focusables.length) % focusables.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      focusables[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      focusables[focusables.length - 1]?.focus();
    }
  }

  const menuNode = open ? (
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      onKeyDown={handleMenuKeyDown}
      className={cn(
        "dash-popover-in fixed top-0 left-0 z-[70] rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]",
        widthClass
      )}
    >
      {header && (
        <div className="mb-1 border-b border-[var(--border)] px-2.5 py-2">
          {header}
        </div>
      )}

      <div className="space-y-0.5">
        {items.map((item) => {
          const itemClass = cn(
            "flex w-full min-h-[40px] sm:min-h-[36px] items-center gap-2.5 rounded-full px-3 py-1.5 text-start text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
            item.disabled && "cursor-not-allowed opacity-50",
            item.tone === "destructive"
              ? "text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
          );

          return (
            <div key={item.key}>
              {item.dividerBefore && (
                <hr className="my-1 border-0 border-t border-[var(--border)]" />
              )}
              {item.href && !item.disabled ? (
                <Link
                  href={item.href}
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={itemClass}
                >
                  {item.icon && (
                    <span className="shrink-0 text-[var(--text-muted)]" aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </Link>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  aria-disabled={item.disabled || undefined}
                  onClick={() => {
                    if (item.disabled) return;
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={itemClass}
                >
                  {item.icon && (
                    <span
                      className={cn(
                        "shrink-0",
                        item.tone === "destructive"
                          ? "text-[var(--danger)]"
                          : "text-[var(--text-muted)]"
                      )}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <div ref={containerRef} className="relative inline-flex">
      {trigger({
        onClick: () => setOpen((v) => !v),
        "aria-expanded": open,
        "aria-haspopup": "menu",
      })}

      {menuNode &&
        (typeof document !== "undefined"
          ? createPortal(menuNode, document.body)
          : menuNode)}
    </div>
  );
}
