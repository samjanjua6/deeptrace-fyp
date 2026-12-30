"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSearch,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
  UserRoundCheck,
  UserRoundSearch,
  Users,
  X,
} from "lucide-react";
import { Button, buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterPills } from "@/components/ui/FilterPills";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatCard, StatRow } from "@/components/ui/StatCard";
import {
  getOrgUsers,
  updateUserStatus,
  unlockUserAccount,
  resetUserMfa,
} from "@/lib/api/client";
import { OrgMemberItem } from "@/lib/types/forensics";
import { InviteUserModal } from "@/components/users/InviteUserModal";
import { ChangeRoleModal } from "@/components/users/ChangeRoleModal";
import { RolePermissionMatrixModal } from "@/components/users/RolePermissionMatrixModal";
import { errorMessage } from "@/lib/api/wire";

type FilterTab = "ALL" | "ADMINS" | "ANALYSTS" | "VIEWERS" | "DEACTIVATED";

const FILTERS: { id: FilterTab; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "ADMINS", label: "Admins" },
  { id: "ANALYSTS", label: "Analysts" },
  { id: "VIEWERS", label: "Viewers" },
  { id: "DEACTIVATED", label: "Suspended" },
];

const ROLE_CHIP: Record<string, string> = {
  OWNER: "bg-accent-600 text-white",
  ADMIN: "bg-accent-100 text-accent-700",
  ANALYST: "bg-blue-100 text-blue-800",
  VIEWER: "bg-paper-2 text-ink-700",
};

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

interface ConfirmActionState {
  type: "status" | "unlock" | "reset_mfa";
  user: OrgMemberItem;
  nextStatus?: boolean;
}

