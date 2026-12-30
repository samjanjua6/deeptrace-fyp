"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Masthead } from "@/components/editorial/Masthead";
import { HairlineRule } from "@/components/editorial/HairlineRule";
import {
  createInvestigation,
  uploadDocument,
  triggerPipeline,
} from "@/lib/api/client";
import { Upload, ShieldCheck, FileText, CheckCircle2 } from "lucide-react";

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

  const computeSHA256 = async (f: File): Promise<string> => {
    const buffer = await f.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  };

  const handleFileChange = async (selectedFile: File) => {
    setFile(selectedFile);
    setError(null);
    try {
      const hash = await computeSHA256(selectedFile);
      setSha256(hash);
    } catch {
      setSha256("not available");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please choose a bank statement first.");
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      setStep("Step 1 of 4: opening the case…");
      const inv = await createInvestigation({
        title: title.trim() || "Bank statement check",
        notes: "Uploaded in the web app",
      });

      setStep("Step 2 of 4: uploading the statement…");
      const doc = await uploadDocument(inv.id, file, "BANK_STATEMENT");

      setStep("Step 3 of 4: starting the checks…");
      await triggerPipeline(inv.id, doc.id);

      setStep("Step 4 of 4: opening the case…");
      setTimeout(() => {
        router.push(`/investigations/${inv.id}`);
      }, 800);
    } catch (err: any) {
      console.error("Intake failed:", err);
      setIsProcessing(false);
      setError(
        err.message ||
          "The statement could not be uploaded. Check that the server is running, then try again."
      );
    }
  };

  return (
    <div className="min-h-screen app-canvas text-ink-900 flex flex-col font-sans">
      <Masthead />

      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-8 md:py-10">
        <h1 className="font-serif text-4xl md:text-5xl tracking-tight text-ink-900 mt-1 mb-3">
          Check a bank statement
        </h1>

        <p className="text-sm md:text-base text-ink-700 leading-relaxed max-w-2xl">
          Upload a statement and DeepTrace looks for signs that it was changed. A PDF from the bank
          works best. The balances often cannot be read from a scan or a photo.
        </p>

        <HairlineRule className="my-8" />

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Case Title Input */}
          <div>
            <label htmlFor="new-case-title" className="block text-sm font-semibold text-ink-800 mb-2">
              Case title
            </label>
            <input
              id="new-case-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-paper-1 border border-rule px-4 py-3 text-sm text-ink-900 font-serif focus:outline-none focus:border-accent-500 rounded-lg"
            />
          </div>

          {/* Drag & Drop Custody Area */}
          <div>
            <label htmlFor="file-input" className="block text-sm font-semibold text-ink-800 mb-2">
              Statement (PDF, PNG or JPEG)
            </label>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className={`border border-dashed p-10 text-center transition-all bg-paper-1/60 ${
                file
                  ? "border-forensic-green/60 bg-forensic-green/5"
                  : "border-rule hover:border-accent-400 cursor-pointer"
              } rounded-lg`}
            >
              <input
                type="file"
                id="file-input"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) =>
                  e.target.files?.[0] && handleFileChange(e.target.files[0])
                }
                className="hidden"
              />

              {file ? (
                <div className="space-y-2 font-mono text-xs">
                  <CheckCircle2 className="w-8 h-8 text-forensic-green mx-auto" />
                  <div className="font-bold text-ink-900 text-sm">
                    {file.name} ({(file.size / 1024).toFixed(1)} KB)
                  </div>
                  <div className="text-[11px] text-ink-500 break-all max-w-lg mx-auto bg-paper-0 p-2 border border-rule rounded-lg">
                    File fingerprint (SHA-256):{" "}
                    <span className="text-ink-900 font-semibold">{sha256}</span>
                  </div>
                  <label
                    htmlFor="file-input"
                    className="inline-block mt-2 text-ink-500 hover:text-ink-900 underline cursor-pointer text-[11px]"
                  >
                    Choose another file
                  </label>
                </div>
              ) : (
                <label htmlFor="file-input" className="cursor-pointer block">
                  <Upload className="w-8 h-8 text-ink-500 mx-auto mb-3" />
                  <span className="font-serif text-lg text-ink-900 block mb-1">
                    Drop the statement here
                  </span>
                  <span className="font-mono text-xs text-ink-500 block mb-3">
                    or click to choose a file, up to 50 MB
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Forensic Protocol Checklist */}
          <div className="bg-paper-1 border border-rule p-4 font-mono text-xs grid grid-cols-1 md:grid-cols-3 gap-4 rounded-lg">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-ink-900 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-ink-900 block">
                  File fingerprint
                </span>
                <span className="text-[11px] text-ink-500">
                  Saved on upload, so later changes can be noticed.
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 text-ink-900 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-ink-900 block">
                  Fonts and pictures
                </span>
                <span className="text-[11px] text-ink-500">
                  Looks for edited text and pasted areas.
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-ink-900 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-ink-900 block">
                  Numbers and file history
                </span>
                <span className="text-[11px] text-ink-500">
                  Checks the balances, the IBAN and how the file was saved.
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="bg-forensic-red/10 border border-forensic-red/40 p-4 font-mono text-xs text-forensic-red flex items-start gap-3 rounded-lg">
              <div className="w-2.5 h-2.5 rounded-full bg-forensic-red mt-0.5 flex-shrink-0" />
              <div className="space-y-1">
                <span className="font-semibold block text-forensic-red text-xs">
                  {error.includes("strictly accepts and analyzes Bank Statements")
                    ? "This does not look like a bank statement"
                    : "Upload failed"}
                </span>
                <p className="text-ink-800 font-sans text-xs leading-relaxed">
                  {error}
                </p>
              </div>
            </div>
          )}

          {isProcessing && (
            <div className="bg-paper-1 border border-rule p-4 font-mono text-xs rounded-lg">
              <div className="flex items-center gap-2 font-semibold text-ink-900 mb-1">
                <div className="w-2 h-2 rounded-full bg-forensic-red animate-ping" />
                <span>Working…</span>
              </div>
              <p className="text-ink-700">{step}</p>
            </div>
          )}

          {/* Submit Button */}
          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={isProcessing || !file}
              className="px-8 py-3 bg-accent-600 hover:bg-accent-700 text-paper-0 text-sm font-semibold transition-colors disabled:opacity-40 rounded-lg"
            >
              {isProcessing ? "Working…" : "Check statement"}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
