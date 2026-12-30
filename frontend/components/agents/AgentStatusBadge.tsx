"use client";

import React from "react";

/** Says where the answers come from: answer_query on the server uses fixed rules, never a model. */
export function AgentStatusBadge() {
  return (
    <p className="text-xs text-ink-600">
      Answers are put together by fixed rules from the findings, not written by AI.
    </p>
  );
}
