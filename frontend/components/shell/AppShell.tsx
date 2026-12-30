"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { SidebarNav } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { TwoFactorSetupModal } from "@/components/auth/TwoFactorSetupModal";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useScrollLock } from "@/lib/hooks/useScrollLock";
import { cn } from "@/lib/utils";

const SIDEBAR_CHANGED = "deeptrace-sidebar";

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(SIDEBAR_CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SIDEBAR_CHANGED, onChange);
  };
};

function readChoice(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The frame around every signed-in page: one top bar, and the pages on the left. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mfaOpen, setMfaOpen] = useState(false);
  const drawerRef = useFocusTrap<HTMLDivElement>(drawerOpen);
  useScrollLock(drawerOpen);

  // An open case needs the width for the document, so there the sidebar starts as icons.
  // The reader's own choice is remembered for each of the two.
  const isCasePage = /^\/investigations\/(?!new$)[^/]+/.test(pathname);
  const storageKey = isCasePage ? "deeptrace_sidebar_case" : "deeptrace_sidebar";
  const choice = useSyncExternalStore(subscribe, () => readChoice(storageKey), () => null);
  const collapsed = choice ? choice === "icons" : isCasePage;

  const toggleSidebar = () => {
    try {
      localStorage.setItem(storageKey, collapsed ? "full" : "icons");
    } catch {}
    window.dispatchEvent(new Event(SIDEBAR_CHANGED));
  };

  // Close the drawer when the page changes
  const [drawerPath, setDrawerPath] = useState(pathname);
  if (drawerPath !== pathname) {
    setDrawerPath(pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const openTwoFactor = () => {
    setDrawerOpen(false);
    setMfaOpen(true);
  };

  return (
    <div className="min-h-screen app-canvas text-ink-900 font-sans flex flex-col">
      <TopBar
        onOpenDrawer={() => setDrawerOpen(true)}
        drawerOpen={drawerOpen}
        onToggleSidebar={toggleSidebar}
        sidebarCollapsed={collapsed}
        onOpenTwoFactor={openTwoFactor}
      />

      <div className="flex flex-1 min-w-0">
        <aside
          id="sidebar"
          className={cn(
            "hidden lg:flex flex-col shrink-0 sticky top-16 h-[calc(100dvh-4rem)] border-r border-rule bg-gradient-to-b from-accent-50 to-accent-100/80 transition-[width] duration-200",
            collapsed ? "w-[4.5rem]" : "w-60"
          )}
        >
          <SidebarNav collapsed={collapsed} onOpenTwoFactor={openTwoFactor} />
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">{children}</div>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/40" aria-hidden="true" onClick={() => setDrawerOpen(false)} />
          <div
            id="mobile-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-accent-50 border-r border-rule shadow-2xl flex flex-col"
          >
            <div className="h-16 shrink-0 flex items-center justify-between px-4 border-b border-rule">
              <Logo className="h-8" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-700 hover:bg-accent-100 transition-colors cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <SidebarNav onOpenTwoFactor={openTwoFactor} />
          </div>
        </div>
      )}

      {mfaOpen && <TwoFactorSetupModal isOpen onClose={() => setMfaOpen(false)} />}
    </div>
  );
}
