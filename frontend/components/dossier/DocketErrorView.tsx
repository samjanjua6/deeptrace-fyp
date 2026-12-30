"use client";

import React from "react";
import Link from "next/link";
import { Masthead } from "@/components/editorial/Masthead";
import { ShieldAlert, ArrowLeft } from "lucide-react";

interface DocketErrorViewProps {
  investigationId: string;
  documentType: string;
  fetchError: string | null;
}

export function DocketErrorView({
  investigationId,
  documentType,
  fetchError,
}: DocketErrorViewProps) {
  return (
    <div className="flex flex-col h-screen w-screen bg-paper-0 text-ink-900 font-sans">
      <Masthead
        caseNumber="Not found"
        caseTitle="This case could not be opened"
        documentType={documentType}
      />
      <main className="flex-1 max-w-2xl mx-auto p-6 flex flex-col justify-center">
        <div className="bg-paper-0 border border-rose-900 p-8 shadow-2xl space-y-4 rounded-lg">
          <div className="flex items-center gap-3 border-b border-rose-900/40 pb-4 text-rose-950">
            <ShieldAlert className="w-6 h-6 text-rose-700 shrink-0" />
            <div>
              <h1 className="text-lg font-semibold">
                This case could not be opened
              </h1>
            </div>
          </div>
          <p className="text-xs text-ink-700 leading-relaxed">
            Case <span className="font-bold text-ink-900 break-all">{investigationId}</span> does not
            exist, or you do not have access to it.
          </p>
          <div className="p-3 bg-paper-1 border border-rose-300 text-rose-900 text-xs rounded-lg">
            {fetchError || "The case was not found."}
          </div>
          <div className="pt-4 border-t border-rule flex items-center gap-4">
            <Link
              href="/investigations"
              className="px-4 py-2 bg-accent-600 text-paper-0 hover:bg-accent-700 text-sm font-semibold transition-colors inline-flex items-center gap-2 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to all cases</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