export default function UsersAdministrationPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [members, setMembers] = useState<OrgMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");

  // Modals state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [matrixModalOpen, setMatrixModalOpen] = useState(false);
  const [selectedMemberForRole, setSelectedMemberForRole] = useState<OrgMemberItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const isAdmin = user?.role === "ADMIN" || user?.role === "OWNER";

  const loadRoster = useCallback(() => {
    return getOrgUsers()
      .then(setMembers)
      .catch((err) => setError(errorMessage(err, "The list of users could not be loaded.")))
      .finally(() => setLoading(false));
  }, []);

  const fetchRoster = () => {
    setLoading(true);
    setError(null);
    return loadRoster();
  };

  useEffect(() => {
    if (!authLoading && isAuthenticated && isAdmin) {
      loadRoster();
    }
  }, [authLoading, isAuthenticated, isAdmin, loadRoster]);

  // Derived metrics
  const totalCount = members.length;
  const activeCount = useMemo(() => members.filter((m) => m.is_active).length, [members]);
  const activeAnalysts = useMemo(
    () => members.filter((m) => m.role === "ANALYST" && m.is_active).length,
    [members]
  );
  const adminCount = useMemo(
    () => members.filter((m) => (m.role === "ADMIN" || m.role === "OWNER") && m.is_active).length,
    [members]
  );
  const mfaCount = useMemo(
    () => members.filter((m) => m.mfa_enabled && m.is_active).length,
    [members]
  );
  const mfaRate = activeCount > 0 ? Math.round((mfaCount / activeCount) * 100) : 0;

  // Filtered members list
  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      // Tab filter
      if (activeTab === "ADMINS" && !(m.role === "ADMIN" || m.role === "OWNER")) return false;
      if (activeTab === "ANALYSTS" && m.role !== "ANALYST") return false;
      if (activeTab === "VIEWERS" && m.role !== "VIEWER") return false;
      if (activeTab === "DEACTIVATED" && m.is_active) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const fullName = `${m.first_name} ${m.last_name}`.toLowerCase();
        const email = m.email.toLowerCase();
        const role = m.role.toLowerCase();
        return fullName.includes(q) || email.includes(q) || role.includes(q);
      }

      return true;
    });
  }, [members, activeTab, searchQuery]);

  // Handle Confirmed Action Execution
  const handleExecuteConfirmedAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    setActionNotice(null);
    setError(null);

    try {
      if (confirmAction.type === "status" && confirmAction.nextStatus !== undefined) {
        await updateUserStatus(confirmAction.user.id, confirmAction.nextStatus);
        const actionLabel = confirmAction.nextStatus ? "reactivated" : "suspended";
        setActionNotice(
          `${confirmAction.user.first_name} ${confirmAction.user.last_name} (${confirmAction.user.email}) was ${actionLabel}.`
        );
      } else if (confirmAction.type === "unlock") {
        const res = await unlockUserAccount(confirmAction.user.id);
        setActionNotice(
          res.message || `${confirmAction.user.email} can sign in again.`
        );
      } else if (confirmAction.type === "reset_mfa") {
        const res = await resetUserMfa(confirmAction.user.id);
        setActionNotice(
          res.message || `2FA was turned off for ${confirmAction.user.email}. They can set it up again.`
        );
      }
      setConfirmAction(null);
      await fetchRoster();
    } catch (err) {
      setError(errorMessage(err, "That did not work. Check that you have permission."));
      setConfirmAction(null);
    } finally {
      setActionLoading(false);
    }
  };

  // ── Authentication & RBAC Gatekeeper ─────────────────────────────────────
  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8">
        <Loader2 className="w-8 h-8 animate-spin text-accent-600 mb-3" />
        <span className="text-sm text-ink-600">Loading…</span>
      </div>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <main className="flex-1 w-full max-w-2xl mx-auto py-16 px-4 sm:px-8">
        <div className="bg-paper-0 border border-rule shadow-sm p-8 rounded-2xl text-center">
          <span className="mx-auto w-16 h-16 rounded-full bg-red-100 text-red-700 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </span>
          <h1 className="mt-4 font-serif text-3xl tracking-tight text-ink-900">Only admins can open this page</h1>
          <div className="mt-3 space-y-1 text-sm text-ink-600 leading-relaxed">
            <p>You need the admin or owner role.</p>
            <p>
              You are signed in as{" "}
              <span className="font-semibold text-ink-900 break-all">{user?.email || "an unknown user"}</span> with the role{" "}
              <span className="font-semibold text-ink-900">{user?.role.toLowerCase() || "none"}</span>.
            </p>
          </div>
          <Link href="/investigations" className={buttonClass({ className: "mt-6" })}>
            <ArrowLeft className="w-4 h-4" />
            Back to Cases
          </Link>
        </div>
      </main>
    );
  }

  // ── Main Administrative View ─────────────────────────────────────────────
  return (
    <main className="flex-1 w-full max-w-[90rem] mx-auto px-4 sm:px-8 py-7 space-y-7">
      <PageHeader
        title="Users and Roles"
        icon={Users}
        crumbs={[{ label: "Settings" }, { label: "Users" }]}
        description="Add people, change what they can do, and suspend accounts."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setMatrixModalOpen(true)}
              leftIcon={<Scale className="w-[18px] h-[18px]" />}
            >
              What Each Role Can Do
            </Button>
            <Button
              variant="secondary"
              size="icon"
              onClick={fetchRoster}
              disabled={loading}
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button onClick={() => setInviteModalOpen(true)} leftIcon={<UserPlus className="w-[18px] h-[18px]" />}>
              Add User
            </Button>
          </>
        }
      />

      {actionNotice && (
        <div
          role="status"
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm flex items-center justify-between gap-3 rounded-xl"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span className="break-words min-w-0">{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Close message"
            className="text-emerald-800 hover:bg-emerald-100 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-4 py-3 bg-red-50 border border-red-200 text-red-950 text-sm flex items-center justify-between gap-3 rounded-xl"
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0" />
            <span className="break-words min-w-0">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Close message"
            className="text-red-800 hover:bg-red-100 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <StatRow>
        <StatCard
          label="Users"
          value={String(totalCount)}
          hint={activeCount === totalCount ? "All roles" : `All roles, ${activeCount} active`}
          icon={Users}
          tone="violet"
        />
        <StatCard
          label="Analysts"
          value={String(activeAnalysts)}
          hint="Can check documents"
          icon={FileSearch}
          tone="blue"
        />
        <StatCard
          label="Admins"
          value={String(adminCount)}
          hint="Admins and owners"
          icon={ShieldCheck}
          tone="green"
        />
        <StatCard
          label="Users with 2FA"
          value={`${mfaRate}%`}
          hint={`${mfaCount} of ${activeCount} active users`}
          icon={UserRoundCheck}
          tone="orange"
        />
      </StatRow>

      <section className="space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <FilterPills label="Filter users" options={FILTERS} value={activeTab} onChange={setActiveTab} />
          <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder="Search by name, email or role" />
        </div>

        <div className="bg-paper-0 border border-rule shadow-sm overflow-hidden rounded-2xl">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm border-collapse">
              <thead>
                <tr className="bg-paper-2 text-ink-800 [&>th]:py-3.5 [&>th]:px-5 [&>th]:font-semibold [&>th]:whitespace-nowrap">
                  <th className="w-[27%]">User</th>
                  <th className="w-[10%]">Role</th>
                  <th className="w-[14%]">Status</th>
                  <th className="w-[12%]">Last sign-in</th>
                  <th className="w-[11%]">Added</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              {filteredMembers.length > 0 && (
                <tbody className="divide-y divide-rule">
                  {filteredMembers.map((member) => {
                    const isSelf = member.id === user?.id;
                    const initials =
                      `${member.first_name?.[0] || ""}${member.last_name?.[0] || ""}`.toUpperCase() || "U";

                    return (
                      <tr
                        key={member.id}
                        className={`hover:bg-paper-1 transition-colors [&>td]:py-3.5 [&>td]:px-5 ${
                          !member.is_active ? "bg-paper-1" : ""
                        }`}
                      >
                        {/* Name and email */}
                        <td>
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm shrink-0 ${
                                member.is_active ? "bg-accent-100 text-accent-700" : "bg-paper-2 text-ink-600"
                              }`}
                            >
                              {initials}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-ink-900">
                                  {member.first_name} {member.last_name}
                                </span>
                                {isSelf && (
                                  <span className="px-2 py-0.5 bg-paper-2 text-xs font-medium text-ink-700 rounded-full">
                                    You
                                  </span>
                                )}
                              </div>
                              <span className="text-sm text-ink-600 block break-all">{member.email}</span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span
                            className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-full capitalize ${
                              ROLE_CHIP[member.role] ?? ROLE_CHIP.VIEWER
                            }`}
                          >
                            {member.role.toLowerCase()}
                          </span>
                        </td>

                        <td>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  member.is_active ? "bg-emerald-600" : "bg-red-600"
                                }`}
                              />
                              <span className={`font-medium ${member.is_active ? "text-emerald-800" : "text-red-800"}`}>
                                {member.is_active ? "Active" : "Suspended"}
                              </span>
                            </div>

                            {member.is_locked && (
                              <div className="flex items-center gap-1.5 text-red-800 text-xs font-medium">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>Locked after {member.failed_login_count} wrong passwords</span>
                              </div>
                            )}

                            <div
                              className={`flex items-center gap-1.5 text-xs ${
                                member.mfa_enabled ? "text-emerald-800" : "text-amber-800"
                              }`}
                            >
                              {member.mfa_enabled ? (
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{member.mfa_enabled ? "2FA on" : "2FA off"}</span>
                            </div>
                          </div>
                        </td>

                        <td className="text-ink-700 whitespace-nowrap tabular-nums">
                          {member.last_login_at ? (
                            <>
                              {formatDay(member.last_login_at)}
                              <span className="text-xs text-ink-500 block">
                                {new Date(member.last_login_at).toLocaleTimeString("en-GB", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </>
                          ) : (
                            <span className="text-ink-500">Never</span>
                          )}
                        </td>

                        <td className="text-ink-700 whitespace-nowrap tabular-nums">{formatDay(member.created_at)}</td>

                        <td>
                          <div className="flex items-center justify-end gap-2 flex-wrap">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setSelectedMemberForRole(member)}
                              title="Change role"
                            >
                              Role
                            </Button>

                            {(member.is_locked || member.failed_login_count > 0) && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setConfirmAction({ type: "unlock", user: member })}
                                title="Unlock account login"
                                leftIcon={<Unlock className="w-3.5 h-3.5" />}
                                className="border-amber-300 text-amber-900 hover:bg-amber-50 hover:border-amber-400"
                              >
                                Unlock
                              </Button>
                            )}

                            {member.mfa_enabled && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setConfirmAction({ type: "reset_mfa", user: member })}
                                title="Turn off 2FA for this user"
                                leftIcon={<KeyRound className="w-3.5 h-3.5" />}
                              >
                                2FA
                              </Button>
                            )}

                            {!isSelf && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  setConfirmAction({ type: "status", user: member, nextStatus: !member.is_active })
                                }
                                title={member.is_active ? "Suspend access" : "Reactivate access"}
                                className={
                                  member.is_active
                                    ? "border-red-200 text-red-800 hover:bg-red-50 hover:border-red-300"
                                    : "border-emerald-300 text-emerald-800 hover:bg-emerald-50 hover:border-emerald-400"
                                }
                              >
                                {member.is_active ? "Suspend" : "Activate"}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              )}
            </table>
          </div>

          {filteredMembers.length === 0 &&
            (loading ? (
              <div className="py-16 flex flex-col items-center gap-3 text-sm text-ink-600">
                <Loader2 className="w-7 h-7 animate-spin text-accent-600" />
                Loading users…
              </div>
            ) : (
              <EmptyState
                icon={UserRoundSearch}
                title="No Users Found"
                description="Try adjusting your filters or add a new user."
                action={
                  <Button
                    onClick={() => setInviteModalOpen(true)}
                    leftIcon={<UserPlus className="w-[18px] h-[18px]" />}
                  >
                    Add User
                  </Button>
                }
              />
            ))}
        </div>
      </section>

      {/* Confirmation Action Dialog Modal */}
      <Modal
        isOpen={confirmAction !== null}
        onClose={() => !actionLoading && setConfirmAction(null)}
        title={
          confirmAction?.type === "status"
            ? confirmAction.nextStatus
              ? "Reactivate this user?"
              : "Suspend this user?"
            : confirmAction?.type === "unlock"
              ? "Unlock this account?"
              : "Turn off 2FA for this user?"
        }
      >
        {confirmAction && (
          <>
            <div className="space-y-4 text-sm text-ink-700">
              <p>
                <strong className="text-ink-900 font-semibold">
                  {confirmAction.user.first_name} {confirmAction.user.last_name}
                </strong>{" "}
                <span className="break-all">({confirmAction.user.email})</span>
              </p>

              {confirmAction.type === "status" && !confirmAction.nextStatus && (
                <p className="p-3.5 bg-red-50 text-red-900 rounded-xl">
                  They are signed out and cannot open any case until you reactivate them.
                </p>
              )}
              {confirmAction.type === "status" && confirmAction.nextStatus && (
                <p className="p-3.5 bg-emerald-50 text-emerald-900 rounded-xl">
                  They can sign in again with the same role.
                </p>
              )}
              {confirmAction.type === "unlock" && (
                <p className="p-3.5 bg-accent-50 text-ink-800 rounded-xl">
                  They can try to sign in again straight away.
                </p>
              )}
              {confirmAction.type === "reset_mfa" && (
                <p className="p-3.5 bg-amber-50 text-amber-950 rounded-xl">
                  They can sign in with only their password until they set up 2FA again.
                </p>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirmAction(null)} disabled={actionLoading}>
                Cancel
              </Button>
              <Button onClick={handleExecuteConfirmedAction} disabled={actionLoading}>
                {actionLoading ? "Working…" : "Confirm"}
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* Invite Personnel Modal */}
      <InviteUserModal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        onSuccess={() => {
          fetchRoster();
        }}
      />

      {/* Change Clearance Level Modal */}
      <ChangeRoleModal
        key={selectedMemberForRole?.id ?? "none"}
        isOpen={selectedMemberForRole !== null}
        member={selectedMemberForRole}
        currentUserId={user?.id || null}
        onClose={() => setSelectedMemberForRole(null)}
        onSuccess={() => {
          setSelectedMemberForRole(null);
          setActionNotice("The role was changed.");
          fetchRoster();
        }}
      />

      {/* Clearance Permission Matrix Modal */}
      <RolePermissionMatrixModal
        isOpen={matrixModalOpen}
        onClose={() => setMatrixModalOpen(false)}
      />
    </main>
  );
}
