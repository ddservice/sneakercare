"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { ChevronDown, KeyRound, LogOut, Moon, Sun } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { useIsMounted } from "@/lib/use-is-mounted";
import { cn } from "@/lib/utils";

interface AccountMenuProps {
  displayName: string;
  roleLabel: string;
}

export function AccountMenu({ displayName, roleLabel }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const mounted = useIsMounted();

  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const avatarLetter = displayName.trim().slice(0, 1).toUpperCase() || "?";
  const isDark = mounted && theme === "dark";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`เมนูบัญชี ${displayName}`}
        className={cn(
          "flex h-9 items-center gap-2 rounded-lg border px-1.5 transition-colors cursor-pointer sm:px-2",
          open
            ? "border-foreground/25 bg-muted"
            : "border-border bg-background hover:bg-muted/70"
        )}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-foreground text-[11px] font-semibold text-background">
          {avatarLetter}
        </span>
        <span className="hidden max-w-28 truncate text-[13px] font-medium text-foreground sm:inline">
          {displayName}
        </span>
        <ChevronDown
          className={cn(
            "hidden h-3.5 w-3.5 text-muted-foreground transition-transform sm:block",
            open && "rotate-180"
          )}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-xl"
        >
          <div className="px-2.5 py-2">
            <p className="truncate text-[13px] font-semibold text-foreground">{displayName}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{roleLabel}</p>
          </div>

          <div className="my-1 h-px bg-border" />

          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <KeyRound className="h-4 w-4 text-muted-foreground" />
            <span>บัญชีและรหัสผ่าน</span>
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-500" />
              ) : (
                <Moon className="h-4 w-4 text-muted-foreground" />
              )}
              <span>{isDark ? "โหมดสว่าง" : "โหมดมืด"}</span>
            </span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {isDark ? "Dark" : "Light"}
            </span>
          </button>

          <div className="my-1 h-px bg-border" />

          <form action={logout}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>ออกจากระบบ</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
