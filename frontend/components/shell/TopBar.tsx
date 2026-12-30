"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, LogOut, Menu, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/brand/Logo";
import { PktClock } from "@/components/shell/PktClock";
import { ServerStatus } from "@/components/shell/ServerStatus";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface TopBarProps {
  /** Opens the page list on phones and tablets */
  onOpenDrawer: () => void;
  drawerOpen: boolean;
  /** Shrinks or widens the sidebar on desktop */
  onToggleSidebar: () => void;
  sidebarCollapsed: boolean;
  onOpenTwoFactor: () => void;
}

const menuButton =
  "w-10 h-10 rounded-xl items-center justify-center text-ink-900 hover:bg-accent-100 transition-colors cursor-pointer shrink-0";

/** The one bar at the top of every page: menu, logo, bank, connection, time and account. */
export function TopBar({
  onOpenDrawer,
  drawerOpen,
  onToggleSidebar,
  sidebarCollapsed,
  onOpenTwoFactor,
}: TopBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, activeOrg, organizations, switchOrg, logout, isAuthenticated, isLoading } = useAuth();

  const [openMenu, setOpenMenu] = useState<"bank" | "account" | null>(null);
  const [switching, setSwitching] = useState(false);
  const bankRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  // Close an open menu on a click outside it, or on Escape
  useEffect(() => {
    if (!openMenu) return;
    const menu = openMenu === "bank" ? bankRef : accountRef;
    const onMouseDown = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  // Close menus when the page changes
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setOpenMenu(null);
  }

  const handleOrgSwitch = async (orgId: string) => {
    if (activeOrg?.id === orgId) {
      setOpenMenu(null);
      return;
    }
    setSwitching(true);
    try {
      await switchOrg(orgId);
      // Load the page again, so nothing from the previous bank stays on screen
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/dashboard");
    } catch (err) {
      console.error("Failed to switch organization:", err);
    } finally {
      setSwitching(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const bankName = activeOrg?.name || "No organisation";
  const fullName = user ? `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() : "";
  const initials = user
    ? (fullName ? fullName.split(/\s+/).slice(0, 2).map((w) => w[0]).join("") : user.email.slice(0, 2)).toUpperCase()
    : "";

  return (
    <header className="sticky top-0 z-40 h-16 shrink-0 border-b border-rule bg-paper-0/95 backdrop-blur">
      <div className="h-full flex items-center gap-2 sm:gap-4 pl-3 pr-3 sm:pr-6">
        <button
          type="button"
          className={cn(menuButton, "flex lg:hidden")}
          onClick={onOpenDrawer}
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
          aria-controls="mobile-nav-drawer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <button
          type="button"
          className={cn(menuButton, "hidden lg:flex ml-1")}
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? "Show page names" : "Hide page names"}
          title={sidebarCollapsed ? "Show page names" : "Hide page names"}
          aria-expanded={!sidebarCollapsed}
          aria-controls="sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Link href="/dashboard" aria-label="DeepTrace dashboard" className="shrink-0 rounded-lg">
          <Logo className="h-7 sm:h-9" />
        </Link>

        {isAuthenticated && (
          <div className="hidden md:flex items-center gap-4 min-w-0 pl-4 ml-1 border-l border-rule-dark/70 h-7">
            {/* Only DeepTrace staff get more than one bank from the server */}
            {organizations.length <= 1 ? (
              <span className="flex items-center gap-2 text-sm font-medium text-ink-900 min-w-0">
                <Building2 className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[16rem]">{bankName}</span>
              </span>
            ) : (
              <div className="relative" ref={bankRef}>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "bank" ? null : "bank")}
                  aria-expanded={openMenu === "bank"}
                  className="flex items-center gap-2 h-9 px-2 -mx-2 rounded-lg text-sm font-medium text-ink-900 hover:bg-accent-50 transition-colors cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[16rem]">{bankName}</span>
                  {switching ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-ink-500" />
                  )}
                </button>

                {openMenu === "bank" && (
                  <div className="absolute left-0 mt-2 w-72 bg-paper-0 border border-rule shadow-xl p-1.5 rounded-xl">
                    <div className="px-3 pt-1.5 pb-2 text-xs font-medium text-ink-500">Switch organisation</div>
                    {organizations.map((org) => (
                      <button
                        key={org.id}
                        type="button"
                        onClick={() => handleOrgSwitch(org.id)}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center justify-between gap-2 rounded-lg text-sm transition-colors cursor-pointer",
                          activeOrg?.id === org.id
                            ? "bg-accent-50 font-semibold text-accent-700"
                            : "text-ink-800 hover:bg-paper-1"
                        )}
                      >
                        <span className="truncate">{org.name}</span>
                        {activeOrg?.id === org.id && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <ServerStatus className="hidden sm:inline-flex pl-4 border-l border-rule-dark/70 h-7" />

        <div className="ml-auto flex items-center gap-4">
          <PktClock className="hidden lg:inline-flex" />

          {isAuthenticated && user ? (
            <div className="relative lg:pl-4 lg:border-l border-rule-dark/70" ref={accountRef}>
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "account" ? null : "account")}
                aria-expanded={openMenu === "account"}
                aria-label="Your account"
                className="flex items-center gap-2 h-10 pl-1 pr-1.5 rounded-full hover:bg-accent-50 transition-colors cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-accent-600 text-white text-xs font-semibold flex items-center justify-center">
                  {initials}
                </span>
                <ChevronDown className="w-4 h-4 text-ink-500" />
              </button>

              {openMenu === "account" && (
                <div className="absolute right-0 mt-2 w-72 bg-paper-0 border border-rule shadow-xl p-1.5 rounded-xl">
                  <div className="px-3 py-2.5 border-b border-rule mb-1.5">
                    {fullName && <div className="text-sm font-semibold text-ink-900 truncate">{fullName}</div>}
                    <div className="text-xs text-ink-600 truncate" title={user.email}>{user.email}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-700 font-medium capitalize">
                        {user.role.toLowerCase()}
                      </span>
                      <span className="text-ink-600 truncate md:hidden">{bankName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenTwoFactor();
                    }}
                    className="w-full px-3 h-10 flex items-center gap-2.5 rounded-lg text-sm text-ink-800 hover:bg-paper-1 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className={cn("w-4 h-4", user.mfa_enabled ? "text-emerald-600" : "text-ink-500")} />
                    <span className="flex-1 text-left">Two-factor sign-in</span>
                    <span className={cn("text-xs font-medium", user.mfa_enabled ? "text-emerald-700" : "text-ink-500")}>
                      {user.mfa_enabled ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3 h-10 flex items-center gap-2.5 rounded-lg text-sm text-ink-800 hover:bg-paper-1 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-ink-500" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            !isLoading && (
              <Link href="/login" className={buttonClass({ size: "md" })}>
                Sign In
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  );
}
