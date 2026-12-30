"use client";

import React, { useState, useRef } from "react";
import {
  MessageSquarePlus,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface SuggestedPromptsProps {
  onSelectPrompt: (prompt: string) => void;
  disabled?: boolean;
  className?: string;
  defaultCollapsed?: boolean;
  variant?: "tray" | "card";
}

export interface ForensicPrompt {
  id: string;
  category: string;
  shortLabel: string;
  text: string;
}

export const FORENSIC_PROMPTS: ForensicPrompt[] = [
  {
    id: "ledger",
    category: "Balances",
    shortLabel: "Do they add up?",
    text: "Do the running balances add up? If not, where is the error?",
  },
  {
    id: "typography",
    category: "Fonts",
    shortLabel: "Was any text changed?",
    text: "Were any font or alignment problems, or signs of an editing program, found?",
  },
  {
    id: "aml",
    category: "Names",
    shortLabel: "Any watch-list match?",
    text: "Was there any AML, NACTA or UN sanctions match for this account?",
  },
  {
    id: "urdu",
    category: "اردو خلاصہ",
    shortLabel: "مکمل خلاصہ",
    text: "اس دستاویز کی فارنزک رپورٹ کا تفصیلی خلاصہ اردو میں پیش کریں۔",
  },
];

export function SuggestedPrompts({
  onSelectPrompt,
  disabled = false,
  className = "",
  defaultCollapsed = false,
  variant = "tray",
}: SuggestedPromptsProps) {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: "left" | "right") => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({
        left: direction === "left" ? -200 : 200,
        behavior: "smooth",
      });
    }
  };

  // Minimized state: single sleek line taking virtually no vertical space
  if (isCollapsed) {
    return (
      <div
        className={cn(
          "font-sans text-xs flex items-center justify-between py-0.5",
          className
        )}
      >
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className="flex items-center gap-1.5 text-ink-600 hover:text-ink-900 transition-colors cursor-pointer select-none"
          title="Show the suggested questions"
        >
          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
          <span className="font-bold text-[11px]">
            Suggested questions ({FORENSIC_PROMPTS.length})
          </span>
          <ChevronUp className="w-3 h-3 text-ink-400" />
        </button>

        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className="text-[11px] font-semibold text-ink-500 hover:text-ink-900 underline cursor-pointer"
        >
          Show
        </button>
      </div>
    );
  }

  // Expanded state: compact single-row horizontal pill strip
  return (
    <div className={cn("font-sans text-xs", className)}>
      {/* Header bar with controls */}
      <div className="flex items-center justify-between gap-2 text-ink-600 mb-1.5 select-none">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
          <span className="font-bold text-[11px] text-ink-800">
            Suggested questions
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Scroll navigation arrows */}
          <button
            type="button"
            onClick={() => scroll("left")}
            className="p-1 hover:bg-paper-2 border border-rule text-ink-600 hover:text-ink-900 transition-colors cursor-pointer rounded-lg"
            title="Scroll left"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => scroll("right")}
            className="p-1 hover:bg-paper-2 border border-rule text-ink-600 hover:text-ink-900 transition-colors cursor-pointer rounded-lg"
            title="Scroll right"
          >
            <ChevronRight className="w-3 h-3" />
          </button>

          {/* Minimize button */}
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className="flex items-center gap-1 px-1.5 py-0.5 hover:bg-paper-2 border border-rule text-ink-700 hover:text-ink-900 font-bold text-[11px] transition-colors cursor-pointer ml-1 rounded-md"
            title="Hide the suggested questions"
          >
            <span>Hide</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Low-profile horizontal scrollable pill strip */}
      <div
        ref={scrollRef}
        className={cn(
          "flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5",
          variant === "card" && "flex-wrap"
        )}
      >
        {FORENSIC_PROMPTS.map((prompt) => (
          <button
            key={prompt.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectPrompt(prompt.text)}
            title={prompt.text}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-paper-0 hover:bg-paper-2 border border-rule hover:border-accent-400 text-ink-800 text-[11px] font-sans transition-all whitespace-nowrap shrink-0 group disabled:opacity-50 cursor-pointer shadow-xs select-none rounded-lg"
          >
            <MessageSquarePlus className="w-3 h-3 text-amber-600 group-hover:text-ink-900 transition-colors shrink-0" />
            <span className={cn("font-bold text-ink-900 text-[11px]", prompt.id === "urdu" && "urdu-label")}>
              {prompt.category}:
            </span>
            <span className={cn("text-ink-700 group-hover:text-ink-900 text-[11px]", prompt.id === "urdu" && "urdu-label")}>
              {prompt.shortLabel}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
