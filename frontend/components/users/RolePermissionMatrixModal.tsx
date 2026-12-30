"use client";

import React from "react";
import { X, Shield, Check, Minus, Scale } from "lucide-react";

interface RolePermissionMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CapabilityRow {
  category: string;
  capability: string;
  owner: boolean;
  admin: boolean;
  analyst: boolean;
  viewer: boolean;
}

const MATRIX_DATA: CapabilityRow[] = [
  {
    category: "Cases",
    capability: "Upload and check documents",
    owner: true,
    admin: true,
    analyst: true,
    viewer: false,
  },
  {
    category: "Cases",
    capability: "Read cases, findings and file history",
    owner: true,
    admin: true,
    analyst: true,
    viewer: true,
  },
  {
    category: "Cases",
    capability: "Change a score",
    owner: true,
    admin: true,
    analyst: true,
    viewer: false,
  },
  {
    category: "Settings",
    capability: "Create and remove API keys",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Settings",
    capability: "Set up webhooks",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Settings",
    capability: "Read the audit log",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Users",
    capability: "Add users",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Users",
    capability: "Change roles",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Users",
    capability: "Unlock accounts and reset 2FA",
    owner: true,
    admin: true,
    analyst: false,
    viewer: false,
  },
  {
    category: "Users",
    capability: "Make someone an owner",
    owner: true,
    admin: false,
    analyst: false,
    viewer: false,
  },
  {
    category: "Plan",
    capability: "Change the plan and limits",
    owner: true,
    admin: false,
    analyst: false,
    viewer: false,
  },
];

export function RolePermissionMatrixModal({
  isOpen,
  onClose,
}: RolePermissionMatrixModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 font-mono">
      <div className="w-full max-w-3xl bg-paper-0 border border-rule-dark shadow-2xl p-6 relative max-h-[92vh] overflow-y-auto rounded-lg">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-ink-500 hover:text-ink-900 transition-colors p-1 cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-rule pb-4 mb-5">
          <div className="p-2.5 bg-accent-600 text-paper-0 rounded-lg">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-ink-500 block">
              Users
            </span>
            <h2 className="text-lg font-bold uppercase tracking-wider text-ink-900">
              What each role should be able to do
            </h2>
          </div>
        </div>

        {/* Regulatory Note */}
        <div className="p-3 bg-paper-1 border border-ink-900/30 text-ink-700 text-xs mb-5 flex items-start gap-2.5 rounded-lg">
          <Shield className="w-4 h-4 shrink-0 text-ink-900 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold uppercase tracking-wider text-ink-900 block">
              This is the plan, not a guarantee
            </span>
            <p className="text-[11px] leading-relaxed text-ink-600">
              The server does not enforce every row yet.
              For example, it still lets viewers open new cases and change scores.
            </p>
          </div>
        </div>

        {/* Comparison Matrix Table */}
        <div className="border border-rule-dark overflow-x-auto rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-paper-1 text-ink-500 border-b border-rule">
                <th className="p-3 font-bold uppercase tracking-wider text-[11px] w-1/2">
                  Action
                </th>
                <th className="p-3 font-bold uppercase tracking-wider text-[11px] text-center w-[12.5%]">
                  Owner
                </th>
                <th className="p-3 font-bold uppercase tracking-wider text-[11px] text-center w-[12.5%]">
                  Admin
                </th>
                <th className="p-3 font-bold uppercase tracking-wider text-[11px] text-center w-[12.5%]">
                  Analyst
                </th>
                <th className="p-3 font-bold uppercase tracking-wider text-[11px] text-center w-[12.5%]">
                  Viewer
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-900/20">
              {MATRIX_DATA.map((row, idx) => {
                const prevCategory = idx > 0 ? MATRIX_DATA[idx - 1].category : null;
                const isNewCategory = row.category !== prevCategory;

                return (
                  <React.Fragment key={idx}>
                    {isNewCategory && (
                      <tr className="bg-paper-2 border-y border-ink-900/30">
                        <td
                          colSpan={5}
                          className="px-3 py-1.5 font-bold uppercase tracking-wider text-[11px] text-ink-600"
                        >
                          {row.category}
                        </td>
                      </tr>
                    )}
                    <tr className="hover:bg-paper-1/60 transition-colors">
                      <td className="p-3 text-ink-800 text-[11px]">
                        {row.capability}
                      </td>
                      <td className="p-3 text-center border-l border-ink-900/10">
                        {row.owner ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 bg-accent-600 text-paper-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <Minus className="w-4 h-4 mx-auto text-ink-300" />
                        )}
                      </td>
                      <td className="p-3 text-center border-l border-ink-900/10">
                        {row.admin ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 bg-accent-600 text-paper-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <Minus className="w-4 h-4 mx-auto text-ink-300" />
                        )}
                      </td>
                      <td className="p-3 text-center border-l border-ink-900/10">
                        {row.analyst ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 bg-accent-600 text-paper-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <Minus className="w-4 h-4 mx-auto text-ink-300" />
                        )}
                      </td>
                      <td className="p-3 text-center border-l border-ink-900/10">
                        {row.viewer ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 bg-accent-600 text-paper-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <Minus className="w-4 h-4 mx-auto text-ink-300" />
                        )}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end pt-5 mt-4 border-t border-ink-900/20">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-accent-600 text-paper-0 hover:bg-accent-700 font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
