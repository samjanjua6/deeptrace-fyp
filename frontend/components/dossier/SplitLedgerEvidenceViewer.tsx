"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { formatPKR } from "@/lib/formatters";
import { EvidenceItem, FinancialData, LedgerRow } from "@/lib/types/forensics";
import { plainFinding, sentenceCase } from "@/lib/plain";
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Crosshair,
  Type,
  Calculator,
  X,
} from "lucide-react";

interface SplitLedgerEvidenceViewerProps {
  rows?: LedgerRow[];
  evidence?: EvidenceItem[];
  financialData?: FinancialData;
  activeEvidenceId?: string | null;
  selectedRowIndex?: number | null;
  /** The page of the document shown beside the table */
  documentPage?: number;
  onSelectRow?: (row: LedgerRow, index: number) => void;
  onSelectEvidence?: (evidenceId: string) => void;
  onFocusCanvas?: (pageNumber: number, bbox?: [number, number, number, number]) => void;
}

const SUMMARY_LOOK = {
  red: "bg-forensic-red border-forensic-red text-white",
  amber: "bg-amber-50 border-amber-200 text-amber-950",
  green: "bg-forensic-green/10 border-forensic-green/30 text-forensic-green",
  grey: "bg-paper-2 border-rule text-ink-500",
};

