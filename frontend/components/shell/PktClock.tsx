"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

/** The time in Pakistan, updated every second. */
export function PktClock({ className }: { className?: string }) {
  const [time, setTime] = useState("");

  useEffect(() => {
    const format = new Intl.DateTimeFormat("en-PK", {
      timeZone: "Asia/Karachi",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const tick = () => setTime(`${format.format(new Date())} PKT`);
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <span className={cn("inline-flex items-center gap-2 text-sm text-ink-900 whitespace-nowrap", className)}>
      <Clock className="w-4 h-4 text-ink-700 shrink-0" aria-hidden="true" />
      <span className="tabular-nums">{time || "—"}</span>
    </span>
  );
}
