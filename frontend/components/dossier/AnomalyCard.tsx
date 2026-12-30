"use client";

import React from "react";
import { EvidenceItem } from "@/lib/types/forensics";
import { plainFinding } from "@/lib/plain";

interface AnomalyCardProps {
  item: EvidenceItem;
  findingNumber?: number | string;
  isSelected: boolean;
  onSelect: (id: string | null) => void;
  onFocusCanvas?: (pageNumber: number) => void;
}

const BADGES: Record<string, { label: string; badge: string; dot: string }> = {
  INFO: { label: "Nothing to report", badge: "bg-emerald-50 text-emerald-900 border-emerald-700/40", dot: "bg-emerald-700" },
  CRITICAL: { label: "Critical", badge: "bg-rose-50 text-rose-900 border-rose-700/50", dot: "bg-rose-700" },
  HIGH: { label: "High", badge: "bg-amber-50 text-amber-950 border-amber-700/50", dot: "bg-amber-700" },
  MEDIUM: { label: "Medium", badge: "bg-yellow-50 text-yellow-950 border-yellow-700/50", dot: "bg-yellow-700" },
  LOW: { label: "Low", badge: "bg-sky-50 text-sky-950 border-sky-700/50", dot: "bg-sky-700" },
};

export function AnomalyCard({
  item,
  findingNumber,
  isSelected,
  onSelect,
  onFocusCanvas,
}: AnomalyCardProps) {
  const isInfo = item.severity === "INFO" || item.ruleId.endsWith("_VERIFIED");
  const style = BADGES[isInfo ? "INFO" : item.severity] ?? BADGES.LOW;
  const text = plainFinding(item);
  const details = item.technicalDetails;

  // Places on the document that this finding points to
  const places: { label: string; page?: number }[] = details?.endpoints?.length
    ? details.endpoints.map((ep: any) => ({ label: ep.label || `Page ${ep.page}`, page: ep.page }))
    : details?.anchor_type === "MULTI_PAGE_SPAN" && details?.anchors?.length
    ? details.anchors.map((a: any) => ({ label: a.label || `Page ${a.pageNumber}`, page: a.pageNumber }))
    : item.pageNumber
    ? [
        {
          label: details?.row_number
            ? `Page ${item.pageNumber}, row ${details.row_number}`
            : `Page ${item.pageNumber}`,
          page: item.pageNumber,
        },
      ]
    : [];

  const values = text.hideValues
    ? []
    : [
        { label: "Expected", value: item.expectedValue, strong: false },
        { label: "Found", value: item.actualValue, strong: true },
        { label: "Difference", value: item.discrepancy, strong: true },
      ].filter((v) => v.value);

  return (
    <div
      id={`finding-card-${item.id}`}
      onClick={() => onSelect(isSelected ? null : item.id)}
      onMouseEnter={() => onSelect(item.id)}
      className={`p-4 border transition-all cursor-pointer font-sans select-none rounded-lg bg-paper-0 ${
        isSelected ? "border-accent-600 shadow-sm ring-1 ring-accent-500" : "border-rule hover:bg-paper-1/60"
      }`}
    >
      <div className="flex items-start gap-3">
        {findingNumber !== undefined && (
          <span
            className={`w-6 h-6 rounded-full font-semibold text-xs text-white flex items-center justify-center shrink-0 ${style.dot}`}
            title={`Number ${findingNumber} on the document`}
          >
            {findingNumber}
          </span>
        )}
        <h3 className="flex-1 min-w-0 text-sm font-semibold text-ink-900 leading-6">{text.title}</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 border rounded-md whitespace-nowrap ${style.badge}`}>
          {style.label}
        </span>
      </div>

      <p className="mt-2 text-xs text-ink-700 leading-relaxed break-words">{text.description}</p>

      {values.length > 0 && (
        <dl className="mt-3 bg-paper-1 border border-rule p-3 space-y-1.5 text-xs rounded-lg">
          {values.map((v) => (
            <div key={v.label} className="flex justify-between items-start gap-4">
              <dt className="text-ink-600 shrink-0">{v.label}</dt>
              <dd
                className={`text-right tabular-nums break-words min-w-0 font-semibold ${
                  v.strong && !isInfo ? "text-forensic-red" : "text-ink-900"
                }`}
              >
                {v.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {details?.font_detected && (
        <p className="mt-2 text-xs text-ink-700">
          Font found: <strong className="text-ink-900">{details.font_detected}</strong>
          {details.expected_font ? `, expected ${details.expected_font}` : ""}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          {places.length > 0 ? (
            places.map((place, i) => (
              <button
                key={i}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(item.id);
                  if (place.page) onFocusCanvas?.(place.page);
                }}
                className="px-2 py-1 border border-accent-600/40 text-accent-700 bg-accent-50 hover:bg-accent-100 font-semibold transition-colors cursor-pointer rounded-md"
              >
                Show {place.label.charAt(0).toLowerCase() + place.label.slice(1)}
              </button>
            ))
          ) : (
            <span className="text-ink-600">About the whole file</span>
          )}
        </div>
        <span className="text-[11px] text-ink-500 break-all" title="Name of the rule that made this finding">
          {item.ruleId}
        </span>
      </div>
    </div>
  );
}
