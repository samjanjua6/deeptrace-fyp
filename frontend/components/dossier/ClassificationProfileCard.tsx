"use client";

import React from "react";
import { DocumentClassification } from "@/lib/types/forensics";

interface ClassificationProfileCardProps {
  classifier?: DocumentClassification;
  documentType: string;
}

/** What kind of document the upload was recognised as. */
export function ClassificationProfileCard({
  classifier,
  documentType,
}: ClassificationProfileCardProps) {
  if (!classifier) return null;
  const primaryDoc = classifier.documents?.[0];
  const type = (primaryDoc?.subtype || documentType || "").replace(/_/g, " ").toLowerCase();

  return (
    <p className="text-xs text-ink-700 leading-relaxed">
      Recognised as: <strong className="text-ink-900">{type || "unknown"}</strong>
      {typeof primaryDoc?.confidence === "number"
        ? ` (${Math.round(primaryDoc.confidence * 100)}% sure)`
        : ""}
    </p>
  );
}
