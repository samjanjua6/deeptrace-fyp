"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ShieldAlert, Loader2, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  // /dashboard and /investigations/sample are accessible for review/preview
  const isPublicRoute =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard") ||
    pathname === "/investigations/sample" ||
    pathname === "/investigations/sample/";

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, isPublicRoute, pathname, router]);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="app-canvas min-h-screen flex flex-col items-center justify-center p-6 font-mono select-none">
        <div className="w-12 h-12 rounded-2xl bg-paper-0 border border-rule shadow-sm flex items-center justify-center mb-4">
          <Loader2 className="w-6 h-6 animate-spin text-accent-600" />
        </div>
        <span className="text-xs uppercase tracking-widest text-ink-500 font-semibold">
          Verifying your session...
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    const loginUrl = `/login?redirect=${encodeURIComponent(pathname)}`;
    return (
      <div className="app-canvas min-h-screen flex flex-col items-center justify-center p-6 font-mono select-none">
        <div className="max-w-md w-full bg-paper-0 border border-rule p-8 rounded-2xl shadow-xl shadow-ink-900/5 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-forensic-amber" />
            </div>
            <div>
              <span className="text-[10px] text-ink-500 uppercase tracking-widest font-bold block">
                Access restricted
              </span>
              <h2 className="font-serif text-2xl text-ink-900 tracking-tight">
                Sign in required
              </h2>
            </div>
          </div>

          <p className="font-sans text-sm text-ink-600 leading-relaxed">
            Document intake and case registers are only available to signed-in analysts
            of your institution.
          </p>

          <Link href={loginUrl} className="w-full block">
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Sign In to Continue
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
