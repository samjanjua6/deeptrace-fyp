"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const CHECK_EVERY_MS = 30_000;

/** Shows whether the DeepTrace server answers. It asks the server itself, so "Online" is never a guess. */
export function ServerStatus({ className }: { className?: string }) {
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const check = () =>
      fetch("/health", { cache: "no-store" })
        .then((res) => res.ok)
        .catch(() => false)
        .then((ok) => {
          if (active) setOnline(ok);
        });

    check();
    const interval = setInterval(check, CHECK_EVERY_MS);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, []);

  return (
    <span
      role="status"
      title={online === false ? "The DeepTrace server does not answer" : "Connection to the DeepTrace server"}
      className={cn("inline-flex items-center gap-2 text-sm text-ink-900 whitespace-nowrap", className)}
    >
      <span
        aria-hidden="true"
        className={cn(
          "w-2 h-2 rounded-full shrink-0",
          online === null ? "bg-ink-300" : online ? "bg-emerald-500" : "bg-forensic-red"
        )}
      />
      {online === null ? "Checking…" : online ? "Online" : "Offline"}
    </span>
  );
}
