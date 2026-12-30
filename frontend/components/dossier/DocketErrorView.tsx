import React from "react";
import Link from "next/link";
import { ArrowLeft, FileX2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";

interface DocketErrorViewProps {
  investigationId: string;
  fetchError: string | null;
}

export function DocketErrorView({ investigationId, fetchError }: DocketErrorViewProps) {
  return (
    <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-8 py-16">
      <div className="bg-paper-0 border border-rule p-8 shadow-sm rounded-2xl text-center">
        <span className="mx-auto w-16 h-16 rounded-full bg-red-100 text-red-700 flex items-center justify-center">
          <FileX2 className="w-7 h-7" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-serif text-3xl tracking-tight text-ink-900">This case could not be opened</h1>
        <p className="mt-2 text-sm text-ink-600 leading-relaxed">
          Case <span className="font-semibold text-ink-900 break-all">{investigationId}</span> does not exist, or you do
          not have access to it.
        </p>
        <p className="mt-4 px-4 py-3 bg-red-50 text-red-900 text-sm rounded-xl break-words">
          {fetchError || "The case was not found."}
        </p>
        <Link href="/investigations" className={buttonClass({ className: "mt-6" })}>
          <ArrowLeft className="w-4 h-4" />
          Back to All Cases
        </Link>
      </div>
    </main>
  );
}
