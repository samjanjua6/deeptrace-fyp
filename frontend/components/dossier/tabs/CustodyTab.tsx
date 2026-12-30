"use client";

import React from "react";
import { CustodyEvent } from "@/lib/types/forensics";
import { formatDatePKT } from "@/lib/formatters";

interface CustodyTabProps {
  custodyEvents: CustodyEvent[];
  onDownloadRfcToken: (eventId: string) => Promise<void>;
}

const eventName = (type: string) => {
  const words = type.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Who did what to this file, and the outside time stamp when there is one. */
export function CustodyTab({ custodyEvents, onDownloadRfcToken }: CustodyTabProps) {
  if (custodyEvents.length === 0) {
    return (
      <p className="border border-rule bg-paper-1 rounded-lg p-4 text-sm text-ink-700">
        Nothing has been recorded for this case yet.
      </p>
    );
  }

  return (
    <ul className="font-sans divide-y divide-rule border border-rule rounded-lg">
      {custodyEvents.map((evt) => {
        const stamp = evt.metadata?.rfc3161 || (evt.payload as any)?.rfc3161;
        const isStamped = stamp?.status === "SEALED";
        return (
          <li key={evt.id} className="p-3 text-xs space-y-2">
            <div className="flex flex-wrap justify-between items-start gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-900">{eventName(evt.eventType)}</p>
                {evt.description && <p className="text-ink-700 mt-0.5 break-words">{evt.description}</p>}
                <p className="text-ink-600 mt-0.5 break-all">
                  By {evt.actor}
                  {evt.ipAddress ? ` from ${evt.ipAddress}` : ""}
                </p>
              </div>
              <time className="text-ink-600 tabular-nums whitespace-nowrap">{formatDatePKT(evt.timestamp)}</time>
            </div>

            {evt.sha256Hash && (
              <p className="text-ink-600 break-all">
                File fingerprint (SHA-256): <span className="text-ink-800">{evt.sha256Hash}</span>
              </p>
            )}

            {isStamped && (
              <div className="bg-paper-1 p-2.5 border border-rule rounded-lg flex flex-wrap items-center justify-between gap-2">
                <p className="text-ink-700">
                  Time-stamped by <strong className="text-ink-900">{stamp.tsa_provider}</strong> at{" "}
                  <span className="tabular-nums">{formatDatePKT(stamp.gen_time)}</span>. It shows that the
                  file existed in this form at that time.
                </p>
                <button
                  type="button"
                  onClick={() => onDownloadRfcToken(evt.id)}
                  className="px-2.5 py-1 font-semibold bg-paper-0 hover:bg-paper-2 border border-rule-dark transition-colors cursor-pointer rounded-lg"
                >
                  Download time stamp (.tst)
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
