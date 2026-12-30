"use client";

import React from "react";
import { useParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ForensicCanvas } from "@/components/canvas/ForensicCanvas";
import { RiskGaugeBlock } from "@/components/dossier/RiskGaugeBlock";
import { LedgerMathTable } from "@/components/dossier/LedgerMathTable";
import { SplitLedgerEvidenceViewer } from "@/components/dossier/SplitLedgerEvidenceViewer";
import { AnalystOverrideModal } from "@/components/dossier/AnalystOverrideModal";
import { CreditOfficerBriefing } from "@/components/dossier/CreditOfficerBriefing";
import { SwarmChatDrawer } from "@/components/agents/SwarmChatDrawer";
import { StudioHeader } from "@/components/dossier/StudioHeader";
import { PipelineExecutionBanner } from "@/components/dossier/PipelineExecutionBanner";
import { ClassificationProfileCard } from "@/components/dossier/ClassificationProfileCard";
import { DossierActionRibbon } from "@/components/dossier/DossierActionRibbon";
import { PipelineAuditChecklist } from "@/components/dossier/PipelineAuditChecklist";
import { DocketLoadingView } from "@/components/dossier/DocketLoadingView";
import { DocketErrorView } from "@/components/dossier/DocketErrorView";
import { FindingsTab } from "@/components/dossier/tabs/FindingsTab";
import { CustodyTab } from "@/components/dossier/tabs/CustodyTab";
import { RegulatoryTab } from "@/components/dossier/tabs/RegulatoryTab";
import { WorkspaceSplitter } from "@/components/canvas/WorkspaceSplitter";
import { useInvestigationDocket } from "@/lib/hooks/useInvestigationDocket";

function DetailSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group">
      <summary className="flex items-center gap-2 px-5 py-3.5 cursor-pointer list-none select-none text-sm text-ink-900 hover:bg-accent-50 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="w-4 h-4 text-ink-500 transition-transform group-open:rotate-90" />
        <span className="font-semibold">{title}</span>
        <span className="text-xs text-ink-500">{hint}</span>
      </summary>
      <div className="px-5 pb-5 pt-1">{children}</div>
    </details>
  );
}

const subscribeToStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** The width saved in this browser, in percent, or null when there is none that fits. */
function readSplitRatio(key: string): number | null {
  try {
    const value = parseFloat(localStorage.getItem(key) ?? "");
    return value >= 20 && value <= 80 ? value : null;
  } catch {
    return null;
  }
}

