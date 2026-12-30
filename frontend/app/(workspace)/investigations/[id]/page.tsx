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
      <summary className="flex items-center gap-2 px-4 py-3 cursor-pointer list-none select-none text-sm text-ink-900 hover:bg-paper-1 rounded-xl [&::-webkit-details-marker]:hidden">
        <ChevronRight className="w-4 h-4 text-ink-500 transition-transform group-open:rotate-90" />
        <span className="font-semibold">{title}</span>
        <span className="text-xs text-ink-500">{hint}</span>
      </summary>
      <div className="px-4 pb-4 pt-1">{children}</div>
    </details>
  );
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

  const showEvidence = (id: string) => {
    setActiveEvidenceId(id);
    const ev = evidence.find((e) => e.id === id);
    if (ev && ev.pageNumber) setFocusedPageNumber(ev.pageNumber);
  };

  const openFinding = (id: string) => {
    setActiveTab("findings");
    showEvidence(id);
  };

  // Findings that the risk engine recorded but gave no weight to (overall score is 0)
  const findingsUnscored = adverseEvidenceCount > 0 && risk?.overallScore === 0;

  // ── Adjustable Workbench Division State (Viewer vs. Explanation) ──────────
  const workbenchRef = React.useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = React.useState<number>(() =>
    viewMode === "split" && isFinancial ? 50 : 58
  );
  const [isDragging, setIsDragging] = React.useState<boolean>(false);

  // Restore saved ratio for active viewMode or fall back to default
  React.useEffect(() => {
    try {
      const key = `deeptrace_split_pct_${viewMode}`;
      const saved = localStorage.getItem(key);
      if (saved) {
        const val = parseFloat(saved);
        if (!isNaN(val) && val >= 20 && val <= 80) {
          setSplitRatio(val);
          return;
        }
      }
    } catch {}
    setSplitRatio(viewMode === "split" && isFinancial ? 50 : 58);
  }, [viewMode, isFinancial]);

  // Persist user-adjusted split ratio to localStorage
  React.useEffect(() => {
    if (!isDragging) {
      try {
        const key = `deeptrace_split_pct_${viewMode}`;
        localStorage.setItem(key, splitRatio.toFixed(1));
      } catch {}
    }
  }, [splitRatio, isDragging, viewMode]);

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
    const def = viewMode === "split" && isFinancial ? 50 : 58;
    setSplitRatio(def);
    try {
      localStorage.removeItem(`deeptrace_split_pct_${viewMode}`);
    } catch {}
  }, [viewMode, isFinancial]);

  // Keyboard navigation for splitter handle
  const handleSplitterKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSplitRatio((prev) => Math.max(20, Math.min(80, prev - 2)));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSplitRatio((prev) => Math.max(20, Math.min(80, prev + 2)));
      } else if (e.key === "Home" || e.key === "Enter") {
        e.preventDefault();
        handleResetSplit();
      }
    },
    [handleResetSplit]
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
  }, [isDragging]);

  if (isLoading) {
    return <DocketLoadingView documentType={documentType} />;
  }

  if (!isSample && (fetchError || !investigation)) {
    return (
      <DocketErrorView
        investigationId={investigationId}
        documentType={documentType}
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
    <div className="flex flex-col min-h-screen lg:h-screen w-full lg:overflow-hidden bg-paper-0 text-ink-900">
      <StudioHeader
        caseNumber={caseNumber}
        caseTitle={caseTitle}
        documentType={documentType}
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
              setActiveEvidenceId(id);
              if (id) {
                const ev = evidence.find((e) => e.id === id);
                if (ev && ev.pageNumber) {
                  setFocusedPageNumber(ev.pageNumber);
                }
              }
            }}
            focusedPageNumber={focusedPageNumber}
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
              onSelectEvidence={(evId) => {
                setActiveEvidenceId(evId);
                const ev = evidence.find((e) => e.id === evId);
                if (ev && ev.pageNumber) {
                  setFocusedPageNumber(ev.pageNumber);
                }
              }}
              onFocusCanvas={(pageNumber) => {
                setFocusedPageNumber(pageNumber);
              }}
            />
          </div>
        ) : (
          <div
            style={{ "--pane": `${100 - splitRatio}%` } as React.CSSProperties}
            className="w-full lg:w-[var(--pane)] lg:flex-1 lg:h-full lg:overflow-y-auto bg-paper-0 p-4 sm:p-6 space-y-6 min-w-0"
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
                onSelectEvidence={(id) => {
                  setActiveEvidenceId(id);
                  if (id) {
                    const ev = evidence.find((e) => e.id === id);
                    if (ev && ev.pageNumber) {
                      setFocusedPageNumber(ev.pageNumber);
                    }
                  }
                }}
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
                    if (mathEv) {
                      setActiveEvidenceId(mathEv.id);
                      if (mathEv.pageNumber) setFocusedPageNumber(mathEv.pageNumber);
                    }
                  }}
                  onSelectEvidence={(id) => {
                    setActiveEvidenceId(id);
                    const ev = evidence.find((e) => e.id === id);
                    if (ev && ev.pageNumber) {
                      setFocusedPageNumber(ev.pageNumber);
                    }
                  }}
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
            <div className="divide-y divide-rule border border-rule rounded-xl bg-paper-0">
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

      <AnalystOverrideModal
        isOpen={isOverrideOpen}
        onClose={() => setIsOverrideOpen(false)}
        currentScore={risk.overallScore}
        authenticityScore={risk.authenticityScore}
        transactionRiskScore={risk.transactionRiskScore}
        onSave={handleOverrideSave}
      />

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
