"use client";

import React from "react";
import { Building2 } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

export interface TenantIdentity {
  name: string;
  slug: string;
  domain?: string;
  tier?: string;
  category?: string;
}

interface TenantBrandHeaderProps {
  tenant: TenantIdentity | null;
}

export function TenantBrandHeader({ tenant }: TenantBrandHeaderProps) {
  const isCustomTenant = tenant && tenant.slug !== "platform-default";

  return (
    <div className="pb-4 mb-4 border-b border-rule select-none">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1>
              <Logo className="h-9" />
            </h1>
            <span className="hidden sm:inline text-[10px] font-mono uppercase px-1.5 py-0.5 bg-paper-1 border border-rule text-ink-600 font-semibold tracking-wider rounded-md">
              Forensics
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-500 font-mono">
            {isCustomTenant ? (
              <>
                <Building2 className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                <span className="font-semibold text-ink-800">{tenant.name}</span>
                <span className="text-ink-400">•</span>
                <span>Institutional Portal</span>
              </>
            ) : (
              <span>Institutional Verification Gateway</span>
            )}
          </div>
        </div>

        {isCustomTenant && tenant?.slug && (
          <div className="h-8 px-2.5 bg-paper-1 border border-rule flex items-center justify-center font-mono font-bold text-xs text-ink-700 tracking-wider shrink-0 rounded-lg">
            {tenant.slug.slice(0, 3).toUpperCase()}
          </div>
        )}
      </div>
    </div>
  );
}
