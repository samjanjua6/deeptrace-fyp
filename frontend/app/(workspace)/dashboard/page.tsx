"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterPills } from "@/components/ui/FilterPills";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatCard, StatRow } from "@/components/ui/StatCard";
import { useAuth } from "@/context/AuthContext";
import { getDashboardMetrics, getInvestigations } from "@/lib/api/client";
import { DashboardMetrics, Investigation } from "@/lib/types/forensics";
import {
  caseRisk,
  matchesRiskFilter,
  plainTier,
  RISK_FILTERS,
  TONE_BAR,
  TONE_CHIP,
  TONE_TEXT,
  type RiskFilter,
} from "@/lib/plain";
import {
  ArrowRight,
  Award,
  Building2,
  ChevronRight,
  Clock,
  Calculator,
  FileText,
  Fingerprint,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Wallet,
  type LucideIcon,
} from "lucide-react";

type Vertical = "banking" | "credential" | "academic";

const LATEST_CASES = 20;

interface CaseRow {
  id: string;
  caseId: string;
  title: string;
  created: string;
  score: number | null;
  tier: string | null;
}

const VERTICALS: {
  id: Vertical;
  name: string;
  desc: string;
  icon: LucideIcon;
  live: boolean;
}[] = [
  {
    id: "banking",
    name: "Bank Statements",
    desc: "Balances, IBAN, fonts and file history",
    icon: Building2,
    live: true,
  },
  {
    id: "credential",
    name: "Digital Credentials",
    desc: "Not available yet",
    icon: Award,
    live: false,
  },
  {
    id: "academic",
    name: "BISE Academic Results",
    desc: "Not available yet",
    icon: GraduationCap,
    live: false,
  },
];

const PIPELINE = [
  { name: "Save a fingerprint", desc: "So later changes can be noticed", icon: Fingerprint },
  { name: "Read the document", desc: "Text and transaction table", icon: FileText },
  { name: "Look for changes", desc: "Fonts, pasted areas, file history", icon: ScanEye },
  { name: "Check the numbers", desc: "Balances, IBAN, then a score", icon: Calculator },
];

