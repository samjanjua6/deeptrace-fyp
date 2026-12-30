"use client";

import React from "react";
import { ZoomIn, ZoomOut, Maximize2, PanelLeft } from "lucide-react";

interface CanvasToolbarProps {
  zoom: number;
  onZoomChange: (newZoom: number) => void;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  showRuler: boolean;
  onToggleRuler: (show: boolean) => void;
  pinnedBaselinesCount?: number;
  onClearPinnedBaselines?: () => void;
  selectedCategory?: string;
  onCategoryChange?: (cat: string) => void;
  categoryCounts?: {
    all: number;
    financial: number;
    visual: number;
    dates: number;
  };
  showThumbnails?: boolean;
  onToggleThumbnails?: (show: boolean) => void;
  flaggedPagesCount?: number;
}

export function CanvasToolbar({
  zoom,
  onZoomChange,
  currentPage,
  totalPages,
  onPageChange,
  showRuler,
  onToggleRuler,
  pinnedBaselinesCount = 0,
  onClearPinnedBaselines,
  selectedCategory = "ALL",
  onCategoryChange,
  categoryCounts,
  showThumbnails = true,
  onToggleThumbnails,
  flaggedPagesCount = 0,
}: CanvasToolbarProps) {
  return (
    <div className="w-full bg-paper-1 border-b border-rule px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs font-sans text-ink-700 select-none">
      {/* Page Navigation & Filmstrip Toggle */}
      <div className="flex items-center gap-2">
        {onToggleThumbnails && (
          <button
            type="button"
            onClick={() => onToggleThumbnails(!showThumbnails)}
            className={`px-2 py-1 border text-[11px] font-sans flex items-center gap-1.5 transition-colors cursor-pointer ${
              showThumbnails
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title={showThumbnails ? "Hide the page list" : "Show the page list"}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Pages ({totalPages})</span>
            {flaggedPagesCount > 0 && (
              <span className={`w-1.5 h-1.5 rounded-full block ${showThumbnails ? "bg-paper-0" : "bg-rose-600"}`} />
            )}
          </button>
        )}

        <div className="flex items-center gap-1">
          <button
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="px-2 py-1 bg-paper-0 border border-rule hover:bg-paper-2 disabled:opacity-40 disabled:hover:bg-paper-0 transition-colors cursor-pointer rounded-lg"
          >
            ‹
          </button>
          <span className="px-2 py-1 bg-paper-0 border border-rule tabular-nums font-semibold rounded-lg whitespace-nowrap">
            {currentPage} / {Math.max(1, totalPages)}
          </span>
          <button
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="px-2 py-1 bg-paper-0 border border-rule hover:bg-paper-2 disabled:opacity-40 disabled:hover:bg-paper-0 transition-colors cursor-pointer rounded-lg"
          >
            ›
          </button>
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="flex items-center gap-1.5 sm:border-l sm:border-r border-rule sm:px-3">
        <button
          onClick={() => onZoomChange(Math.max(0.25, zoom - 0.15))}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors rounded-lg"
          title="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="px-2 py-1 bg-paper-0 border border-rule tabular-nums min-w-[54px] text-center font-semibold rounded-lg">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => onZoomChange(Math.min(4.0, zoom + 0.15))}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors rounded-lg"
          title="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onZoomChange(1.0)}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors ml-1 rounded-lg"
          title="Fit the page (100%)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Finding Category Filters */}
      {categoryCounts && onCategoryChange && (
        <div className="flex flex-wrap items-center gap-1.5 sm:border-r border-rule sm:pr-3 [&>button]:whitespace-nowrap">
          <span className="text-[11px] text-ink-700 mr-1 hidden sm:inline font-semibold">
            Show:
          </span>
          <button
            onClick={() => onCategoryChange("ALL")}
            className={`px-2.5 py-1 border text-[11px] font-sans transition-colors ${
              selectedCategory === "ALL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
          >
            All ({categoryCounts.all})
          </button>
          <button
            onClick={() => onCategoryChange("FINANCIAL")}
            className={`px-2.5 py-1 border text-[11px] font-sans transition-colors ${
              selectedCategory === "FINANCIAL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Only findings about balances and the table"
          >
            Balances ({categoryCounts.financial})
          </button>
          <button
            onClick={() => onCategoryChange("VISUAL")}
            className={`px-2.5 py-1 border text-[11px] font-sans transition-colors ${
              selectedCategory === "VISUAL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Only findings about copied or pasted areas"
          >
            Pasted areas ({categoryCounts.visual})
          </button>
          <button
            onClick={() => onCategoryChange("DATES")}
            className={`px-2.5 py-1 border text-[11px] font-sans transition-colors ${
              selectedCategory === "DATES"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Only findings about holiday and weekend dates"
          >
            Dates ({categoryCounts.dates})
          </button>
        </div>
      )}

      <div className="flex items-center gap-3">
        {/* Baseline Ruler Toggle & Pinned Clearer */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onToggleRuler(!showRuler)}
            className={`px-2.5 py-1 border transition-colors flex items-center gap-1.5 font-sans text-[11px] font-semibold ${
              showRuler
                ? "bg-accent-600 text-paper-0 border-accent-600 shadow-sm"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2"
            } rounded-lg`}
            title="Draw a level line, to check whether text sits straight. Click the document to keep a line."
          >
            <span>Level line</span>
          </button>
          {pinnedBaselinesCount > 0 && onClearPinnedBaselines && (
            <button
              onClick={onClearPinnedBaselines}
              className="px-2.5 py-1 bg-paper-0 text-ink-900 border border-rule hover:bg-paper-2 transition-colors text-[11px] font-sans font-bold rounded-lg"
              title="Remove all kept lines"
            >
              Clear ({pinnedBaselinesCount})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
