"use client";

import React, { useState } from "react";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { updateUserRole } from "@/lib/api/client";
import { OrgMemberItem, OrgUserRole } from "@/lib/types/forensics";
import { errorMessage } from "@/lib/api/wire";

interface ChangeRoleModalProps {
  isOpen: boolean;
  member: OrgMemberItem | null;
  currentUserId: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

const ROLE_DEFINITIONS: {
  role: OrgUserRole;
  title: string;
  description: string;
}[] = [
  {
    role: "OWNER",
    title: "Owner",
    description: "Can do everything, including plan and limits.",
  },
  {
    role: "ADMIN",
    title: "Admin",
    description: "Can manage users, API keys and other settings.",
  },
  {
    role: "ANALYST",
    title: "Analyst",
    description: "Can check documents and change scores.",
  },
  {
    role: "VIEWER",
    title: "Viewer",
    description: "Meant for people who only read cases and reports.",
  },
];

export function ChangeRoleModal({
  isOpen,
  member,
  currentUserId,
  onClose,
  onSuccess,
}: ChangeRoleModalProps) {
  const [selectedRole, setSelectedRole] = useState<OrgUserRole>(member?.role ?? "ANALYST");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !member) return null;

  const isSelf = member.id === currentUserId;
  const isDemotingOwner = member.role === "OWNER" && selectedRole !== "OWNER";
  const isUnchanged = selectedRole === member.role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUnchanged) {
      onClose();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await updateUserRole(member.id, selectedRole);
      onSuccess();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "The role could not be changed."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !loading && onClose()} title="Change Role" maxWidth="xl">
      <div className="p-4 bg-paper-1 border border-rule mb-5 flex items-center justify-between gap-4 rounded-xl text-sm">
        <div className="min-w-0">
          <div className="font-semibold text-ink-900">
            {member.first_name} {member.last_name}
          </div>
          <div className="text-ink-600 break-all">{member.email}</div>
        </div>
        <span className="px-2.5 py-1 bg-accent-100 text-accent-700 text-xs font-semibold rounded-full capitalize shrink-0">
          {member.role.toLowerCase()}
        </span>
      </div>

      {error && (
        <div role="alert" className="p-3.5 bg-red-50 text-red-900 text-sm flex items-center gap-2.5 mb-5 rounded-xl">
          <AlertCircle className="w-5 h-5 shrink-0 text-red-700" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {isDemotingOwner && (
        <div className="p-3.5 bg-amber-50 text-amber-950 text-sm flex items-start gap-2.5 mb-5 rounded-xl">
          <ShieldAlert className="w-5 h-5 shrink-0 text-amber-800" />
          <span>The last owner cannot be given another role.</span>
        </div>
      )}

      {isSelf && (
        <div className="p-3.5 bg-amber-50 text-amber-950 text-sm flex items-start gap-2.5 mb-5 rounded-xl">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-800" />
          <span>
            <strong className="font-semibold">This is your own account.</strong> If you give yourself a lower role, you
            may lose access to this page at once.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset>
          <legend className="text-sm font-semibold text-ink-800 mb-2">New role</legend>
          <div className="space-y-2">
            {ROLE_DEFINITIONS.map((def) => {
              const isSelected = selectedRole === def.role;
              return (
                <label
                  key={def.role}
                  className={`flex items-start gap-3 p-3.5 border cursor-pointer transition-colors rounded-xl ${
                    isSelected ? "border-accent-500 bg-accent-50" : "border-rule bg-paper-0 hover:border-accent-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="clearance_role"
                    value={def.role}
                    checked={isSelected}
                    onChange={() => setSelectedRole(def.role)}
                    className="mt-0.5 w-4 h-4 accent-accent-600 cursor-pointer"
                  />
                  <span className="flex-1 text-sm">
                    <span className="font-semibold text-ink-900">{def.title}</span>
                    <span className="block text-ink-600">{def.description}</span>
                  </span>
                  {member.role === def.role && (
                    <span className="text-xs font-medium text-ink-600 bg-paper-2 px-2 py-0.5 rounded-full">Current</span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-center justify-end gap-3 mt-6">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading || isUnchanged}>
            {loading ? "Saving…" : "Save Role"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