function toRow(inv: Investigation): CaseRow {
  const { score, tier } = caseRisk(inv);
  return {
    id: inv.id,
    caseId: inv.caseNumber || inv.id.slice(0, 8),
    title: inv.title || "Untitled case",
    created: inv.createdAt
      ? new Date(inv.createdAt).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—",
    score,
    tier,
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<RiskFilter>("ALL");
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const fetchData = () =>
    Promise.allSettled([getDashboardMetrics(), getInvestigations()]).then(([m, inv]) => {
      if (m.status === "fulfilled") setMetrics(m.value);
      if (inv.status === "fulfilled") setCases(inv.value.map(toRow));
      setLoadFailed(inv.status === "rejected");
      setLoading(false);
    });

  const load = () => {
    setLoading(true);
    fetchData();
  };

  useEffect(() => {
    fetchData();
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter(
      (c) =>
        matchesRiskFilter(c.tier, filter) &&
        (!q || [c.caseId, c.title].some((v) => v.toLowerCase().includes(q)))
    );
  }, [cases, filter, search]);

  const highRisk = metrics
    ? metrics.tampering_detection.critical_count + metrics.tampering_detection.high_count
    : cases.filter((c) => c.tier === "CRITICAL" || c.tier === "HIGH").length;
  const totalDocs = metrics ? metrics.total_scanned.total_lifetime : cases.length;
  const shown = visible.slice(0, LATEST_CASES);

  const startIntake = () => router.push("/investigations/new");

  const firstName = user?.first_name || (user?.email ? user.email.split("@")[0] : "");
  const greeting = (() => {
    const h = Number(
      new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date())
    );
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  })();

  const emptyTitle = loading
    ? "Loading Cases…"
    : cases.length
      ? "No Cases Found"
      : loadFailed
        ? "The Cases Could Not Be Loaded"
        : "No Cases Yet";
  const emptyHint = loading
    ? undefined
    : cases.length
      ? "Try another filter or a different search."
      : loadFailed
        ? "Check that the server is running, then refresh."
        : "Upload a bank statement above to open your first case.";

  return (
    <main className="flex-1 w-full max-w-[90rem] mx-auto px-4 sm:px-8 py-7 space-y-7">
      <PageHeader
        title={firstName ? `${greeting}, ${firstName}` : "Dashboard"}
        icon={LayoutDashboard}
        crumbs={[{ label: "Dashboard" }]}
        description="See the latest cases, or check a new bank statement."
        actions={
          <>
            <Button variant="secondary" size="icon" onClick={load} disabled={loading} title="Refresh" aria-label="Refresh">
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Link href="/investigations/new" className={buttonClass()}>
              <Plus className="w-[18px] h-[18px]" />
              New Case
            </Link>
          </>
        }
      />

      {/* Stats */}
      <StatRow>
        <StatCard
          label="Documents checked"
          value={loading && !metrics ? "…" : totalDocs.toLocaleString()}
          hint={metrics ? `${metrics.total_scanned.month_to_date} this month` : "All cases in your organisation"}
          icon={FileText}
          tone="violet"
        />
        <StatCard
          label="High-risk cases"
          value={loading && !metrics ? "…" : String(highRisk)}
          hint={
            metrics
              ? `${metrics.tampering_detection.rate_percentage.toFixed(1)}% of checked cases`
              : "Critical and high risk"
          }
          icon={ShieldAlert}
          tone="red"
        />
        <StatCard
          label="Time to check"
          value={metrics?.verification_latency.p50_formatted || "—"}
          hint="Typical time per document"
          icon={Clock}
          tone="blue"
        />
        <StatCard
          label="Balance differences"
          value={metrics?.financial_exposure.total_prevented_short || "—"}
          hint={
            metrics
              ? `Found in ${metrics.financial_exposure.flagged_cases_count} ${metrics.financial_exposure.flagged_cases_count === 1 ? "case" : "cases"}`
              : "Printed against calculated balances"
          }
          icon={Wallet}
          tone="orange"
        />
      </StatRow>

      {/* Intake */}
      <section className="bg-paper-0 border border-rule rounded-2xl shadow-sm p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif text-2xl sm:text-[1.75rem] text-ink-900 tracking-tight">Check a Document</h2>
          <span className="inline-flex self-start sm:self-auto items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-100 px-3 py-1.5 rounded-full">
            <ShieldCheck className="w-4 h-4" />
            File fingerprint saved
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {VERTICALS.map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                disabled={!v.live}
                onClick={startIntake}
                className={`text-left p-4 rounded-xl border transition-colors flex items-center gap-3.5 ${
                  v.live
                    ? "border-accent-400 bg-accent-50 hover:bg-accent-100/70 cursor-pointer"
                    : "border-rule bg-paper-1 cursor-not-allowed"
                }`}
              >
                <span
                  className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                    v.live ? "bg-accent-600 text-white" : "bg-paper-2 text-ink-500"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink-900">{v.name}</span>
                    {!v.live && (
                      <span className="text-xs font-medium text-ink-600 bg-paper-2 px-2 py-0.5 rounded-full">Soon</span>
                    )}
                  </span>
                  <span className="block text-sm text-ink-600 mt-0.5">{v.desc}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={startIntake}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && startIntake()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            startIntake();
          }}
          className={`group rounded-2xl border-2 border-dashed px-6 py-9 text-center cursor-pointer transition-colors ${
            dragging
              ? "border-accent-500 bg-accent-100/60"
              : "border-accent-200 bg-paper-1 hover:border-accent-400 hover:bg-accent-50"
          }`}
        >
          <span className="w-16 h-16 rounded-full bg-accent-100 flex items-center justify-center mx-auto text-accent-600">
            <UploadCloud className="w-7 h-7" />
          </span>
          <div className="mt-4 text-base font-semibold text-ink-900">Add a bank statement to start a case</div>
          <p className="text-sm text-ink-600 mt-1">
            or{" "}
            <span className="text-accent-600 font-medium underline-offset-2 group-hover:underline">
              browse your files
            </span>
          </p>
          <p className="mt-3 text-xs text-ink-500">PDF, PNG or JPEG, up to 50 MB</p>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink-700 mb-3">What happens next</h3>
          <ol className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3">
            {PIPELINE.map((p, i) => {
              const Icon = p.icon;
              return (
                <li key={p.name} className="flex items-center gap-3 rounded-xl border border-rule bg-paper-0 p-3.5">
                  <span className="relative w-10 h-10 rounded-full bg-accent-100 text-accent-600 flex items-center justify-center shrink-0">
                    <Icon className="w-[18px] h-[18px]" />
                    <span className="absolute -top-1 -left-1 w-[18px] h-[18px] rounded-full bg-accent-600 text-white text-[11px] font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink-900">{p.name}</div>
                    <div className="text-xs text-ink-600">{p.desc}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Case queue */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-serif text-2xl sm:text-[1.75rem] text-ink-900 tracking-tight flex items-center gap-3">
            Latest Cases
            <span className="font-sans text-xs font-medium text-accent-700 bg-accent-100 px-2.5 py-1 rounded-full tabular-nums tracking-normal">
              {visible.length > LATEST_CASES ? `${LATEST_CASES} of ${visible.length}` : visible.length}
            </span>
          </h2>
          <Link
            href="/investigations"
            className="text-sm text-accent-600 hover:text-accent-800 font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            View All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <FilterPills label="Filter by risk" value={filter} onChange={setFilter} options={RISK_FILTERS} />
          <SearchInput value={search} onChange={setSearch} placeholder="Search by case number or title" />
        </div>

        <div className="bg-paper-0 border border-rule rounded-2xl shadow-sm overflow-hidden">
          {visible.length === 0 ? (
            <EmptyState icon={Inbox} title={emptyTitle} description={emptyHint} />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="bg-paper-2 text-ink-800 [&>th]:py-3.5 [&>th]:px-5 [&>th]:font-semibold [&>th]:whitespace-nowrap">
                    <th>Case</th>
                    <th>Document</th>
                    <th>Opened</th>
                    <th>Risk score</th>
                    <th>Risk</th>
                    <th>
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {shown.map((row) => {
                    const risk = plainTier(row.tier);
                    return (
                      <tr
                        key={row.id}
                        onClick={() => router.push(`/investigations/${row.id}`)}
                        className="group hover:bg-paper-1 transition-colors cursor-pointer [&>td]:py-3.5 [&>td]:px-5"
                      >
                        <td className="font-semibold text-ink-900 whitespace-nowrap tabular-nums">
                          <Link href={`/investigations/${row.id}`} onClick={(e) => e.stopPropagation()}>
                            {row.caseId}
                          </Link>
                        </td>
                        <td className="text-ink-900 group-hover:text-accent-700 transition-colors">
                          <div className="truncate max-w-[14rem] sm:max-w-sm">{row.title}</div>
                        </td>
                        <td className="whitespace-nowrap text-ink-600 tabular-nums">{row.created}</td>
                        <td className="whitespace-nowrap">
                          {row.score === null ? (
                            <span className="text-ink-400">—</span>
                          ) : (
                            <div className="flex items-center gap-3">
                              <span className={`font-bold tabular-nums w-7 text-right ${TONE_TEXT[risk.tone]}`}>
                                {row.score}
                              </span>
                              <div className="w-20 h-1.5 bg-paper-2 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${TONE_BAR[risk.tone]}`}
                                  style={{ width: `${Math.min(100, row.score)}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${TONE_CHIP[risk.tone]}`}
                          >
                            {risk.label}
                          </span>
                        </td>
                        <td className="text-right">
                          <ChevronRight className="w-4 h-4 text-ink-400 group-hover:text-accent-600 transition-colors inline" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
