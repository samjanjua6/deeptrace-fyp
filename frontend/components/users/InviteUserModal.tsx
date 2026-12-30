"use client";

import React, { useState } from "react";
import { AlertCircle, Check, Copy, Lock, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { inviteOrgUser } from "@/lib/api/client";
import { InviteUserResponse, OrgUserRole } from "@/lib/types/forensics";
import { errorMessage } from "@/lib/api/wire";

interface InviteUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const LABEL = "block text-sm font-semibold text-ink-800 mb-1.5";
export function InviteUserModal({ isOpen, onClose, onSuccess }: InviteUserModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgUserRole>("ANALYST");
  const [tempPassword, setTempPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Result state after successful invitation
  const [inviteResult, setInviteResult] = useState<InviteUserResponse | null>(null);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);

  if (!isOpen) return null;


  const generateSecurePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
    // Values past the last full round of characters are skipped, so each one is equally likely
    const limit = 256 - (256 % chars.length);
    let pwd = "DT-";
    while (pwd.length < 15) {
      const [value] = crypto.getRandomValues(new Uint8Array(1));
      if (value < limit) pwd += chars.charAt(value % chars.length);
    }
    setTempPassword(pwd);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await inviteOrgUser({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim().toLowerCase(),
        role,
        temp_password: tempPassword.trim() || undefined,
      });
      setInviteResult(res);
      onSuccess();
    } catch (err) {
      setError(errorMessage(err, "Failed to onboard analyst. Please verify inputs."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMemo = async () => {
    if (!inviteResult) return;
    try {
      await navigator.clipboard.writeText(inviteResult.dispatch_memo);
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = inviteResult.dispatch_memo;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    }
  };

  const handleCopyPassword = async () => {
    if (!inviteResult) return;
    try {
      await navigator.clipboard.writeText(inviteResult.temp_password);
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = inviteResult.temp_password;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    }
  };

  const handleClose = () => {
    setFirstName("");
    setLastName("");
    setEmail("");
    setRole("ANALYST");
    setTempPassword("");
    setInviteResult(null);
    setError(null);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !loading && handleClose()}
      title={inviteResult ? "User Added" : "Add a User"}
      maxWidth="2xl"
    >
      {error && (
        <div role="alert" className="mb-5 p-3.5 bg-red-50 text-red-900 text-sm flex items-center gap-2.5 rounded-xl">
          <AlertCircle className="w-5 h-5 shrink-0 text-red-700" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {!inviteResult ? (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="invite-first-name" className={LABEL}>
                First name <span className="text-red-600">*</span>
              </label>
              <Input
                id="invite-first-name"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="e.g. Tariq"
              />
            </div>
            <div>
              <label htmlFor="invite-last-name" className={LABEL}>
                Last name <span className="text-red-600">*</span>
              </label>
              <Input
                id="invite-last-name"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="e.g. Mahmood"
              />
            </div>
          </div>

          <div>
            <label htmlFor="invite-email" className={LABEL}>
              Email <span className="text-red-600">*</span>
            </label>
            <Input
              id="invite-email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="analyst@meezanbank.com"
            />
            <p className="mt-1.5 text-xs text-ink-500">They sign in with this address.</p>
          </div>

          <div>
            <label htmlFor="invite-role" className={LABEL}>
              Role <span className="text-red-600">*</span>
            </label>
            <Select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as OrgUserRole)}>
              <option value="ANALYST">Analyst: checks documents</option>
              <option value="VIEWER">Viewer: meant for reading only</option>
              <option value="ADMIN">Admin: also manages users</option>
            </Select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="invite-temp-password" className={LABEL}>
                Temporary password (optional)
              </label>
              <button
                type="button"
                onClick={generateSecurePassword}
                className="mb-1.5 text-sm font-medium text-accent-600 hover:text-accent-800 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Make one for me
              </button>
            </div>
            <Input
              id="invite-temp-password"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="Leave empty to get one automatically"
            />
            <p className="mt-1.5 text-xs text-ink-500">
              If you leave this empty, a random 14-character password is made.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <Button variant="secondary" onClick={handleClose} disabled={loading} type="button">
              Cancel
            </Button>
            <Button type="submit" disabled={loading} leftIcon={<UserPlus className="w-[18px] h-[18px]" />}>
              {loading ? "Adding…" : "Add User"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="p-3.5 bg-emerald-50 text-emerald-950 flex items-center gap-2.5 rounded-xl">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
            <span className="min-w-0 break-words flex-1">
              <strong className="font-semibold">
                {inviteResult.user.first_name} {inviteResult.user.last_name}
              </strong>{" "}
              ({inviteResult.user.email}) can now sign in.
            </span>
            <span className="px-2.5 py-1 bg-emerald-700 text-white text-xs font-semibold rounded-full capitalize">
              {inviteResult.user.role.toLowerCase()}
            </span>
          </div>

          <div>
            <span className={LABEL}>Temporary password</span>
            <div className="flex items-center justify-between gap-3 bg-paper-1 border border-rule pl-3.5 pr-1.5 py-1.5 rounded-xl">
              <span className="font-mono font-semibold text-ink-900 select-all break-all">
                {inviteResult.temp_password}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyPassword}
                leftIcon={
                  copiedPassword ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />
                }
              >
                {copiedPassword ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div>
            <span className={LABEL}>Sign-in address</span>
            <div className="bg-paper-1 border border-rule px-3.5 py-2.5 text-ink-800 select-all break-all rounded-xl">
              {inviteResult.login_url}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-sm font-semibold text-ink-800">Message to send</span>
              <Button
                size="sm"
                onClick={handleCopyMemo}
                leftIcon={copiedMemo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              >
                {copiedMemo ? "Copied" : "Copy Message"}
              </Button>
            </div>
            <pre className="p-3.5 bg-paper-1 border border-rule text-xs text-ink-800 whitespace-pre-wrap font-mono select-all overflow-x-auto rounded-xl">
              {inviteResult.dispatch_memo}
            </pre>
          </div>

          <div className="p-3.5 bg-amber-50 text-amber-950 flex items-start gap-2.5 rounded-xl">
            <Lock className="w-4 h-4 shrink-0 text-amber-800 mt-0.5" />
            <span>
              <strong className="font-semibold">Send this privately.</strong> The temporary password is not shown again.
            </span>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleClose}>Done</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
