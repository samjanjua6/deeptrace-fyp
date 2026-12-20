"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Masthead } from "@/components/editorial/Masthead";
import { useAuth } from "@/context/AuthContext";
import { getDashboardMetrics, getInvestigations } from "@/lib/api/client";
import { DashboardMetrics, Investigation } from "@/lib/types/forensics";
import {
  ArrowRight,
  Award,
  Building2,
  ChevronRight,
  Clock,
  Cpu,
  FileText,
  Fingerprint,
  GraduationCap,
  Inbox,
  Plus,
  RotateCcw,
  ScanEye,
  Search,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Wallet,
  type LucideIcon,
} from "lucide-react";

type Vertical = "banking" | "credential" | "academic";
type CaseStatus = "Critical" | "Review" | "Verified" | "Pending";

interface CaseRow {
  id: string;
  caseId: string;
  title: string;
  fileName: string;
  category: string;
  created: string;
  score: number | null;
  status: CaseStatus;
}

const VERTICALS: {
  id: Vertical;
  name: string;
  desc: string;
  icon: LucideIcon;
  live: boolean;
  dropText: string;
}[] = [
  {
    id: "banking",
    name: "Bank Statements",
    desc: "Ledger maths, IBAN and AML checks",
    icon: Building2,
    live: true,
    dropText: "Drop a bank statement to start a forensic case",
  },
  {
    id: "credential",
    name: "Digital Credentials",
    desc: "Issuer URL and QR verification",
    icon: Award,
    live: false,
    dropText: "Drop a certificate (Coursera, edX, Credly) for verification",
  },
  {
    id: "academic",
    name: "BISE Academic Results",
    desc: "Gazette record validation",
    icon: GraduationCap,
    live: false,
    dropText: "Drop a BISE Matric or Intermediate result card",
  },
];

const PIPELINE = [
  { name: "Custody hash", desc: "SHA-256 + RFC 3161 timestamp", icon: Fingerprint },
  { name: "OCR extraction", desc: "Text with page coordinates", icon: FileText },
  { name: "Visual forensics", desc: "ELA, fonts, copy-move", icon: ScanEye },
  { name: "Agent explanation", desc: "Evidence-cited summary", icon: Cpu },
];

const STATUS_STYLES: Record<CaseStatus, { chip: string; dot: string; bar: string; text: string }> = {
  Critical: {
    chip: "bg-red-50 text-red-700 ring-red-200",
    dot: "bg-red-500",
    bar: "bg-red-500",
    text: "text-red-600",
  },
  Review: {
    chip: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
    text: "text-amber-600",
  },
  Verified: {
    chip: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
    text: "text-emerald-600",
  },
  Pending: {
    chip: "bg-paper-1 text-ink-500 ring-rule",
    dot: "bg-ink-300",
    bar: "bg-ink-300",
    text: "text-ink-400",
  },
};

