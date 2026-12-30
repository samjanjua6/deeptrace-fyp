"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  BankMismatchError,
  createInvestigation,
  uploadDocument,
  triggerPipeline,
} from "@/lib/api/client";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  FilePlus2,
  Fingerprint,
  Loader2,
  ScanEye,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";
import { errorMessage } from "@/lib/api/wire";

const CHECKS: { title: string; text: string; icon: LucideIcon; color: string }[] = [
  {
    title: "File fingerprint",
    text: "Saved on upload, so later changes can be noticed.",
    icon: Fingerprint,
    color: "bg-accent-100 text-accent-600",
  },
  {
    title: "Fonts and pictures",
    text: "Looks for edited text and pasted areas.",
    icon: ScanEye,
    color: "bg-blue-100 text-blue-700",
  },
  {
    title: "Numbers and file history",
    text: "Checks the balances, the IBAN and how the file was saved.",
    icon: Calculator,
    color: "bg-emerald-100 text-emerald-700",
  },
];

export default function NewCaseIntakePage() {
  const router = useRouter();
  const [title, setTitle] = useState<string>(
    "Bank statement check"
  );
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [step, setStep] = useState<string>("");
  const [sha256, setSha256] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<boolean>(false);
  // Set when the statement belongs to another bank and the user has to decide
  const [bankWarning, setBankWarning] = useState<string | null>(null);
  // The case opened for the last upload that did not go through, used again for the next one
  const [openCase, setOpenCase] = useState<{ id: string; title: string } | null>(null);

  const computeSHA256 = async (f: File): Promise<string> => {
    const buffer = await f.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  };

  const handleFileChange = async (selectedFile: File) => {
    setFile(selectedFile);
    setError(null);
    setBankWarning(null);
    try {
      const hash = await computeSHA256(selectedFile);
      setSha256(hash);
    } catch {
      setSha256("not available");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const checkStatement = async (allowOtherBank: boolean) => {
    if (!file) {
      setError("Please choose a bank statement first.");
      return;
    }

    setIsProcessing(true);
    setError(null);
    setBankWarning(null);

    try {
      setStep("Step 1 of 4: opening the case…");
      const caseTitle = title.trim() || "Bank statement check";
      const inv =
        openCase?.title === caseTitle
          ? openCase
          : await createInvestigation({ title: caseTitle, notes: "Uploaded in the web app" });
      setOpenCase({ id: inv.id, title: caseTitle });

      setStep("Step 2 of 4: uploading the statement…");
      const doc = await uploadDocument(inv.id, file, "BANK_STATEMENT", allowOtherBank);
      setOpenCase(null);

      setStep("Step 3 of 4: starting the checks…");
      await triggerPipeline(inv.id, doc.id);

      setStep("Step 4 of 4: opening the case…");
      setTimeout(() => {
        router.push(`/investigations/${inv.id}`);
      }, 800);
    } catch (err) {
      setIsProcessing(false);
      if (err instanceof BankMismatchError) {
        setBankWarning(err.message);
        return;
      }
      console.error("Intake failed:", err);
      setError(errorMessage(err, "The statement could not be uploaded. Check that the server is running, then try again."));
    }
  };

  return (
    <main className="flex-1 w-full max-w-[90rem] mx-auto px-4 sm:px-8 py-7 space-y-7">
      <PageHeader
        title="Check a Bank Statement"
        icon={FilePlus2}
        crumbs={[{ label: "Cases", href: "/investigations" }, { label: "New Case" }]}
        description="Upload a statement and DeepTrace looks for signs that it was changed. A PDF from the bank works best. The balances often cannot be read from a scan or a photo."
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            checkStatement(false);
          }}
          className="bg-paper-0 border border-rule rounded-2xl shadow-sm p-5 sm:p-7 space-y-6"
        >
          <div>
            <label htmlFor="new-case-title" className="block text-sm font-semibold text-ink-800 mb-2">
              Case title
            </label>
            <Input
              id="new-case-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="file-input" className="block text-sm font-semibold text-ink-800 mb-2">
              Statement (PDF, PNG or JPEG)
            </label>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl text-center transition-colors focus-within:ring-4 focus-within:ring-accent-100 ${
                dragging
                  ? "border-accent-500 bg-accent-100/60"
                  : file
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-accent-200 bg-paper-1 hover:border-accent-400 hover:bg-accent-50"
              }`}
            >
              <input
                type="file"
                id="file-input"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => e.target.files?.[0] && handleFileChange(e.target.files[0])}
                className="sr-only"
              />

              {file ? (
                <div className="px-6 py-10">
                  <span className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </span>
                  <div className="mt-4 text-base font-semibold text-ink-900 break-words">
                    {file.name} <span className="font-normal text-ink-600">({(file.size / 1024).toFixed(1)} KB)</span>
                  </div>
                  <div className="mt-3 text-xs text-ink-600 max-w-xl mx-auto bg-paper-0 px-3 py-2 border border-rule rounded-lg">
                    File fingerprint (SHA-256): <span className="font-mono text-ink-900 break-all">{sha256}</span>
                  </div>
                  <label
                    htmlFor="file-input"
                    className="inline-block mt-4 text-sm font-medium text-accent-600 hover:text-accent-800 hover:underline underline-offset-2 cursor-pointer"
                  >
                    Choose another file
                  </label>
                </div>
              ) : (
                <label htmlFor="file-input" className="cursor-pointer block px-6 py-12">
                  <span className="w-16 h-16 rounded-full bg-accent-100 text-accent-600 flex items-center justify-center mx-auto">
                    <UploadCloud className="w-7 h-7" />
                  </span>
                  <span className="mt-4 text-base font-semibold text-ink-900 block">Drop the statement here</span>
                  <span className="mt-1 text-sm text-ink-600 block">or click to choose a file, up to 50 MB</span>
                </label>
              )}
            </div>
          </div>

          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 p-4 flex items-start gap-3 rounded-xl">
              <AlertTriangle className="w-5 h-5 text-forensic-red shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold block text-forensic-red text-sm">
                  {error.includes("strictly accepts and analyzes Bank Statements")
                    ? "This does not look like a bank statement"
                    : "Upload failed"}
                </span>
                <p className="mt-0.5 text-ink-800 text-sm leading-relaxed break-words">{error}</p>
              </div>
            </div>
          )}

          {bankWarning && (
            <div role="alert" className="bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 rounded-xl">
              <AlertTriangle className="w-5 h-5 text-forensic-amber shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold block text-amber-950 text-sm">This statement is from another bank</span>
                <p className="mt-0.5 text-ink-800 text-sm leading-relaxed break-words">
                  {bankWarning} Choose another file, or check this one anyway.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <label htmlFor="file-input" className={buttonClass({ variant: "secondary", size: "sm" })}>
                    Choose Another File
                  </label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => checkStatement(true)}>
                    Check It Anyway
                  </Button>
                </div>
              </div>
            </div>
          )}

          {isProcessing && (
            <div role="status" className="bg-accent-50 border border-accent-200 p-4 rounded-xl flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-accent-600 shrink-0" />
              <span className="text-sm text-ink-900">{step}</span>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="lg" disabled={isProcessing || !file || bankWarning !== null} className="w-full sm:w-auto px-8">
              {isProcessing ? "Working…" : "Check Statement"}
            </Button>
          </div>
        </form>

        <section className="bg-paper-0 border border-rule rounded-2xl shadow-sm p-5 sm:p-6">
          <h2 className="font-serif text-2xl text-ink-900 tracking-tight">What Is Checked</h2>
          <ul className="mt-4 space-y-5">
            {CHECKS.map(({ title: name, text, icon: Icon, color }) => (
              <li key={name} className="flex items-start gap-3.5">
                <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${color}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-ink-900">{name}</div>
                  <p className="mt-0.5 text-sm text-ink-600 leading-relaxed">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
