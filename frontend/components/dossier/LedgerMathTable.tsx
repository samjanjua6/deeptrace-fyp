"use client";

import React from "react";
import { formatPKR } from "@/lib/formatters";
import { sentenceCase } from "@/lib/plain";
import { EvidenceItem } from "@/lib/types/forensics";
import { AlertTriangle, CheckCircle, ArrowRight } from "lucide-react";

interface LedgerRow {
  date: string;
  particulars: string;
  debit?: number;
  credit?: number;
  expectedBalance: number;
  recordedBalance: number;
  discrepancy: number;
  isTampered: boolean;
  afterGap?: boolean;
  pageNumber?: number;
  rowType?: string;
}

interface LedgerMathTableProps {
  rows?: LedgerRow[];
  evidence?: EvidenceItem[];
  onSelectRow?: (row: LedgerRow) => void;
  onSelectEvidence?: (evidenceId: string) => void;
  onFocusCanvas?: (pageNumber: number) => void;
}

export function LedgerMathTable({
  rows = [],
  evidence,
  onSelectRow,
  onSelectEvidence,
  onFocusCanvas,
}: LedgerMathTableProps) {
  const [currentPage, setCurrentPage] = React.useState(1);
  const pageSize = 25;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paginatedRows = rows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const openingMismatch = evidence?.find(
    (e) => e.ruleId === "RULE_PK_OPENING_BALANCE_MISMATCH"
  );
  const closingMismatch = evidence?.find(
    (e) => e.ruleId === "RULE_PK_CLOSING_BALANCE_MISMATCH"
  );
  const ledgerRowMismatch = evidence?.find(
    (e) =>
      e.ruleId === "RULE_PK_LEDGER_RECONCILIATION_FAIL" ||
      (e.category === "MATHEMATICAL_MISMATCH" &&
        e.ruleId !== "RULE_PK_STATEMENT_INCOMPLETE" &&
        e.ruleId !== "RULE_PK_OPENING_BALANCE_MISMATCH" &&
        e.ruleId !== "RULE_PK_CLOSING_BALANCE_MISMATCH")
  );

  const hasHeaderDiscrepancy = Boolean(openingMismatch || closingMismatch);

  return (
    <div className="space-y-4">
      {/* Header Balance Discrepancy Audit Section */}
      {hasHeaderDiscrepancy && (
        <div className="bg-paper-0 border border-forensic-red/60 p-4 font-sans text-xs space-y-3 shadow-sm rounded-lg">
          <div className="flex items-center justify-between border-b border-rule pb-2">
            <div className="flex items-center gap-2 text-forensic-red font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-forensic-red flex-shrink-0" />
              <span>The opening or closing balance does not match</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Opening Balance Card */}
            {openingMismatch ? (
              <div
                onClick={() => {
                  onSelectEvidence?.(openingMismatch.id);
                  onFocusCanvas?.(openingMismatch.pageNumber || 1);
                }}
                className="bg-rose-50/60 border border-rose-200 p-3 hover:bg-rose-100/50 cursor-pointer transition-colors space-y-2 group rounded-lg"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-forensic-red text-[11px]">
                      Opening balance
                    </span>
                    <span className="bg-rose-200/80 text-rose-950 border border-rose-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                      {(() => {
                        const sPage = openingMismatch.endpoints?.find((ep) => ep.role === "stated")?.page || 1;
                        const dPage = openingMismatch.endpoints?.find((ep) => ep.role === "derived")?.page || openingMismatch.pageNumber || 1;
                        return sPage !== dPage ? `P.${sPage} ↔ P.${dPage}` : `P.${sPage} (top of page ↔ table)`;
                      })()}
                    </span>
                    {openingMismatch.pattern && (
                      <span className="bg-amber-100 text-amber-950 border border-amber-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                        {openingMismatch.pattern === "magnitude_power_of_ten"
                          ? `${openingMismatch.multiplier}× too large or small`
                          : openingMismatch.pattern.replace(/_/g, " ")}
                      </span>
                    )}
                    {openingMismatch.corroboration && (
                      <span className="bg-blue-100 text-blue-950 border border-blue-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                        Same {openingMismatch.corroboration.shared_factor}× error in both
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {openingMismatch.endpoints && openingMismatch.endpoints.length > 0 ? (
                      openingMismatch.endpoints.map((ep, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvidence?.(openingMismatch.id);
                            onFocusCanvas?.(ep.page);
                          }}
                          className="text-[11px] bg-paper-2 hover:bg-ink-900 text-ink-900 hover:text-white border border-rule-dark px-2 py-0.5 rounded-md transition-colors font-bold cursor-pointer"
                          title={ep.label}
                        >
                          P.{ep.page} {ep.role === "stated" ? "printed" : "calculated"} ↗
                        </button>
                      ))
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvidence?.(openingMismatch.id);
                          onFocusCanvas?.(openingMismatch.pageNumber || 1);
                        }}
                        className="text-[11px] bg-paper-2 hover:bg-ink-900 text-ink-900 hover:text-white border border-rule-dark px-2 py-0.5 rounded-md transition-colors flex items-center gap-1 font-bold cursor-pointer"
                      >
                        Locate P.{openingMismatch.pageNumber || 1} <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1.5 border-t border-rose-200">
                  <div>
                    <span className="text-[11px] text-ink-700 font-bold block">Printed on the statement</span>
                    <span className="font-bold text-ink-900 tabular-nums">
                      {openingMismatch.actualValue || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-ink-700 font-bold block">Calculated from the rows</span>
                    <span className="font-bold text-forensic-green tabular-nums">
                      {openingMismatch.expectedValue || "—"}
                    </span>
                  </div>
                </div>
                <div className="bg-rose-100 border border-rose-200 px-2 py-1 text-[11px] text-rose-950 font-bold flex justify-between rounded-lg">
                  <span>Difference</span>
                  <span className="tabular-nums">{openingMismatch.discrepancy || "Does not match"}</span>
                </div>
              </div>
            ) : (
              <div className="bg-paper-1 border border-rule p-3 space-y-1 rounded-lg">
                <div className="flex items-center gap-1.5 text-forensic-green text-[11px] font-bold">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Opening balance matches</span>
                </div>
                <p className="text-xs text-ink-700">
                  It agrees with the first transaction.
                </p>
              </div>
            )}

            {/* Closing Balance Card */}
            {closingMismatch ? (
              <div
                onClick={() => {
                  onSelectEvidence?.(closingMismatch.id);
                  onFocusCanvas?.(closingMismatch.pageNumber || 1);
                }}
                className="bg-rose-50/60 border border-rose-200 p-3 hover:bg-rose-100/50 cursor-pointer transition-colors space-y-2 group rounded-lg"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-forensic-red text-[11px]">
                      Closing balance
                    </span>
                    <span className="bg-rose-200/80 text-rose-950 border border-rose-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                      {(() => {
                        const sPage = closingMismatch.endpoints?.find((ep) => ep.role === "stated")?.page || 1;
                        const dPage = closingMismatch.endpoints?.find((ep) => ep.role === "derived")?.page || closingMismatch.pageNumber || 1;
                        return sPage !== dPage ? `P.${sPage} ↔ P.${dPage}` : `P.${sPage} (top of page ↔ table)`;
                      })()}
                    </span>
                    {closingMismatch.pattern && (
                      <span className="bg-amber-100 text-amber-950 border border-amber-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                        {closingMismatch.pattern === "magnitude_power_of_ten"
                          ? `${closingMismatch.multiplier}× too large or small`
                          : closingMismatch.pattern.replace(/_/g, " ")}
                      </span>
                    )}
                    {closingMismatch.corroboration && (
                      <span className="bg-blue-100 text-blue-950 border border-blue-200 px-1.5 py-0.5 text-[11px] font-bold rounded-md">
                        Same {closingMismatch.corroboration.shared_factor}× error in both
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {closingMismatch.endpoints && closingMismatch.endpoints.length > 0 ? (
                      closingMismatch.endpoints.map((ep, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvidence?.(closingMismatch.id);
                            onFocusCanvas?.(ep.page);
                          }}
                          className="text-[11px] bg-paper-2 hover:bg-ink-900 text-ink-900 hover:text-white border border-rule-dark px-2 py-0.5 rounded-md transition-colors font-bold cursor-pointer"
                          title={ep.label}
                        >
                          P.{ep.page} {ep.role === "stated" ? "printed" : "calculated"} ↗
                        </button>
                      ))
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvidence?.(closingMismatch.id);
                            onFocusCanvas?.(1);
                          }}
                          className="text-[11px] bg-paper-2 hover:bg-ink-900 text-ink-900 hover:text-white border border-rule-dark px-2 py-0.5 rounded-md transition-colors font-bold cursor-pointer"
                          title="Show the printed closing balance"
                        >
                          P.1 printed ↗
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvidence?.(closingMismatch.id);
                            onFocusCanvas?.(closingMismatch.pageNumber || 1);
                          }}
                          className="text-[11px] bg-paper-2 hover:bg-ink-900 text-ink-900 hover:text-white border border-rule-dark px-2 py-0.5 rounded-md transition-colors font-bold cursor-pointer"
                          title="Show the last transaction"
                        >
                          P.{closingMismatch.pageNumber || 1} last row ↗
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-forensic-red/20">
                  <div>
                    <span className="text-[11px] text-ink-500 block">Printed on the statement</span>
                    <span className="font-bold text-ink-900 tabular-nums">
                      {closingMismatch.actualValue || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-ink-500 block">Calculated from the rows</span>
                    <span className="font-bold text-forensic-green tabular-nums">
                      {closingMismatch.expectedValue || "—"}
                    </span>
                  </div>
                </div>
                <div className="bg-forensic-red/15 px-2 py-1 text-[11px] text-forensic-red font-bold flex justify-between">
                  <span>Difference</span>
                  <span className="tabular-nums">{closingMismatch.discrepancy || "Does not match"}</span>
                </div>
              </div>
            ) : (
              <div className="bg-paper-1 border border-rule p-3 space-y-1 rounded-lg">
                <div className="flex items-center gap-1.5 text-forensic-green text-[11px] font-bold">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Closing balance matches</span>
                </div>
                <p className="text-[11px] text-ink-600">
                  It agrees with the sum of the transactions.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <div className="bg-paper-0 border border-rule overflow-hidden rounded-lg">
        <div className="bg-paper-1 px-4 py-2.5 border-b border-rule flex items-center justify-between font-sans text-xs">
          <span className="font-semibold text-ink-900 text-sm">
            Running balance check
          </span>
          <span className="text-[11px] text-ink-500">
            {rows.length > 0
              ? `${rows.length} rows read`
              : ""}
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-500 font-sans bg-paper-1">
            No transactions could be read from this file, so the balances were not checked.
          </div>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full text-left font-sans text-xs border-collapse">
                <thead>
                  <tr className="bg-paper-1/60 border-b border-rule text-[11px] font-semibold text-ink-700 whitespace-nowrap">
                    <th className="py-2 px-3">Date &amp; Description</th>
                    <th className="py-2 px-2 text-right">Debit (PKR)</th>
                    <th className="py-2 px-2 text-right">Credit (PKR)</th>
                    <th className="py-2 px-2 text-right">Balance (PKR)</th>
                    <th className="py-2 px-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule/60 text-[11px]">
                  {paginatedRows.map((r, idx) => (
                    <tr
                      key={idx}
                      onClick={() => {
                        onSelectRow?.(r);
                        if (r.isTampered && ledgerRowMismatch) {
                          onSelectEvidence?.(ledgerRowMismatch.id);
                        }
                      }}
                      className={`transition-colors cursor-pointer ${
                        r.isTampered
                          ? "bg-forensic-red/10 hover:bg-forensic-red/15 font-semibold text-forensic-red"
                          : "hover:bg-paper-1 text-ink-700"
                      }`}
                    >
                      <td className="py-2.5 px-3 w-full max-w-0 min-w-[150px]" title={r.particulars}>
                        <div className="flex items-center gap-1.5 text-ink-900 tabular-nums whitespace-nowrap">
                          {r.pageNumber && (
                            <span
                              className="text-[11px] font-sans text-ink-800 font-bold border border-rule px-1.5 bg-paper-1 rounded-md"
                              title={`Statement Page ${r.pageNumber}`}
                            >
                              P.{r.pageNumber}
                            </span>
                          )}
                          <span>{r.date}</span>
                          {r.rowType && r.rowType !== "TRANSACTION" && (
                            <span className="text-[11px] font-sans px-1.5 border border-rule text-ink-800 bg-paper-2 font-bold rounded-md">
                              {sentenceCase(r.rowType)}
                            </span>
                          )}
                        </div>
                        <div className="truncate mt-1">{r.particulars}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-ink-900 whitespace-nowrap">
                        {r.debit ? formatPKR(r.debit).replace("PKR ", "") : "—"}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-ink-900 whitespace-nowrap">
                        {r.credit ? formatPKR(r.credit).replace("PKR ", "") : "—"}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums font-semibold whitespace-nowrap">
                        {formatPKR(r.recordedBalance).replace("PKR ", "")}
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        {r.isTampered ? (
                          <span className="bg-forensic-red text-white text-[11px] px-2 py-0.5 font-bold rounded-lg">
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
                            ✓ OK
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="bg-paper-1 px-4 py-2 border-t border-rule flex items-center justify-between font-sans text-[11px] text-ink-700">
                <span>
                  Showing {(currentPage - 1) * pageSize + 1}–
                  {Math.min(currentPage * pageSize, rows.length)} of {rows.length} rows
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-2 py-1 border border-rule bg-paper-0 disabled:opacity-40 hover:bg-paper-2 transition-colors cursor-pointer rounded-lg"
                  >
                    Prev
                  </button>
                  <span className="tabular-nums">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-2 py-1 border border-rule bg-paper-0 disabled:opacity-40 hover:bg-paper-2 transition-colors cursor-pointer rounded-lg"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Discrepancy Forensic Callout if tampered */}
        {rows.some((r) => r.isTampered) && (
          <div className="bg-forensic-red/10 border-t border-forensic-red/30 p-3 text-xs font-sans">
            <div className="flex items-center gap-2 text-forensic-red font-semibold mb-1">
              <span>Some balances do not add up</span>
            </div>
            <p className="text-[11px] text-ink-700 leading-relaxed">
              In the marked rows, the printed balance is not the previous balance plus
              credits minus debits.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
