"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FilePlus2, FolderSearch, LayoutDashboard, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const MAIN: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, isActive: (p) => p === "/dashboard" },
  {
    href: "/investigations",
    label: "Cases",
    icon: FolderSearch,
    isActive: (p) => p.startsWith("/investigations") && p !== "/investigations/new",
  },
  { href: "/investigations/new", label: "New Case", icon: FilePlus2, isActive: (p) => p === "/investigations/new" },
];

const SETTINGS: NavItem[] = [
  { href: "/settings/users", label: "Users & Roles", icon: Users, isActive: (p) => p.startsWith("/settings/users") },
];

interface SidebarNavProps {
  /** Icons only */
  collapsed?: boolean;
  onOpenTwoFactor: () => void;
}

/** The app's pages. Settings are listed for admins only. */
export function SidebarNav({ collapsed = false, onOpenTwoFactor }: SidebarNavProps) {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const isAdmin = user?.role === "ADMIN" || user?.role === "OWNER";

  const renderItem = ({ href, label, icon: Icon, isActive }: NavItem) => {
    const active = isActive(pathname);
    return (
      <li key={href}>
        <Link
          href={isAuthenticated ? href : `/login?redirect=${href}`}
          aria-current={active ? "page" : undefined}
          aria-label={collapsed ? label : undefined}
          title={collapsed ? label : undefined}
          className={cn(
            "flex items-center gap-3 h-11 rounded-xl text-sm transition-colors",
            collapsed ? "justify-center px-0" : "px-3.5",
            active
              ? "bg-accent-200/70 text-accent-700 font-semibold"
              : "text-ink-700 hover:bg-accent-100/70 hover:text-ink-900"
          )}
        >
          <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">{label}</span>}
        </Link>
      </li>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
      <nav aria-label="Main navigation" className="p-3 pt-5">
        <ul className="space-y-1">{MAIN.map(renderItem)}</ul>

        {isAdmin && (
          <>
            {collapsed ? (
              <div className="my-4 mx-2 border-t border-rule-dark" />
            ) : (
              <div className="mt-6 mb-2 px-3.5 text-xs font-medium text-ink-500">Settings</div>
            )}
            <ul className="space-y-1">{SETTINGS.map(renderItem)}</ul>
          </>
        )}
      </nav>

      {isAuthenticated && user && !user.mfa_enabled && !collapsed && (
        <div className="mt-auto p-3">
          <div className="rounded-2xl bg-paper-0/80 border border-rule p-4 text-center">
            <span className="mx-auto w-11 h-11 rounded-full bg-accent-100 text-accent-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-sm font-semibold text-ink-900">Protect your account</p>
            <p className="mt-0.5 text-xs text-ink-600 leading-relaxed">Ask for a code from your phone at sign-in.</p>
            <button
              type="button"
              onClick={onOpenTwoFactor}
              className="mt-3 w-full h-9 rounded-lg border border-rule-dark bg-paper-0 text-sm font-medium text-accent-700 hover:bg-accent-50 hover:border-accent-300 transition-colors cursor-pointer"
            >
              Set Up 2FA
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
