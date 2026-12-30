"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { DocumentPage, EvidenceItem } from "@/lib/types/forensics";
import { CanvasToolbar } from "./CanvasToolbar";
import { BoundingBoxLayer } from "./BoundingBoxLayer";
import { ThumbnailStrip } from "./ThumbnailStrip";

interface ForensicCanvasProps {
  pages: DocumentPage[];
  evidence: EvidenceItem[];
  activeEvidenceId: string | null;
  onSelectEvidence: (id: string | null) => void;
  focusedPageNumber?: number | null;
}

export function ForensicCanvas({
  pages,
  evidence,
  activeEvidenceId,
  onSelectEvidence,
  focusedPageNumber,
}: ForensicCanvasProps) {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [showThumbnails, setShowThumbnails] = useState<boolean>(pages.length > 1);
  const [thumbnailDensity, setThumbnailDensity] = useState<"expanded" | "compact">("expanded");

  // Sync with external focusedPageNumber (e.g. from ledger row selection)
  useEffect(() => {
    if (focusedPageNumber && focusedPageNumber !== currentPage) {
      setCurrentPage(focusedPageNumber);
    }
  }, [focusedPageNumber]);

  // Flagged pages index for keyboard triage jumps
  const flaggedPageNumbers = useMemo(() => {
    const s = new Set<number>();
    for (const ev of evidence) {
      if (ev.severity === "INFO") continue;
      const p =
        ev.pageNumber ??
        ev.boundingBoxes?.[0]?.pageNumber ??
        ev.anchors?.[0]?.pageNumber;
      if (p) s.add(p);
    }
    return Array.from(s).sort((a, b) => a - b);
  }, [evidence]);

  // Global keyboard shortcuts: [ / ] for page step, Shift + [ / ] for flagged page jump
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === "[" || e.key === "PageUp") {
        e.preventDefault();
        if (e.shiftKey) {
          const prev = flaggedPageNumbers.filter((p) => p < currentPage);
          if (prev.length > 0) {
            setCurrentPage(prev[prev.length - 1]);
          } else if (flaggedPageNumbers.length > 0) {
            setCurrentPage(flaggedPageNumbers[flaggedPageNumbers.length - 1]);
          }
        } else {
          setCurrentPage((p) => Math.max(1, p - 1));
        }
      } else if (e.key === "]" || e.key === "PageDown") {
        e.preventDefault();
        if (e.shiftKey) {
          const next = flaggedPageNumbers.filter((p) => p > currentPage);
          if (next.length > 0) {
            setCurrentPage(next[0]);
          } else if (flaggedPageNumbers.length > 0) {
            setCurrentPage(flaggedPageNumbers[0]);
          }
        } else {
          setCurrentPage((p) => Math.min(pages.length || 1, p + 1));
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentPage, flaggedPageNumbers, pages.length]);

  const [zoom, setZoom] = useState<number>(1.0);
  const [showRuler, setShowRuler] = useState<boolean>(true);
  const [pinnedBaselines, setPinnedBaselines] = useState<number[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);

  // Category counts
  const categoryCounts = React.useMemo(() => {
    let financial = 0;
    let visual = 0;
    let dates = 0;
    const adverseEvidence = evidence.filter((e) => e.severity !== "INFO");

    for (const ev of adverseEvidence) {
      const rId = (ev.ruleId || "").toUpperCase();
      const cat = (ev.category || "").toUpperCase();
      if (
        cat.includes("MATH") ||
        rId.includes("BALANCE") ||
        rId.includes("FINANCIAL") ||
        rId.includes("OPENING") ||
        rId.includes("CLOSING")
      ) {
        financial++;
      } else if (
        cat.includes("IMAGE") ||
        cat.includes("ELA") ||
        rId.includes("TRUFOR") ||
        rId.includes("COPY_MOVE") ||
        rId.includes("ELA")
      ) {
        visual++;
      } else if (
        cat.includes("DATE") ||
        cat.includes("TIMESTAMP") ||
        rId.includes("HOLIDAY") ||
        rId.includes("DATE") ||
        rId.includes("TIMESTAMP")
      ) {
        dates++;
      }
    }
    return {
      all: adverseEvidence.length,
      financial,
      visual,
      dates,
    };
  }, [evidence]);

  // Pan and drag state with single-click drag resolution
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const isMouseDownRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hasDraggedRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const activePage = pages.find((p) => p.pageNumber === currentPage) || pages[0];
  const widthPx = activePage?.widthPx || 1240;
  const heightPx = activePage?.heightPx || 1755;

  // 100% zoom means "page fits the panel width", up to the original 0.65 scale
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let isFirstMeasure = true;
    const observer = new ResizeObserver(([entry]) => {
      // Collapse the page strip on phones, where it would cover half of the viewer
      if (isFirstMeasure && window.innerWidth < 640) setShowThumbnails(false);
      isFirstMeasure = false;
      setViewportWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const baseScale = viewportWidth > 0 ? Math.min(0.65, viewportWidth / widthPx) : 0.65;

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // Left mouse only
    // Capture pointer on the viewport container for fluid, uninterrupted dragging
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    isMouseDownRef.current = true;
    hasDraggedRef.current = false;
    dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    // 1. Panning document
    if (isMouseDownRef.current) {
      const dx = e.clientX - (dragStartRef.current.x + pan.x);
      const dy = e.clientY - (dragStartRef.current.y + pan.y);
      if (Math.hypot(dx, dy) > 3) {
        hasDraggedRef.current = true;
        setIsDragging(true);
      }
      setPan({
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y,
      });
    }

    // 2. Baseline laser ruler coordinate tracking over sheet
    if (showRuler && sheetRef.current) {
      const rect = sheetRef.current.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom &&
        rect.width > 0 &&
        rect.height > 0
      ) {
        const x = ((e.clientX - rect.left) / rect.width) * widthPx;
        const y = ((e.clientY - rect.top) / rect.height) * heightPx;
        setMousePos({ x, y });
      } else {
        setMousePos(null);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    isMouseDownRef.current = false;
    setIsDragging(false);
    hasDraggedRef.current = false;
  };

  // Pin baseline: triggered intentionally via double-click or HUD button (never accidental single-click drags)
  const pinCurrentBaseline = () => {
    if (!mousePos) return;
    const y = mousePos.y;
    if (y >= 0 && y <= heightPx) {
      setPinnedBaselines((prev) => {
        if (prev.length >= 6) return [...prev.slice(1), y];
        return [...prev, y];
      });
    }
  };

  const handleSheetDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    pinCurrentBaseline();
  };

  // Center pan when active finding changes
  useEffect(() => {
    if (!activeEvidenceId) return;
    const targetEv = evidence.find((e) => e.id === activeEvidenceId);
    if (!targetEv || !targetEv.boundingBoxes?.length) return;

    const box = targetEv.boundingBoxes[0];
    if (box.pageNumber !== currentPage) {
      setCurrentPage(box.pageNumber);
    }
  }, [activeEvidenceId, evidence, currentPage]);

  const imageUrl = activePage?.renderedImageUrl
    ? activePage.renderedImageUrl.startsWith("http")
      ? activePage.renderedImageUrl
      : activePage.renderedImageUrl
    : null;

  const [imgError, setImgError] = useState<boolean>(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl, currentPage]);

  return (
    <div className="flex flex-col h-full w-full bg-paper-1 border-r border-rule select-none">
      {/* Top Controls Toolbar */}
      <CanvasToolbar
        zoom={zoom}
        onZoomChange={setZoom}
        currentPage={currentPage}
        totalPages={pages.length || 1}
        onPageChange={setCurrentPage}
        showRuler={showRuler}
        onToggleRuler={setShowRuler}
        pinnedBaselinesCount={pinnedBaselines.length}
        onClearPinnedBaselines={() => setPinnedBaselines([])}
        selectedCategory={selectedCategory}
        onCategoryChange={setSelectedCategory}
        categoryCounts={categoryCounts}
        showThumbnails={showThumbnails}
        onToggleThumbnails={setShowThumbnails}
        flaggedPagesCount={flaggedPageNumbers.length}
      />

      {/* Main Workspace Body: Left Thumbnail Filmstrip Rail + Center Viewport */}
      <div className="flex flex-1 overflow-hidden relative">
        <ThumbnailStrip
          pages={pages}
          currentPage={currentPage}
          onSelectPage={setCurrentPage}
          evidence={evidence}
          isOpen={showThumbnails}
          onToggleOpen={() => setShowThumbnails(false)}
          density={thumbnailDensity}
          onToggleDensity={() =>
            setThumbnailDensity((d) => (d === "expanded" ? "compact" : "expanded"))
          }
        />

        {/* Main Viewport */}
        <div
          ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`flex-1 overflow-hidden relative flex items-start justify-center p-4 bg-paper-1 touch-none ${
          isDragging
            ? "cursor-grabbing"
            : showRuler
            ? "cursor-crosshair"
            : "cursor-grab"
        }`}
      >
        {/* Floating Baseline Laser HUD (Institutional Theme) */}
        {showRuler && mousePos && (
          <div className="absolute top-4 left-4 bg-paper-0/95 backdrop-blur-sm border border-rule px-3 py-1.5 font-mono text-[11px] text-ink-900 flex items-center gap-2 shadow-sm select-none z-30">
            <span className="w-1.5 h-1.5 bg-accent-600" />
            <span className="font-semibold text-ink-900">Level line</span>
            <span className="tabular-nums font-semibold">
              {(mousePos.y * (72 / 150)).toFixed(1)} pt from the top
            </span>
            <span className="text-ink-300">|</span>
            <button
              type="button"
              onClick={pinCurrentBaseline}
              className="px-2 py-0.5 bg-accent-600 text-paper-0 text-[11px] font-semibold hover:bg-ink-700 transition-colors cursor-pointer rounded-lg"
            >
              Keep line
            </button>
            <span className="text-ink-500 text-[11px] hidden sm:inline">or double-click the page</span>
          </div>
        )}

        {/* Transform Container */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "top center",
            transition: isDragging ? "none" : "transform 0.1s ease-out",
          }}
          className="relative shadow-2xl bg-white border border-rule shrink-0"
        >
          <div
            ref={sheetRef}
            onDoubleClick={handleSheetDoubleClick}
            style={{ width: `${widthPx * baseScale}px`, height: `${heightPx * baseScale}px` }}
            className="relative overflow-hidden bg-white"
          >
            {imageUrl && !imgError ? (
              /* Layer 0: Original Rendered Canvas Image */
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                ref={(img) => {
                  // The image can fail before React attaches onError
                  if (img?.complete && img.naturalWidth === 0) setImgError(true);
                }}
                src={imageUrl}
                alt={`Page ${currentPage}`}
                draggable={false}
                onError={() => setImgError(true)}
                className="w-full h-full object-contain pointer-events-none select-none"
              />
            ) : (
              /* The page picture is missing or could not be loaded */
              <div className="w-full h-full p-10 flex flex-col items-center justify-center text-center bg-white text-ink-700">
                <span className="text-lg font-semibold text-ink-900">Page {currentPage}</span>
                <p className="mt-1 text-sm max-w-xs leading-relaxed">
                  {pages.length === 0
                    ? "No document has been uploaded for this case."
                    : "The picture of this page could not be loaded. The marks below still show where the findings are."}
                </p>
              </div>
            )}

            {/* Layer 1: Vector Bounding Boxes & Sub-pixel Baseline Guides */}
            <BoundingBoxLayer
              evidence={evidence}
              currentPage={currentPage}
              canvasWidth={widthPx}
              canvasHeight={heightPx}
              activeEvidenceId={activeEvidenceId}
              onSelectEvidence={onSelectEvidence}
              onNavigatePage={(p) => setCurrentPage(p)}
              showRuler={showRuler}
              mousePos={mousePos}
              pinnedBaselines={pinnedBaselines}
              selectedCategory={selectedCategory}
            />
          </div>
        </div>

        {/* Viewport Floating Indicator */}
        <div className="absolute bottom-4 left-4 right-4 w-fit rounded-md bg-paper-0/90 backdrop-blur-sm border border-rule px-3 py-1.5 font-mono text-[11px] text-ink-700 pointer-events-none flex items-center gap-3">
          <span className="tabular-nums">Zoom {Math.round(zoom * 100)}%</span>
        </div>
      </div>
    </div>
  </div>
  );
}
