import React from "react";
import { Loader2 } from "lucide-react";

export function DocketLoadingView() {
  return (
    <div role="status" className="flex-1 min-h-[60vh] flex flex-col items-center justify-center p-8">
      <Loader2 className="w-8 h-8 animate-spin text-accent-600 mb-3" />
      <span className="text-sm text-ink-600">Loading the case…</span>
    </div>
  );
}
