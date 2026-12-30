"use client";

import React from "react";
import { Check, Info, Minus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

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

const ROLES = [
  { key: "owner", label: "Owner" },
  { key: "admin", label: "Admin" },
  { key: "analyst", label: "Analyst" },
  { key: "viewer", label: "Viewer" },
] as const;

export function RolePermissionMatrixModal({
  isOpen,
  onClose,
}: RolePermissionMatrixModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="What Each Role Should Be Able to Do" maxWidth="3xl">
      <div className="p-3.5 bg-amber-50 text-amber-950 text-sm mb-5 flex items-start gap-2.5 rounded-xl">
        <Info className="w-5 h-5 shrink-0 text-amber-800" />
        <p className="leading-relaxed">
          <strong className="font-semibold">This is the plan, not a guarantee.</strong> The server does not enforce every
          row yet. For example, it still lets viewers open new cases and change scores.
        </p>
      </div>

      <div className="border border-rule overflow-x-auto rounded-xl">
        <table className="w-full min-w-[560px] text-left text-sm border-collapse">
          <thead>
            <tr className="bg-paper-2 text-ink-800">
              <th className="py-3 px-4 font-semibold w-1/2">Action</th>
              {ROLES.map(({ key, label }) => (
                <th key={key} className="py-3 px-2 font-semibold text-center w-[12.5%]">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {MATRIX_DATA.map((row, idx) => (
              <React.Fragment key={row.capability}>
                {row.category !== MATRIX_DATA[idx - 1]?.category && (
                  <tr className="bg-paper-1">
                    <th colSpan={5} scope="rowgroup" className="px-4 py-2 text-left text-xs font-semibold text-ink-600">
                      {row.category}
                    </th>
                  </tr>
                )}
                <tr>
                  <td className="py-2.5 px-4 text-ink-800">{row.capability}</td>
                  {ROLES.map(({ key }) => (
                    <td key={key} className="py-2.5 px-2 text-center">
                      {row[key] ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-accent-100 text-accent-700">
                          <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                          <span className="sr-only">Yes</span>
                        </span>
                      ) : (
                        <>
                          <Minus className="w-4 h-4 mx-auto text-ink-300" aria-hidden="true" />
                          <span className="sr-only">No</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end mt-5">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
}