function toRow(inv: Investigation): CaseRow {
  const ra = inv.riskAssessment;
  const score = ra ? ra.overriddenScore ?? ra.overallScore ?? null : null;
  let status: CaseStatus = "Pending";
  if (score !== null) status = score > 70 ? "Critical" : score < 25 ? "Verified" : "Review";

  const lower = (inv.title || "").toLowerCase();
  let category = "Bank statement";
  if (/cert|coursera|degree|credly|edx/.test(lower)) category = "Digital credential";
  else if (/bise|matric|inter/.test(lower)) category = "Academic result";

  const docs = (inv as unknown as { documents?: { originalFilename?: string; original_filename?: string }[] }).documents;
  const fileName = docs?.[0]?.originalFilename || docs?.[0]?.original_filename || "";

  return {
    id: inv.id,
    caseId: inv.caseNumber || inv.id.slice(0, 8),
    title: inv.title || "Untitled case",
    fileName,
    category,
    created: inv.createdAt
      ? new Date(inv.createdAt).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—",
    score,
    status,
  };
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: "accent" | "red" | "sky" | "emerald";
}) {
  const tones = {
    accent: "bg-accent-50 text-accent-600 ring-accent-100",
    red: "bg-red-50 text-red-600 ring-red-100",
    sky: "bg-sky-50 text-sky-600 ring-sky-100",
    emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  };
  return (
    <div className="group bg-paper-0 border border-rule rounded-2xl p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all">
      <div className="flex items-start justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-500 font-semibold">
          {label}
        </span>
        <span className={`w-9 h-9 rounded-xl ring-1 flex items-center justify-center ${tones[tone]}`}>
          <Icon className="w-[18px] h-[18px]" />
        </span>
      </div>
      <div className="mt-2 font-serif text-4xl tracking-tight text-ink-900 tabular-nums">{value}</div>
      <div className="mt-1.5 text-xs text-ink-500">{hint}</div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [vertical, setVertical] = useState<Vertical>("banking");
  const [filter, setFilter] = useState<"All" | CaseStatus>("All");
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);

  const fetchData = () =>
    Promise.allSettled([getDashboardMetrics(), getInvestigations()]).then(([m, inv]) => {
      if (m.status === "fulfilled") setMetrics(m.value);
      if (inv.status === "fulfilled" && Array.isArray(inv.value)) setCases(inv.value.map(toRow));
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
        (filter === "All" || c.status === filter) &&
        (!q || [c.caseId, c.title, c.fileName, c.category].some((v) => v.toLowerCase().includes(q)))
    );
  }, [cases, filter, search]);

  const highRisk = metrics
    ? metrics.tampering_detection.critical_count + metrics.tampering_detection.high_count
    : cases.filter((c) => c.status === "Critical").length;
  const totalDocs = metrics ? metrics.total_scanned.total_lifetime : cases.length;
  const activeVertical = VERTICALS.find((v) => v.id === vertical)!;

  const startIntake = () => router.push(`/investigations/new?type=${vertical}`);

  const firstName = user?.first_name || (user?.email ? user.email.split("@")[0] : "");
  const greeting = (() => {
    const h = Number(
      new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date())
    );
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  })();

  return (
    <div className="min-h-screen app-canvas text-ink-900 flex flex-col font-sans">
      <Masthead />

      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent-600 font-semibold">
              Overview
            </div>
            <h1 className="font-serif text-4xl md:text-5xl tracking-tight text-ink-900 mt-1">
              {isAuthenticated && firstName ? `${greeting}, ${firstName}` : "Case Intelligence"}
            </h1>
            <p className="text-sm text-ink-500 mt-2 max-w-2xl leading-relaxed">
              Check document integrity, triage risky cases and start a new forensic review.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              title="Refresh"
              className="h-10 w-10 rounded-xl bg-paper-0 border border-rule text-ink-600 hover:text-accent-600 hover:border-accent-300 shadow-sm flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <Link
              href="/investigations/new"
              className="h-10 px-4 rounded-xl bg-accent-600 hover:bg-accent-700 text-white font-mono text-xs font-semibold uppercase tracking-wider flex items-center gap-2 shadow-sm shadow-accent-600/30 transition-colors"
            >
              <Plus className="w-4 h-4" />
              New investigation
            </Link>
          </div>
        </div>

        {/* Stats */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Documents audited"
            value={loading && !metrics ? "…" : totalDocs.toLocaleString()}
            hint={metrics ? `${metrics.total_scanned.month_to_date} this month` : "All cases in your organisation"}
            icon={FileText}
            tone="accent"
          />
          <StatCard
            label="High-risk tampering"
            value={loading && !metrics ? "…" : String(highRisk)}
            hint={
              metrics
                ? `${metrics.tampering_detection.rate_percentage.toFixed(1)}% detection rate`
                : "Cases scored above 70"
            }
            icon={ShieldAlert}
            tone="red"
          />
          <StatCard
            label="Verification time"
            value={metrics?.verification_latency.p50_formatted || "—"}
            hint="Median time per document"
            icon={Clock}
            tone="sky"
          />
          <StatCard
            label="Fraud prevented"
            value={metrics?.financial_exposure.total_prevented_short || "—"}
            hint={
              metrics
                ? `${metrics.financial_exposure.flagged_cases_count} flagged cases`
                : "Inflated balances caught"
            }
            icon={Wallet}
            tone="emerald"
          />
        </section>

        {/* Intake */}
        <section className="bg-paper-0 border border-rule rounded-2xl shadow-sm p-6 md:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-400 font-semibold">
                Step 1 · Intake
              </span>
              <h2 className="font-serif text-2xl text-ink-900 tracking-tight">Submit evidence for analysis</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200 px-3 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 chain of custody
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {VERTICALS.map((v) => {
              const Icon = v.icon;
              const active = vertical === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVertical(v.id)}
                  className={`relative text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? "border-accent-500 bg-accent-50/60 ring-4 ring-accent-100"
                      : "border-rule bg-paper-0 hover:border-accent-300 hover:bg-paper-1"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        active ? "bg-accent-600 text-white" : "bg-paper-2 text-ink-500"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink-900">{v.name}</span>
                        {!v.live && (
                          <span className="font-mono text-[9px] uppercase tracking-wider text-ink-500 bg-paper-2 px-1.5 py-0.5 rounded">
                            Soon
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-500 mt-0.5">{v.desc}</p>
                    </div>
                  </div>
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
            className={`group rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer transition-all ${
              dragging
                ? "border-accent-500 bg-accent-50"
                : "border-rule-dark bg-paper-1/60 hover:border-accent-400 hover:bg-accent-50/40"
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-paper-0 border border-rule shadow-sm flex items-center justify-center mx-auto mb-4 text-accent-600 group-hover:scale-105 group-hover:shadow-md transition-all">
              <UploadCloud className="w-7 h-7" />
            </div>
            <div className="text-base font-semibold text-ink-900">{activeVertical.dropText}</div>
            <p className="text-sm text-ink-500 mt-1">
              or <span className="text-accent-600 font-medium underline-offset-2 group-hover:underline">browse your files</span>
            </p>
            <div className="flex items-center justify-center gap-2 mt-5 font-mono text-[10px] text-ink-500">
              {["PDF", "PNG", "JPEG"].map((t) => (
                <span key={t} className="bg-paper-0 border border-rule px-2 py-0.5 rounded-md">
                  {t}
                </span>
              ))}
              <span className="text-ink-300">·</span>
              <span>Max 50 MB</span>
            </div>
          </div>

          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-400 font-semibold mb-3">
              Analysis pipeline
            </div>
            <ol className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {PIPELINE.map((p, i) => {
                const Icon = p.icon;
                return (
                  <li key={p.name} className="flex items-center gap-3 rounded-xl border border-rule bg-paper-0 p-3">
                    <span className="relative w-9 h-9 rounded-lg bg-accent-50 text-accent-600 flex items-center justify-center shrink-0">
                      <Icon className="w-[18px] h-[18px]" />
                      <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-accent-600 text-white text-[9px] font-mono font-bold flex items-center justify-center">
                        {i + 1}
                      </span>
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-ink-500 truncate">{p.desc}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Case queue */}
        <section className="bg-paper-0 border border-rule rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-rule">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-400 font-semibold">
                Step 2 · Triage
              </span>
              <h2 className="font-serif text-2xl text-ink-900 tracking-tight flex items-center gap-2">
                Recent investigations
                <span className="font-mono text-xs text-ink-500 bg-paper-1 border border-rule px-2 py-0.5 rounded-full">
                  {visible.length}
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center bg-paper-1 border border-rule rounded-lg p-0.5 font-mono text-[11px]">
                {(["All", "Critical", "Review", "Verified"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      filter === f ? "bg-paper-0 text-ink-900 font-semibold shadow-sm" : "text-ink-500 hover:text-ink-900"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search cases..."
                  className="w-52 h-9 pl-8 pr-3 bg-paper-0 border border-rule focus:border-accent-500 focus:ring-4 focus:ring-accent-100 text-sm text-ink-900 placeholder-ink-400 rounded-lg outline-none transition-all"
                />
              </div>
              <Link
                href="/investigations"
                className="font-mono text-xs text-accent-600 hover:text-accent-800 font-semibold flex items-center gap-1 px-2"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="py-16 flex flex-col items-center text-center px-6">
              <div className="w-12 h-12 rounded-2xl bg-paper-1 border border-rule flex items-center justify-center text-ink-400 mb-3">
                <Inbox className="w-6 h-6" />
              </div>
              <div className="font-medium text-ink-900">
                {loading ? "Loading cases..." : cases.length ? "No cases match this filter" : "No investigations yet"}
              </div>
              {!loading && !cases.length && (
                <p className="text-sm text-ink-500 mt-1">
                  {isAuthenticated ? "Upload a document above to open your first case." : "Sign in to see your organisation's cases."}
                </p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-paper-1/70 text-[10px] font-mono uppercase tracking-wider text-ink-500">
                    <th className="py-3 px-6 font-semibold">Case</th>
                    <th className="py-3 px-6 font-semibold">Document</th>
                    <th className="py-3 px-6 font-semibold">Category</th>
                    <th className="py-3 px-6 font-semibold">Opened</th>
                    <th className="py-3 px-6 font-semibold">Risk score</th>
                    <th className="py-3 px-6 font-semibold">Status</th>
                    <th className="py-3 px-6" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {visible.map((row) => {
                    const st = STATUS_STYLES[row.status];
                    return (
                      <tr
                        key={row.id}
                        onClick={() => router.push(`/investigations/${row.id}`)}
                        className="group hover:bg-accent-50/40 transition-colors cursor-pointer"
                      >
                        <td className="py-4 px-6 font-mono text-xs font-semibold text-ink-900 whitespace-nowrap">
                          {row.caseId}
                        </td>
                        <td className="py-4 px-6">
                          <div className="font-medium text-ink-900 group-hover:text-accent-700 transition-colors truncate max-w-xs">
                            {row.title}
                          </div>
                          {row.fileName && (
                            <div className="text-xs text-ink-400 font-mono truncate max-w-xs">{row.fileName}</div>
                          )}
                        </td>
                        <td className="py-4 px-6 whitespace-nowrap">
                          <span className="text-xs text-ink-600 bg-paper-1 border border-rule px-2 py-0.5 rounded-md">
                            {row.category}
                          </span>
                        </td>
                        <td className="py-4 px-6 whitespace-nowrap text-xs text-ink-500">{row.created}</td>
                        <td className="py-4 px-6 whitespace-nowrap">
                          {row.score === null ? (
                            <span className="text-xs text-ink-400">Not scored</span>
                          ) : (
                            <div className="flex items-center gap-2.5">
                              <span className={`font-mono font-bold tabular-nums w-7 ${st.text}`}>{row.score}</span>
                              <div className="w-20 h-1.5 bg-paper-2 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${Math.min(100, row.score)}%` }} />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-6 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ring-1 text-[11px] font-semibold ${st.chip}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <ChevronRight className="w-4 h-4 text-ink-300 group-hover:text-accent-600 group-hover:translate-x-0.5 transition-all inline" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
