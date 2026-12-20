"use client";

import React from "react";
import { ZoomIn, ZoomOut, Maximize2, Layers, PanelLeft } from "lucide-react";

interface CanvasToolbarProps {
  zoom: number;
  onZoomChange: (newZoom: number) => void;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  showELA: boolean;
  onToggleELA: (show: boolean) => void;
  elaOpacity: number;
  onElaOpacityChange: (opacity: number) => void;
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
  showELA,
  onToggleELA,
  elaOpacity,
  onElaOpacityChange,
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
    <div className="w-full bg-paper-1 border-b border-rule px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-ink-700 select-none">
      {/* Page Navigation & Filmstrip Toggle */}
      <div className="flex items-center gap-2">
        {onToggleThumbnails && (
          <button
            type="button"
            onClick={() => onToggleThumbnails(!showThumbnails)}
            className={`px-2 py-1 border text-[11px] uppercase font-mono flex items-center gap-1.5 transition-colors cursor-pointer ${
              showThumbnails
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title={showThumbnails ? "Collapse Page Overview Filmstrip" : "Open Page Overview Filmstrip"}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>PAGES ({totalPages})</span>
            {flaggedPagesCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-rose-600 block animate-pulse" />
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
          <span className="px-2 py-1 bg-paper-0 border border-rule tabular-nums font-semibold rounded-lg">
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
      <div className="flex items-center gap-1.5 border-l border-r border-rule px-3">
        <button
          onClick={() => onZoomChange(Math.max(0.25, zoom - 0.15))}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors rounded-lg"
          title="Zoom Out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="px-2 py-1 bg-paper-0 border border-rule tabular-nums min-w-[54px] text-center font-semibold rounded-lg">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => onZoomChange(Math.min(4.0, zoom + 0.15))}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors rounded-lg"
          title="Zoom In"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onZoomChange(1.0)}
          className="p-1 bg-paper-0 border border-rule hover:bg-paper-2 transition-colors ml-1 rounded-lg"
          title="Reset Zoom (100%)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Finding Category Filters */}
      {categoryCounts && onCategoryChange && (
        <div className="flex items-center gap-1.5 border-r border-rule pr-3">
          <span className="text-[11px] text-ink-700 mr-1 hidden sm:inline uppercase tracking-wider font-bold">
            FILTER:
          </span>
          <button
            onClick={() => onCategoryChange("ALL")}
            className={`px-2.5 py-1 border text-[11px] uppercase font-mono transition-colors ${
              selectedCategory === "ALL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
          >
            ALL ({categoryCounts.all})
          </button>
          <button
            onClick={() => onCategoryChange("FINANCIAL")}
            className={`px-2.5 py-1 border text-[11px] uppercase font-mono transition-colors ${
              selectedCategory === "FINANCIAL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Show only financial balance and ledger tampering"
          >
            FINANCIAL ({categoryCounts.financial})
          </button>
          <button
            onClick={() => onCategoryChange("VISUAL")}
            className={`px-2.5 py-1 border text-[11px] uppercase font-mono transition-colors ${
              selectedCategory === "VISUAL"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Show image ELA and copy-move forgery"
          >
            VISUAL ({categoryCounts.visual})
          </button>
          <button
            onClick={() => onCategoryChange("DATES")}
            className={`px-2.5 py-1 border text-[11px] uppercase font-mono transition-colors ${
              selectedCategory === "DATES"
                ? "bg-accent-600 text-paper-0 border-accent-600 font-bold"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2 font-semibold"
            } rounded-lg`}
            title="Show bank holiday and weekend transaction dates"
          >
            DATES ({categoryCounts.dates})
          </button>
        </div>
      )}

      {/* Forensic Inspection Layers */}
      <div className="flex items-center gap-3">
        {/* Baseline Ruler Toggle & Pinned Clearer */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onToggleRuler(!showRuler)}
            className={`px-2.5 py-1 border transition-colors flex items-center gap-1.5 font-mono text-[11px] font-bold ${
              showRuler
                ? "bg-accent-600 text-paper-0 border-accent-600 shadow-sm"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2"
            } rounded-lg`}
            title="Toggle interactive baseline ruler (click on document to pin lines)"
          >
            <span>BASELINE GUIDE</span>
          </button>
          {pinnedBaselinesCount > 0 && onClearPinnedBaselines && (
            <button
              onClick={onClearPinnedBaselines}
              className="px-2.5 py-1 bg-paper-0 text-ink-900 border border-rule hover:bg-paper-2 transition-colors text-[11px] uppercase font-mono font-bold rounded-lg"
              title="Clear all pinned baseline guides"
            >
              CLEAR ({pinnedBaselinesCount})
            </button>
          )}
        </div>

        {/* ELA Heatmap Toggle & Slider */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => onToggleELA(!showELA)}
            className={`px-2.5 py-1 border transition-colors flex items-center gap-1.5 font-bold text-[11px] ${
              showELA
                ? "bg-forensic-red text-white border-forensic-red"
                : "bg-paper-0 text-ink-700 border-rule hover:bg-paper-2"
            } rounded-lg`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>ELA (Q=95)</span>
          </button>
          {showELA && (
            <div className="flex items-center gap-1.5 bg-paper-0 border border-rule px-2 py-0.5 rounded-md">
              <span className="text-[11px] text-ink-700 font-bold">ALPHA:</span>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={elaOpacity}
                onChange={(e) => onElaOpacityChange(parseFloat(e.target.value))}
                className="w-16 h-1 accent-forensic-red cursor-pointer"
              />
              <span className="tabular-nums text-[11px] text-ink-900 font-bold w-7">
                {Math.round(elaOpacity * 100)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
