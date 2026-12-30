import React from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}

export function SearchInput({ value, onChange, placeholder, className }: SearchInputProps) {
  return (
    <div className={cn("relative w-full sm:w-80", className)}>
      <Search
        className="w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-600 pointer-events-none"
        aria-hidden="true"
      />
      <input
        type="text"
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`${placeholder}…`}
        className="w-full h-11 pl-10 pr-10 bg-paper-0 border border-rule-dark rounded-xl text-sm text-ink-900 placeholder:text-ink-500 focus:outline-none focus:border-accent-500 focus:ring-4 focus:ring-accent-100 transition-shadow"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-ink-500 hover:text-ink-900 hover:bg-accent-50 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
