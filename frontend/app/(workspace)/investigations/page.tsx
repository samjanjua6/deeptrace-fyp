"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { buttonClass, Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterPills } from "@/components/ui/FilterPills";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { getInvestigations } from "@/lib/api/client";
import { formatDatePKT } from "@/lib/formatters";
import { formatRecommendation } from "@/lib/types/forensics";
import {
  caseRisk,
  matchesRiskFilter,
  plainTier,
  RISK_FILTERS,
  TONE_CHIP,
  type RiskFilter,
} from "@/lib/plain";
import { FileText, FolderSearch, Loader2, Plus, RefreshCw, SearchX, ShieldAlert } from "lucide-react";
import { errorMessage } from "@/lib/api/wire";

interface DocketItem {
  id: string;
  caseNumber: string;
  title: string;
  status: string;
  riskScore: number | null;
  riskTier: string | null;
  directive: string;
  isOverridden: boolean;
  createdAt: string;
}

export default function InvestigationsDocketPage() {
  const [investigations, setInvestigations] = useState<DocketItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RiskFilter>("ALL");
  const [search, setSearch] = useState("");

  const loadInvestigations = useCallback(() => {
    return getInvestigations().then((apiData) => {
      const formatted: DocketItem[] = apiData.map((inv) => ({
        id: inv.id,
        caseNumber: inv.caseNumber,
        title: inv.title,
        status: inv.status,
        riskScore: caseRisk(inv).score,
        riskTier: caseRisk(inv).tier,
        directive:
          inv.riskAssessment?.actionDirective ??
          (inv.status === "PROCESSING" ? "PROCESSING" : "PENDING_ASSESSMENT"),
        isOverridden: (inv.riskAssessment?.overriddenScore ?? null) !== null,
        createdAt: inv.createdAt,
      }));
      setInvestigations(formatted);
    }).catch((err) => {
      setError(errorMessage(err, "The cases could not be loaded."));
      setInvestigations([]);
    }).finally(() => setLoading(false));
  }, []);

  const reload = () => {
    setLoading(true);
    setError(null);
    loadInvestigations();
  };

  useEffect(() => {
    loadInvestigations();
  }, [loadInvestigations]);

  const query = search.trim().toLowerCase();
  const filtered = investigations.filter(
    (inv) =>
      matchesRiskFilter(inv.riskTier, filter) &&
      (!query || [inv.caseNumber, inv.title].some((v) => v.toLowerCase().includes(query)))
  );

  return (
    <main className="flex-1 w-full max-w-[90rem] mx-auto px-4 sm:px-8 py-7 space-y-7">
      <PageHeader
        title="Cases"
        icon={FolderSearch}
        crumbs={[{ label: "Cases" }]}
        description="Every statement that was checked, with its score and the next step."
        actions={
          <>
            <Button variant="secondary" size="icon" onClick={reload} disabled={loading} title="Refresh" aria-label="Refresh">
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Link href="/investigations/new" className={buttonClass()}>
              <Plus className="w-[18px] h-[18px]" />
              New Case
            </Link>
          </>
        }
      />

      {loading && (
        <div className="bg-paper-0 border border-rule shadow-sm p-14 flex flex-col items-center justify-center gap-3 rounded-2xl">
          <Loader2 className="w-7 h-7 animate-spin text-accent-600" />
          <span className="text-sm text-ink-600">Loading cases…</span>
        </div>
      )}

      {/* A failed load says so; it never shows sample data instead */}
      {!loading && error && (
        <div className="bg-paper-0 border border-red-200 shadow-sm p-6 rounded-2xl">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink-900">The cases could not be loaded</h2>
              <p className="mt-1 text-sm text-ink-600">Check that the server is running, then try again.</p>
              <p className="mt-3 px-3 py-2 bg-red-50 text-red-900 text-sm rounded-lg break-words">{error}</p>
              <Button onClick={reload} className="mt-4" leftIcon={<RefreshCw className="w-4 h-4" />}>
                Try Again
              </Button>
            </div>
          </div>
        </div>
      )}

      {!loading && !error && investigations.length === 0 && (
        <div className="bg-paper-0 border border-rule shadow-sm rounded-2xl">
          <EmptyState
            icon={FileText}
            title="No Cases Yet"
            description="Upload a bank statement to open your first case."
            action={
              <Link href="/investigations/new" className={buttonClass()}>
                <Plus className="w-[18px] h-[18px]" />
                New Case
              </Link>
            }
          />
        </div>
      )}

      {!loading && !error && investigations.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <FilterPills
              label="Filter by risk"
              value={filter}
              onChange={setFilter}
              options={RISK_FILTERS.map(({ id, label }) => ({
                id,
                label,
                count: investigations.filter((i) => matchesRiskFilter(i.riskTier, id)).length,
              }))}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search by case number or title" />
          </div>

          <div className="bg-paper-0 border border-rule shadow-sm overflow-hidden rounded-2xl">
            {filtered.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No Cases Found"
                description="Try another filter or a different search."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setFilter("ALL");
                      setSearch("");
                    }}
                  >
                    Show All Cases
                  </Button>
                }
              />
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[1060px] text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-paper-2 text-ink-800 [&>th]:py-3.5 [&>th]:px-4 [&>th]:font-semibold [&>th]:whitespace-nowrap">
                      <th>Case</th>
                      <th>Title</th>
                      <th className="text-right">Score</th>
                      <th>Risk</th>
                      <th>Suggested next step</th>
                      <th>Added</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {filtered.map((inv) => {
                      const risk = plainTier(inv.riskTier);
                      return (
                        <tr key={inv.id} className="hover:bg-paper-1 transition-colors [&>td]:py-3.5 [&>td]:px-4">
                          <td className="font-semibold text-ink-900 whitespace-nowrap tabular-nums">{inv.caseNumber}</td>
                          <td className="text-ink-900"><div className="min-w-48">{inv.title}</div></td>
                          <td className="text-right whitespace-nowrap">
                            {inv.riskScore !== null ? (
                              <span className="inline-flex items-center gap-2">
                                {inv.isOverridden && (
                                  <span
                                    title="A reviewer changed the automatic score"
                                    className="px-2 py-0.5 bg-amber-100 text-amber-900 text-xs font-medium rounded-full"
                                  >
                                    Changed
                                  </span>
                                )}
                                <span className="font-bold tabular-nums text-base text-ink-900">{inv.riskScore}</span>
                              </span>
                            ) : (
                              <span className="text-ink-400">—</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`inline-block px-2.5 py-1 text-xs font-semibold whitespace-nowrap rounded-full ${TONE_CHIP[risk.tone]}`}
                            >
                              {risk.label}
                            </span>
                          </td>
                          <td className="text-ink-700">
                            {formatRecommendation(inv.directive, inv.riskTier ?? undefined)}
                          </td>
                          <td className="tabular-nums text-ink-600 whitespace-nowrap">{formatDatePKT(inv.createdAt)}</td>
                          <td className="text-right">
                            <Link
                              href={`/investigations/${inv.id}`}
                              aria-label={`Open case ${inv.caseNumber}`}
                              className={buttonClass({ variant: "secondary", size: "sm" })}
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
