"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Masthead } from "@/components/editorial/Masthead";
import { HairlineRule } from "@/components/editorial/HairlineRule";
import { getInvestigations } from "@/lib/api/client";
import { formatDatePKT } from "@/lib/formatters";
import { formatRecommendation } from "@/lib/types/forensics";
import { plainTier } from "@/lib/plain";
import {
  RotateCcw,
  FileText,
  Loader2,
  Plus,
  ShieldAlert,
} from "lucide-react";

interface DocketItem {
  id: string;
  caseNumber: string;
  title: string;
  status: string;
  riskScore: number | null;
  riskTier: string;
  directive: string;
  isOverridden?: boolean;
  sha256: string;
  pages: number;
  createdAt: string;
}

export default function InvestigationsDocketPage() {
  const [investigations, setInvestigations] = useState<DocketItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("ALL");

  const loadInvestigations = async () => {
    setLoading(true);
    setError(null);
    try {
      const apiData = await getInvestigations();
      const formatted: DocketItem[] = (apiData || []).map((inv: any) => ({
        id: inv.id,
        caseNumber: inv.caseNumber,
        title: inv.title,
        status: inv.status,
        riskScore: inv.riskAssessment?.overriddenScore ?? inv.riskAssessment?.overallScore ?? null,
        riskTier: inv.riskAssessment?.overriddenTier ?? inv.riskAssessment?.riskTier ?? "PENDING",
        directive:
          inv.riskAssessment?.actionDirective ??
          (inv.status === "PROCESSING" ? "PROCESSING" : "PENDING_ASSESSMENT"),
        isOverridden: Boolean(
          inv.riskAssessment?.overriddenScore !== undefined &&
            inv.riskAssessment?.overriddenScore !== null
        ),
        sha256: inv.documents?.[0]?.sha256Hash
          ? inv.documents[0].sha256Hash.substring(0, 16) + "..."
          : "—",
        pages: inv.documents?.[0]?.pageCount || 1,
        createdAt: inv.createdAt,
      }));
      setInvestigations(formatted);

    } catch (err: any) {
      setError(
        err?.message ||
          "The cases could not be loaded."
      );
      setInvestigations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvestigations();
  }, []);

  const filtered = investigations.filter((inv) => {
    if (filter === "ALL") return true;
    if (filter === "CRITICAL") return inv.riskTier === "CRITICAL";
    if (filter === "HIGH") return inv.riskTier === "HIGH";
    if (filter === "LOW") return inv.riskTier === "LOW";
    return true;
  });

  return (
    <div className="min-h-screen app-canvas text-ink-900 flex flex-col font-sans">
      <Masthead />

      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-10">
        <div className="flex items-end justify-between flex-wrap gap-4">
          <div>
            <h1 className="font-serif text-4xl md:text-5xl tracking-tight text-ink-900">
              Cases
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={loadInvestigations}
              disabled={loading}
              className="p-2.5 border border-rule hover:border-accent-400 bg-paper-0 hover:bg-paper-2 text-ink-700 transition-colors cursor-pointer rounded-lg"
              title="Refresh"
            >
              <RotateCcw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>
            <Link
              href="/investigations/new"
              className="px-6 py-2.5 bg-accent-600 hover:bg-accent-700 text-paper-0 font-mono text-xs uppercase tracking-widest font-semibold transition-colors inline-flex items-center gap-2 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New case</span>
            </Link>
          </div>
        </div>

        <HairlineRule className="my-6" />

        {/* Loading State */}
        {loading && (
          <div className="bg-paper-1 border border-rule p-12 text-center font-mono text-xs text-ink-600 flex flex-col items-center justify-center space-y-3 rounded-lg">
            <Loader2 className="w-6 h-6 animate-spin text-ink-900" />
            <span className="uppercase tracking-widest text-[11px] font-semibold">
              Loading cases…
            </span>
          </div>
        )}

        {/* Error State: Explicit Failure (No Silent Sample Data Masking) */}
        {!loading && error && (
          <div className="bg-paper-0 border border-rose-900 p-6 shadow-sm font-mono space-y-4 rounded-lg">
            <div className="flex items-center gap-3 border-b border-rose-900/40 pb-3 text-rose-950">
              <ShieldAlert className="w-6 h-6 text-rose-700 shrink-0" />
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider">
                  The cases could not be loaded
                </h2>
              </div>
            </div>

            <div className="text-xs text-ink-700 space-y-2">
              <p>
                Check that the server is running, then try again.
              </p>
              <div className="p-3 bg-paper-1 border border-rose-300 text-rose-900 font-mono text-[11px] rounded-lg">
                {error}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={loadInvestigations}
                className="px-4 py-2 bg-accent-600 text-paper-0 hover:bg-accent-700 font-mono text-xs uppercase tracking-wider font-bold transition-colors inline-flex items-center gap-2 cursor-pointer rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try again</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State: Zero Active Dockets in Tenancy */}
        {!loading && !error && investigations.length === 0 && (
          <div className="bg-paper-1 border border-rule p-12 text-center font-mono space-y-4 rounded-lg">
            <div className="w-12 h-12 bg-paper-2 border border-rule flex items-center justify-center mx-auto text-ink-400 rounded-lg">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-ink-900">
                No cases yet
              </h3>
              <p className="text-xs text-ink-600 mt-1 max-w-md mx-auto">
                Upload a bank statement to open your first case.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/investigations/new"
                className="px-5 py-2 bg-accent-600 text-paper-0 hover:bg-accent-700 font-mono text-xs uppercase tracking-wider font-bold transition-colors inline-flex items-center gap-2 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Check a document</span>
              </Link>
            </div>
          </div>
        )}

        {/* Populated State: Table & Filters */}
        {!loading && !error && investigations.length > 0 && (
          <>
            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 font-mono text-xs">
              <div className="flex flex-wrap gap-2">
                {["ALL", "CRITICAL", "HIGH", "LOW"].map((f) => {
                  const count =
                    f === "ALL"
                      ? investigations.length
                      : investigations.filter((i) => i.riskTier === f).length;
                  return (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`px-3 py-1 border transition-colors cursor-pointer ${
                        filter === f
                          ? "bg-accent-600 text-paper-0 border-accent-600 font-semibold"
                          : "bg-paper-1 text-ink-700 border-rule hover:bg-paper-2"
                      } rounded-lg`}
                    >
                      {f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Docket Broadside Table */}
            <div className="bg-paper-0 border border-rule overflow-x-auto rounded-lg">
              <table className="w-full min-w-[900px] text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="bg-paper-1 border-b border-rule text-[11px] text-ink-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Case</th>
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4 text-center">Score</th>
                    <th className="py-3 px-4 text-center">Risk</th>
                    <th className="py-3 px-4">Suggested next step</th>
                    <th className="py-3 px-4">Added</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule text-[11px]">
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-ink-500 text-xs"
                      >
                        No cases match this filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((inv) => (
                      <tr
                        key={inv.id}
                        className="hover:bg-paper-1/60 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-semibold text-ink-900 whitespace-nowrap">
                          {inv.caseNumber}
                        </td>
                        <td className="py-3.5 px-4 font-serif text-sm text-ink-900">
                          {inv.title}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {inv.riskScore !== null ? (
                            <div className="flex flex-col items-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <span className="font-bold tabular-nums text-sm text-ink-900">
                                  {inv.riskScore}
                                </span>
                                {inv.isOverridden && (
                                  <span
                                    title="A reviewer changed the automatic score"
                                    className="px-1 py-0.2 bg-amber-500/10 border border-amber-500/40 text-amber-700 text-[11px] font-mono font-bold tracking-tight rounded-md"
                                  >
                                    Changed
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-ink-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 border text-[11px] font-semibold whitespace-nowrap ${
                              inv.riskTier === "CRITICAL"
                                ? "bg-forensic-red/10 text-forensic-red border-forensic-red"
                                : ["HIGH", "ELEVATED", "MODERATE"].includes(inv.riskTier)
                                ? "bg-forensic-amber/10 text-forensic-amber border-forensic-amber"
                                : inv.riskTier === "LOW"
                                ? "bg-forensic-green/10 text-forensic-green border-forensic-green"
                                : "bg-paper-2 text-ink-600 border-rule"
                            } rounded-md`}
                          >
                            {plainTier(inv.riskTier).label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-ink-700 text-[11px] font-sans font-medium">
                          {formatRecommendation(inv.directive, inv.riskTier)}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-ink-500 whitespace-nowrap">
                          {formatDatePKT(inv.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Link
                            href={`/investigations/${inv.id}`}
                            className="px-3 py-1 bg-paper-1 hover:bg-paper-2 border border-rule text-ink-900 font-semibold uppercase text-[11px] tracking-wider transition-colors inline-block rounded-md whitespace-nowrap hover:border-accent-300 hover:text-accent-700"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