export function SplitLedgerEvidenceViewer({
  rows,
  evidence = [],
  financialData,
  activeEvidenceId,
  selectedRowIndex: externalSelectedIndex,
  documentPage = 1,
  onSelectRow,
  onSelectEvidence,
  onFocusCanvas,
}: SplitLedgerEvidenceViewerProps) {
  const displayRows = useMemo(() => rows || [], [rows]);
  const [onlyWrong, setOnlyWrong] = useState(false);
  // With one page chosen, the table and the document always show the same page
  const [onePage, setOnePage] = useState(false);
  const pageFilter = onePage ? documentPage : null;
  const [searchQuery, setSearchQuery] = useState<string>("");

  const activeRowRef = useRef<HTMLTableRowElement>(null);

  // The row that belongs to the finding selected on the document
  const matchedIndex = useMemo(() => {
    const targetEv = evidence.find((e) => e.id === activeEvidenceId);
    if (!targetEv) return null;

    // Find row matching this evidence item's page and value
    const matchIdx = displayRows.findIndex((r) => {
      const evPages = targetEv.boundingBoxes?.map((b) => b.pageNumber) || [];
      if (targetEv.pageNumber) evPages.push(targetEv.pageNumber);
      if (targetEv.technicalDetails?.anchors) {
        for (const a of targetEv.technicalDetails.anchors) {
          if (a.pageNumber) evPages.push(a.pageNumber);
        }
      }
      if (r.pageNumber && evPages.length > 0 && !evPages.includes(r.pageNumber)) return false;
      const actualVal = (targetEv.actualValue || "").replace(/[^0-9.]/g, "");
      const recBal = String(r.recordedBalance);
      const disc = String(Math.abs(r.discrepancy));
      return (
        (actualVal && (recBal.includes(actualVal) || actualVal.includes(recBal))) ||
        (r.isTampered && disc && targetEv.discrepancy?.includes(disc))
      );
    });

    return matchIdx === -1 ? null : matchIdx;
  }, [activeEvidenceId, evidence, displayRows]);

  // A row the reader clicked wins over the row of the selected finding
  const selectedIndex = externalSelectedIndex ?? matchedIndex;

  // Auto-scroll to selected row
  useEffect(() => {
    if (selectedIndex !== null && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedIndex]);

  // Identify typography findings on document
  const typographyFindings = useMemo(() => {
    return evidence.filter(
      (e) =>
        e.severity !== "INFO" &&
        (e.category === "FONT_BASELINE_INCONSISTENCY" ||
          (e.ruleId || "").includes("FONT") ||
          (e.ruleId || "").includes("BASELINE") ||
          (e.ruleId || "").includes("TEMPLATE_UNAUTHORIZED_FONT"))
    );
  }, [evidence]);

  // Identify math mismatch findings
  const mathFindings = useMemo(() => {
    return evidence.filter(
      (e) =>
        e.severity !== "INFO" &&
        (e.category === "MATHEMATICAL_MISMATCH" ||
          e.category === "MATH_RECONCILIATION_FAIL" ||
          (e.ruleId || "").includes("BALANCE") ||
          (e.ruleId || "").includes("LEDGER") ||
          (e.ruleId || "").includes("MATH"))
    );
  }, [evidence]);

  // Financial summary metrics
  const statedOpening = financialData?.stated_opening;
  const statedClosing = financialData?.stated_closing;
  const impliedClosing = financialData?.implied_closing;
  const closingDiscrepancy = financialData?.closing_discrepancy;

  // Pages are missing from the file, and nothing else is wrong with the opening and closing balance
  const partMissing =
    mathFindings.some((e) => e.ruleId === "RULE_PK_STATEMENT_INCOMPLETE") &&
    !mathFindings.some((e) => /_(OPENING|CLOSING)_BALANCE_MISMATCH$/.test(e.ruleId || ""));

  // Pages with rows, and the page that is shown now
  const availablePages = useMemo(() => {
    const pSet = new Set<number>(pageFilter ? [pageFilter] : []);
    displayRows.forEach((r) => {
      if (r.pageNumber) pSet.add(r.pageNumber);
    });
    return Array.from(pSet).sort((a, b) => a - b);
  }, [displayRows, pageFilter]);

  // Rows of the chosen page. The counts are about these rows.
  const pageRows = useMemo(
    () =>
      displayRows
        .map((r, originalIdx) => ({ ...r, originalIdx }))
        .filter((r) => !pageFilter || r.pageNumber === pageFilter),
    [displayRows, pageFilter]
  );
  const wrongCount = pageRows.filter((r) => r.isTampered).length;
  const uncheckedCount = pageRows.filter((r) => r.afterGap).length;

  const summary: { text: string; tone: "red" | "amber" | "green" | "grey" } =
    displayRows.length === 0
      ? { text: "No transactions read", tone: "grey" }
      : pageRows.length === 0
        ? { text: "No transactions on this page", tone: "grey" }
        : wrongCount > 0
          ? { text: `${wrongCount} ${wrongCount === 1 ? "row does" : "rows do"} not add up`, tone: "red" }
          : uncheckedCount > 0
            ? { text: "Pages are missing before a row", tone: "amber" }
            : pageFilter
              ? { text: "All rows on this page add up", tone: "green" }
              : partMissing
                ? { text: "Part of the statement is missing", tone: "amber" }
                : financialData?.reconciled === false
                  ? { text: "Opening or closing balance does not match", tone: "red" }
                  : { text: "All rows add up", tone: "green" };

  // Filtered rows
  const filteredRows = useMemo(() => {
    return pageRows.filter((r) => {
      if (onlyWrong && !r.isTampered) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const pMatch = (r.particulars || "").toLowerCase().includes(q);
        const dMatch = (r.date || "").toLowerCase().includes(q);
        const bMatch = String(r.recordedBalance).includes(q);
        return pMatch || dMatch || bMatch;
      }
      return true;
    });
  }, [pageRows, onlyWrong, searchQuery]);

  const handleRowClick = (row: LedgerRow & { originalIdx: number }) => {
    onSelectRow?.(row, row.originalIdx);

    // If row is tampered or has math discrepancy, find corresponding evidence item
    const matchingEv = mathFindings.find((e) => {
      const evPages = e.boundingBoxes?.map((b) => b.pageNumber) || [];
      if (e.pageNumber) evPages.push(e.pageNumber);
      if (e.technicalDetails?.anchors) {
        for (const a of e.technicalDetails.anchors) {
          if (a.pageNumber) evPages.push(a.pageNumber);
        }
      }
      if (row.pageNumber && evPages.length > 0 && !evPages.includes(row.pageNumber)) return false;
      return true;
    });

    if (matchingEv) {
      onSelectEvidence?.(matchingEv.id);
    }

    // Auto-focus left PDF canvas on this row's page
    if (row.pageNumber) {
      onFocusCanvas?.(row.pageNumber);
    }
  };

  const selectedRow = selectedIndex !== null && displayRows[selectedIndex] ? displayRows[selectedIndex] : null;

  // Correlate font discrepancies for selected row's page
  const selectedRowTypography = useMemo(() => {
    if (!selectedRow) return null;
    const pageNum = selectedRow.pageNumber || 1;
    const pageTypo = typographyFindings.filter((t) => (t.pageNumber || 1) === pageNum);
    return pageTypo.length > 0 ? pageTypo[0] : null;
  }, [selectedRow, typographyFindings]);

  return (
    <div className="flex flex-col h-full w-full bg-paper-0 border-l border-rule overflow-hidden text-ink-900 font-sans">
      {/* ───────────────────────────────────────────────────────────── */}
      {/* Top Header: Invariant Health & Forensic Audit Summary          */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="p-4 bg-paper-1 border-b border-rule flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-accent-600" />
            <span className="font-serif text-xl text-ink-900 tracking-tight">
              Running balance check
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md border ${SUMMARY_LOOK[summary.tone]}`}
            >
              {summary.tone === "green" ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : summary.tone !== "grey" ? (
                <AlertTriangle className="w-3 h-3" />
              ) : null}
              {summary.text}
            </span>
            <span className="text-[11px] text-ink-500 border border-rule px-1.5 py-0.5 bg-paper-0 rounded-md">
              {pageRows.length} {pageRows.length === 1 ? "row" : "rows"}
            </span>
          </div>
        </div>

        {/* Financial Continuity Metrics Pill Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
          <div className="bg-paper-0 px-3 py-2 border border-rule rounded-lg">
            <span className="text-ink-700 block text-[11px] font-semibold">Opening, as printed</span>
            <span className="font-bold text-ink-900 tabular-nums text-sm">
              {statedOpening !== undefined && statedOpening !== null ? formatPKR(statedOpening) : "—"}
            </span>
          </div>

          <div className="bg-paper-0 px-3 py-2 border border-rule rounded-lg">
            <span className="text-ink-700 block text-[11px] font-semibold">Closing, as printed</span>
            <span className="font-bold text-ink-900 tabular-nums text-sm">
              {statedClosing !== undefined && statedClosing !== null ? formatPKR(statedClosing) : "—"}
            </span>
          </div>

          <div className="bg-paper-0 px-3 py-2 border border-rule rounded-lg">
            <span className="text-ink-700 block text-[11px] font-semibold">Closing, calculated</span>
            <span
              className={`font-bold tabular-nums text-sm ${
                !closingDiscrepancy ? "text-forensic-green" : partMissing ? "text-forensic-amber" : "text-forensic-red"
              }`}
            >
              {impliedClosing !== undefined && impliedClosing !== null ? formatPKR(impliedClosing) : "—"}
            </span>
          </div>

          <div
            className={`p-2 border ${
              !closingDiscrepancy
                ? "bg-emerald-50 border-emerald-200 text-emerald-900 font-bold"
                : partMissing
                  ? "bg-amber-50 border-amber-200 text-amber-950 font-bold"
                  : "bg-red-50 border-red-200 text-red-900 font-bold"
            } rounded-lg`}
          >
            <span className="block text-[11px] font-semibold">Difference</span>
            <span className="font-bold tabular-nums text-sm">
              {closingDiscrepancy
                ? `${closingDiscrepancy > 0 ? "+" : ""}${formatPKR(closingDiscrepancy)}`
                : "0.00 PKR"}
            </span>
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Filter Ribbon & Search Bar                                     */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="px-3 py-2 bg-paper-0 border-b border-rule flex flex-wrap items-center justify-between gap-2 text-xs select-none">
        <div className="flex items-center gap-1.5">
          {availablePages.length > 1 && (
            <select
              aria-label="Page"
              value={pageFilter ?? "ALL"}
              onChange={(e) => {
                const page = e.target.value === "ALL" ? null : Number(e.target.value);
                setOnePage(page !== null);
                if (page) onFocusCanvas?.(page);
              }}
              className="px-2 py-1 text-[11px] font-sans border border-rule bg-paper-1 text-ink-800 cursor-pointer rounded-md"
            >
              <option value="ALL">All pages</option>
              {availablePages.map((p) => (
                <option key={p} value={p}>
                  Page {p}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            aria-pressed={onlyWrong}
            disabled={wrongCount === 0 && !onlyWrong}
            title={onlyWrong ? "Show every row again" : "Show only the rows that do not add up"}
            onClick={() => setOnlyWrong((on) => !on)}
            className={`px-2 py-1 text-[11px] font-bold border transition-colors cursor-pointer disabled:cursor-default flex items-center gap-1 ${
              onlyWrong
                ? "bg-forensic-red text-white border-forensic-red"
                : wrongCount > 0
                  ? "bg-forensic-red/10 text-forensic-red border-forensic-red/40 hover:bg-forensic-red/20"
                  : "bg-paper-1 text-ink-600 border-rule"
            } rounded-md`}
          >
            <AlertTriangle className="w-3 h-3" />
            Do not add up ({wrongCount})
            {onlyWrong && <X className="w-3 h-3" aria-hidden />}
          </button>
        </div>

        {/* Quick Search */}
        <div className="relative flex items-center">
          <Search className="w-3 h-3 text-ink-400 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search description or PKR…"
            className="pl-7 pr-2 py-1 text-[11px] font-sans border border-rule bg-paper-1 text-ink-900 placeholder:text-ink-400 w-36 sm:w-48 focus:outline-none focus:border-accent-500 rounded-md"
          />
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Scrollable Transaction Ledger Table                            */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto overflow-x-auto">
        <table className="w-full text-left font-sans text-xs border-collapse">
          <thead className="sticky top-0 bg-paper-2 border-b border-rule z-10 select-none shadow-xs text-[11px] text-ink-700 font-bold">
            <tr>
              <th className="py-2.5 px-2.5 w-10 text-center">#</th>
              <th className="py-2.5 px-2.5 w-24">Date</th>
              <th className="py-2.5 px-3">Description</th>
              <th className="py-2.5 px-2.5 text-right w-24">Debit (PKR)</th>
              <th className="py-2.5 px-2.5 text-right w-24">Credit (PKR)</th>
              <th className="py-2.5 px-2.5 text-right w-28">Balance (PKR)</th>
              <th className="py-2.5 px-2 text-center w-20">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule/60">
            {displayRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-12 text-center text-xs text-ink-700 font-sans space-y-2">
                  <div className="font-bold text-ink-900">
                    No transactions could be read
                  </div>
                  <div className="text-[11px] text-ink-700 max-w-sm mx-auto">
                    No table was found in this file, so the balances were not checked. This often happens with scans and photos.
                  </div>
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-xs text-ink-600">
                  {searchQuery.trim()
                    ? "No transactions match your search."
                    : pageRows.length === 0
                      ? "There are no transactions on this page."
                      : pageFilter
                        ? "No row on this page has a wrong balance."
                        : "No row has a wrong balance."}
                </td>
              </tr>
            ) : (
              filteredRows.map((r) => {
                const isSelected = selectedIndex === r.originalIdx;
                return (
                  <tr
                    key={r.originalIdx}
                    ref={isSelected ? activeRowRef : null}
                    onClick={() => handleRowClick(r)}
                    className={`transition-colors cursor-pointer group select-none ${
                      isSelected
                        ? "bg-accent-100/70 ring-1 ring-inset ring-accent-400 font-semibold"
                        : r.isTampered
                        ? "bg-forensic-red/10 hover:bg-forensic-red/15 text-forensic-red font-semibold border-l-4 border-forensic-red"
                        : "hover:bg-paper-1 text-ink-800"
                    }`}
                  >
                    <td className="py-2 px-2 text-center tabular-nums text-ink-700 text-[11px] font-semibold">
                      {r.originalIdx + 1}
                    </td>

                    <td className="py-2 px-2.5 whitespace-nowrap tabular-nums text-ink-900">
                      <div className="flex items-center gap-1.5">
                        {r.pageNumber && (
                          <span
                            className="text-[11px] font-sans text-ink-800 font-bold border border-rule px-1.5 py-0.2 bg-paper-1 flex-shrink-0 rounded-md"
                            title={`Statement Page ${r.pageNumber}`}
                          >
                            P.{r.pageNumber}
                          </span>
                        )}
                        <span>{r.date}</span>
                      </div>
                    </td>

                    <td className="py-2 px-3 max-w-[200px]" title={r.particulars}>
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="truncate">{r.particulars}</span>
                        {r.rowType && r.rowType !== "TRANSACTION" && (
                          <span className="text-[11px] font-bold px-1.5 py-0.2 border border-rule text-ink-800 bg-paper-2 flex-shrink-0 rounded-md">
                            {sentenceCase(r.rowType)}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-2.5 text-right tabular-nums text-ink-900 font-medium whitespace-nowrap">
                      {r.debit ? formatPKR(r.debit).replace("PKR ", "") : "—"}
                    </td>

                    <td className="py-2 px-2.5 text-right tabular-nums text-ink-900 font-medium whitespace-nowrap">
                      {r.credit ? formatPKR(r.credit).replace("PKR ", "") : "—"}
                    </td>

                    <td className="py-2 px-2.5 text-right tabular-nums font-semibold whitespace-nowrap">
                      <span className={r.isTampered ? "text-forensic-red font-bold" : "text-ink-900"}>
                        {formatPKR(r.recordedBalance).replace("PKR ", "")}
                      </span>
                    </td>

                    <td className="py-2 px-2 text-center whitespace-nowrap">
                      {r.isTampered ? (
                        <span className="inline-block bg-forensic-red text-white text-[11px] px-2 py-0.5 font-bold shadow-xs rounded-lg">
                          Wrong
                        </span>
                      ) : r.afterGap ? (
                        <span
                          className="text-forensic-amber text-[11px] font-bold"
                          title="The pages before this row are missing from the file"
                        >
                          Not checked
                        </span>
                      ) : (
                        <span className="text-forensic-green text-[11px] font-bold">
                          ✓ Match
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Bottom Panel: Selected Row & Typography Forensics Inspector    */}
      {/* ───────────────────────────────────────────────────────────── */}
      {selectedRow && (
        <div className="border-t border-rule bg-paper-1 p-4 select-none flex flex-col gap-2.5 max-h-[40%] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-rule pb-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-ink-800">
                Row {selectedIndex !== null ? selectedIndex + 1 : 1}
              </span>
              {selectedRow.isTampered ? (
                <span className="bg-forensic-red text-white text-[11px] font-bold px-2 py-0.5 rounded-lg">
                  Does not add up
                </span>
              ) : selectedRow.afterGap ? (
                <span className="text-forensic-amber text-[11px] font-bold">
                  Not checked, the pages before it are missing
                </span>
              ) : (
                <span className="text-forensic-green text-[11px] font-bold">
                  ✓ Adds up
                </span>
              )}
            </div>

            {selectedRow.pageNumber && (
              <button
                onClick={() => onFocusCanvas?.(selectedRow.pageNumber!)}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-accent-600 text-paper-0 text-[11px] font-bold hover:bg-accent-700 transition-colors cursor-pointer rounded-lg"
              >
                <Crosshair className="w-3 h-3" />
                Show page {selectedRow.pageNumber}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {/* Mathematical Breakdown Card */}
            <div
              className={`p-2.5 border text-[11px] space-y-1.5 ${
                selectedRow.isTampered
                  ? "bg-forensic-red/5 border-forensic-red/40"
                  : "bg-paper-0 border-rule"
              } rounded-lg`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[11px]">
                <Calculator
                  className={`w-3.5 h-3.5 ${
                    selectedRow.isTampered ? "text-forensic-red" : "text-forensic-green"
                  }`}
                />
                <span className={selectedRow.isTampered ? "text-forensic-red" : "text-ink-800"}>
                  Balance
                </span>
              </div>

              <div className="space-y-1 pt-1 border-t border-rule/40 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-ink-500">Printed on the statement:</span>
                  <span className="font-bold tabular-nums">
                    {formatPKR(selectedRow.recordedBalance)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-500">Calculated:</span>
                  <span className="font-bold tabular-nums text-forensic-green">
                    {formatPKR(selectedRow.expectedBalance)}
                  </span>
                </div>
                {selectedRow.isTampered && (
                  <div className="flex justify-between pt-1 border-t border-forensic-red/30 text-forensic-red font-bold">
                    <span>Difference:</span>
                    <span className="tabular-nums">
                      {selectedRow.discrepancy > 0 ? "+" : ""}
                      {formatPKR(selectedRow.discrepancy)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Typography & Font Discrepancy Card */}
            <div
              className={`p-2.5 border text-[11px] space-y-1.5 ${
                selectedRowTypography || selectedRow.isTampered
                  ? "bg-forensic-amber/10 border-forensic-amber/40"
                  : "bg-paper-0 border-rule"
              } rounded-lg`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[11px]">
                <Type className="w-3.5 h-3.5 text-forensic-amber" />
                <span className="text-ink-800">Fonts and alignment</span>
              </div>

              <div className="space-y-1 pt-1 border-t border-rule/40 text-[11px]">
                {selectedRowTypography ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-ink-500">Finding:</span>
                      <span className="font-bold text-ink-900">{plainFinding(selectedRowTypography).title}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-500">Out of line by:</span>
                      <span className="font-bold text-forensic-red tabular-nums">
                        {selectedRowTypography.discrepancy || "not measured"}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-700 italic pt-0.5 leading-snug">
                      {selectedRowTypography.description}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] text-ink-600">
                      No font or alignment finding on this page.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