export default function InvestigationWorkspacePage() {
  const params = useParams();
  const investigationId = params?.id as string;

  const {
    isSample,
    investigation,
    documentType,
    pages,
    evidence,
    risk,
    fetchError,
    custodyEvents,
    activeEvidenceId,
    setActiveEvidenceId,
    isOverrideOpen,
    setIsOverrideOpen,
    activeTab,
    setActiveTab,
    viewMode,
    setViewMode,
    focusedPageNumber,
    setFocusedPageNumber,
    selectedRowIndex,
    setSelectedRowIndex,
    isLoading,
    isAnalyzing,
    pipelineRun,
    isChatDrawerOpen,
    setIsChatDrawerOpen,
    handleCitationClick,
    handleReanalyze,
    handleOverrideSave,
    handleDownloadRfcToken,
    caseNumber,
    caseTitle,
    isFinancial,
    stage6,
    financialData,
    stage0Classifier,
    getStageStatus,
  } = useInvestigationDocket(investigationId);

  const adverseEvidenceCount = React.useMemo(
    () => evidence.filter((e) => e.severity !== "INFO").length,
    [evidence]
  );

  // Worst first, for the "Main reasons" list
  const rankedFindings = React.useMemo(() => {
    const rank: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    return evidence
      .filter((e) => e.severity !== "INFO")
      .sort((a, b) => (rank[a.severity] ?? 4) - (rank[b.severity] ?? 4));
  }, [evidence]);

  const isRunning =
    isAnalyzing || pipelineRun?.status === "RUNNING" || investigation?.status === "PROCESSING";

  // The checks finished, but no transaction rows could be read (usually a scan or a photo)
  const tableMissing =
    !isSample && isFinancial && stage6?.status === "COMPLETED" && !financialData?.rows?.length;

  const showEvidence = (id: string | null) => {
    setActiveEvidenceId(id);
    const ev = evidence.find((e) => e.id === id);
    const page = ev?.boundingBoxes?.[0]?.pageNumber ?? ev?.pageNumber;
    if (page) setFocusedPageNumber(page);
  };

  const openFinding = (id: string) => {
    setActiveTab("findings");
    showEvidence(id);
  };

  // Findings that the risk engine recorded but gave no weight to (overall score is 0)
  const findingsUnscored = adverseEvidenceCount > 0 && risk?.overallScore === 0;

  // ── Adjustable Workbench Division State (Viewer vs. Explanation) ──────────
  const workbenchRef = React.useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = React.useState<boolean>(false);

  // Each view keeps its own width: the one just set, else the one saved in this browser, else the default
  const splitKey = `deeptrace_split_pct_${viewMode}`;
  const savedRatio = React.useSyncExternalStore(
    subscribeToStorage,
    () => readSplitRatio(splitKey),
    () => null
  );
  const [chosenRatio, setChosenRatio] = React.useState<Record<string, number>>({});
  const splitRatio =
    chosenRatio[splitKey] ?? savedRatio ?? (viewMode === "split" && isFinancial ? 50 : 58);
  const setSplitRatio = React.useCallback(
    (value: number) => setChosenRatio((prev) => ({ ...prev, [splitKey]: value })),
    [splitKey]
  );

  // Save the width once the reader lets go
  React.useEffect(() => {
    const value = chosenRatio[splitKey];
    if (isDragging || value === undefined) return;
    try {
      localStorage.setItem(splitKey, value.toFixed(1));
    } catch {}
  }, [chosenRatio, splitKey, isDragging]);

  // Handle pointer down on the splitter grip
  const handleSplitterPointerDown = React.useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      setIsDragging(true);
    },
    []
  );

  // Reset split ratio to default on double-click
  const handleResetSplit = React.useCallback(() => {
    try {
      localStorage.removeItem(splitKey);
    } catch {}
    setChosenRatio((prev) => {
      const next = { ...prev };
      delete next[splitKey];
      return next;
    });
  }, [splitKey]);

  // Keyboard navigation for splitter handle
  const handleSplitterKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSplitRatio(Math.max(20, splitRatio - 2));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSplitRatio(Math.min(80, splitRatio + 2));
      } else if (e.key === "Home" || e.key === "Enter") {
        e.preventDefault();
        handleResetSplit();
      }
    },
    [handleResetSplit, setSplitRatio, splitRatio]
  );

  // Track global pointer movements during active drag
  React.useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (!workbenchRef.current) return;
      const rect = workbenchRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const mouseX = e.clientX - rect.left;
      const rawPct = (mouseX / rect.width) * 100;

      // Minimum 320px for viewer, minimum 360px for explanation pane
      const minPct = Math.max(20, (320 / rect.width) * 100);
      const maxPct = Math.min(80, ((rect.width - 360) / rect.width) * 100);
      const clamped = Math.min(Math.max(rawPct, minPct), maxPct);

      setSplitRatio(clamped);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging, setSplitRatio]);

  if (isLoading) {
    return <DocketLoadingView />;
  }

  if (!isSample && (fetchError || !investigation)) {
    return (
      <DocketErrorView
        investigationId={investigationId}
        fetchError={fetchError}
      />
    );
  }

  const verdictCard = (
    <RiskGaugeBlock
      assessment={risk}
      findings={rankedFindings}
      onSelectFinding={openFinding}
      isCalculating={isRunning}
      tableMissing={tableMissing}
      onOpenOverride={isSample ? undefined : () => setIsOverrideOpen(true)}
    />
  );

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-4rem)] w-full lg:overflow-hidden text-ink-900">
      <StudioHeader
        caseNumber={caseNumber}
        caseTitle={caseTitle}
        isSample={isSample}
        isFinancial={isFinancial}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {/* On phones and tablets the result comes before the document */}
      <div className="lg:hidden p-4 sm:p-6 border-b border-rule">{verdictCard}</div>

      {/* Asymmetric split workbench: side by side on desktop, stacked on phones and tablets */}
      <div ref={workbenchRef} className="flex flex-col lg:flex-row flex-1 lg:overflow-hidden relative">
        {/* Column 1: Sticky Left Forensic Canvas (Viewer Window) */}
        <div
          style={{ "--pane": `${splitRatio}%` } as React.CSSProperties}
          className="w-full lg:w-[var(--pane)] h-[70vh] lg:h-full flex flex-col relative border-b lg:border-b-0 lg:border-r border-rule shrink-0 overflow-hidden"
        >
          <ForensicCanvas
            pages={pages}
            evidence={evidence}
            activeEvidenceId={activeEvidenceId}
            onSelectEvidence={(id) => {
              setSelectedRowIndex(null);
              showEvidence(id);
            }}
            currentPage={focusedPageNumber ?? 1}
            onPageChange={setFocusedPageNumber}
          />
        </div>

        {/* Resizable Divider Between Viewer and Explanation Windows */}
        <WorkspaceSplitter
          splitRatio={splitRatio}
          isDragging={isDragging}
          onPointerDown={handleSplitterPointerDown}
          onDoubleClick={handleResetSplit}
          onKeyDown={handleSplitterKeyDown}
        />

        {/* Column 2: Right Interactive Pane (Split Ledger or Full Dossier Explanation Window) */}
        {viewMode === "split" && isFinancial ? (
          <div
            style={{ "--pane": `${100 - splitRatio}%` } as React.CSSProperties}
            className="w-full lg:w-[var(--pane)] h-[85vh] lg:h-full lg:flex-1 flex flex-col overflow-hidden bg-paper-0 min-w-0"
          >
            <SplitLedgerEvidenceViewer
              rows={financialData?.rows}
              evidence={evidence}
              financialData={financialData}
              activeEvidenceId={activeEvidenceId}
              selectedRowIndex={selectedRowIndex}
              documentPage={focusedPageNumber ?? 1}
              onSelectRow={(row, index) => {
                setSelectedRowIndex(index);
                if (row.pageNumber) {
                  setFocusedPageNumber(row.pageNumber);
                }
                if (row.isTampered) {
                  const mathEv = evidence.find(
                    (e) =>
                      (e.category === "MATH_RECONCILIATION_FAIL" ||
                        e.category === "MATHEMATICAL_MISMATCH" ||
                        (e.ruleId || "").includes("MATH")) &&
                      (!row.pageNumber || e.pageNumber === row.pageNumber)
                  );
                  if (mathEv) {
                    setActiveEvidenceId(mathEv.id);
                  }
                }
              }}
              onSelectEvidence={showEvidence}
              onFocusCanvas={(pageNumber) => {
                setFocusedPageNumber(pageNumber);
              }}
            />
          </div>
        ) : (
          <div
            style={{ "--pane": `${100 - splitRatio}%` } as React.CSSProperties}
            className="w-full lg:w-[var(--pane)] lg:flex-1 lg:h-full lg:overflow-y-auto p-4 sm:p-6 space-y-6 min-w-0"
          >
            <PipelineExecutionBanner
              isAnalyzing={isAnalyzing}
              pipelineRun={pipelineRun}
              investigationStatus={investigation?.status}
            />

            {/* The answer first */}
            <div className="hidden lg:block">{verdictCard}</div>

            <DossierActionRibbon
              activeTab={activeTab}
              onSelectTab={setActiveTab}
              evidenceCount={adverseEvidenceCount}
              isFinancial={isFinancial}
              onOpenChat={() => setIsChatDrawerOpen(true)}
              isSample={isSample}
              isAnalyzing={isAnalyzing}
              onReanalyze={handleReanalyze}
            />

            {/* Tab Views */}
            {activeTab === "findings" && (
              <FindingsTab
                evidence={evidence}
                hasResult={!isRunning && !["pending", "failed", "clean"].includes(risk.id)}
                tableMissing={tableMissing}
                isUnscored={findingsUnscored}
                activeEvidenceId={activeEvidenceId}
                onSelectEvidence={showEvidence}
                onFocusCanvas={(pageNum) => setFocusedPageNumber(pageNum)}
              />
            )}

            {activeTab === "ledger" && isFinancial && (
              <div className="space-y-4">
                <LedgerMathTable
                  rows={financialData?.rows}
                  evidence={evidence}
                  onSelectRow={() => {
                    const mathEv = evidence.find(
                      (e) =>
                        e.category === "MATHEMATICAL_MISMATCH" ||
                        e.category === "MATH_RECONCILIATION_FAIL" ||
                        (e.ruleId || "").includes("BALANCE") ||
                        (e.ruleId || "").includes("LEDGER")
                    );
                    if (mathEv) showEvidence(mathEv.id);
                  }}
                  onSelectEvidence={showEvidence}
                  onFocusCanvas={(pageNum) => setFocusedPageNumber(pageNum)}
                />
              </div>
            )}

            {activeTab === "iban" && (
              <RegulatoryTab
                activeTab={activeTab}
                financialData={financialData}
                evidence={evidence}
                onFocusCanvas={(pageNum) => setFocusedPageNumber(pageNum)}
              />
            )}

            {activeTab === "custody" && (
              <CustodyTab
                custodyEvents={custodyEvents}
                onDownloadRfcToken={handleDownloadRfcToken}
              />
            )}

            {/* Extra detail, closed until someone wants it */}
            <div className="divide-y divide-rule border border-rule rounded-2xl bg-paper-0 shadow-sm overflow-hidden">
              <DetailSection title="Written summary" hint="English and Urdu">
                <CreditOfficerBriefing
                  investigationId={investigationId}
                  assessment={risk}
                  findings={rankedFindings}
                  isRunning={isRunning}
                  tableMissing={tableMissing}
                />
              </DetailSection>
              <DetailSection title="Checks that were run" hint="8 steps">
                <div className="space-y-3">
                  <ClassificationProfileCard
                    classifier={stage0Classifier}
                    documentType={documentType}
                  />
                  <PipelineAuditChecklist
                    getStageStatus={getStageStatus}
                    custodyEvents={custodyEvents}
                    evidence={evidence}
                    isFinancial={isFinancial}
                    tableMissing={tableMissing}
                    hasRun={isSample || Boolean(pipelineRun)}
                  />
                </div>
              </DetailSection>
            </div>
          </div>
        )}
      </div>

      {isOverrideOpen && <AnalystOverrideModal
        isOpen
        onClose={() => setIsOverrideOpen(false)}
        currentScore={risk.overallScore}
        authenticityScore={risk.authenticityScore}
        transactionRiskScore={risk.transactionRiskScore}
        onSave={handleOverrideSave}
      />}

      <SwarmChatDrawer
        investigationId={investigationId}
        isOpen={isChatDrawerOpen}
        onClose={() => setIsChatDrawerOpen(false)}
        mode="drawer"
        onCitationClick={handleCitationClick}
      />
    </div>
  );
}
