"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ArrowRight, Loader2, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/shell/AppShell";
import { buttonClass } from "@/components/ui/Button";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  // The example case holds made-up data, so it can be opened without signing in
  const isPublicRoute =
    pathname === "/investigations/sample" ||
    pathname === "/investigations/sample/";

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, isPublicRoute, pathname, router]);

  if (isPublicRoute) {
    return <AppShell>{children}</AppShell>;
  }

  if (isLoading) {
    return (
      <div className="app-canvas min-h-screen flex flex-col items-center justify-center p-6">
        <Loader2 className="w-8 h-8 animate-spin text-accent-600 mb-3" />
        <span className="text-sm text-ink-600">Checking your sign-in…</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    const loginUrl = `/login?redirect=${encodeURIComponent(pathname)}`;
    return (
      <div className="app-canvas min-h-screen flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-paper-0 border border-rule p-8 rounded-2xl shadow-xl text-center">
          <span className="mx-auto w-16 h-16 rounded-full bg-accent-100 text-accent-600 flex items-center justify-center">
            <LockKeyhole className="w-7 h-7" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-ink-900 tracking-tight">Sign in required</h2>
          <p className="mt-2 text-sm text-ink-600 leading-relaxed">
            Cases are only shown to people who are signed in.
          </p>
          <Link href={loginUrl} className={buttonClass({ size: "lg", className: "mt-6 w-full" })}>
            Sign In to Continue
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
