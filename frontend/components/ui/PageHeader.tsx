import React from "react";
import Link from "next/link";
import { ChevronRight, Home, type LucideIcon } from "lucide-react";

export interface Crumb {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  icon: LucideIcon;
  /** The way to this page, after "Workspace" */
  crumbs?: Crumb[];
  /** Buttons on the right */
  actions?: React.ReactNode;
}

/** The top of a page: where you are, the title and the main buttons. */
export function PageHeader({ title, description, icon: Icon, crumbs, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-x-8 gap-y-5">
      <div className="min-w-0">
        {crumbs && (
          <nav aria-label="Breadcrumb" className="mb-3">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-600">
              <li>
                <Link href="/dashboard" className="inline-flex items-center gap-2 hover:text-accent-700 transition-colors">
                  <Home className="w-4 h-4" aria-hidden="true" />
                  Workspace
                </Link>
              </li>
              {crumbs.map((crumb, i) => (
                <li key={crumb.label} className="inline-flex items-center gap-2">
                  <ChevronRight className="w-3.5 h-3.5 text-ink-400" aria-hidden="true" />
                  {crumb.href ? (
                    <Link href={crumb.href} className="hover:text-accent-700 transition-colors">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      aria-current={i === crumbs.length - 1 ? "page" : undefined}
                      className={i === crumbs.length - 1 ? "text-ink-900 font-medium" : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="flex items-center gap-3.5">
          <Icon className="w-9 h-9 text-accent-600 shrink-0 hidden sm:block" strokeWidth={1.75} aria-hidden="true" />
          <h1 className="font-serif text-4xl md:text-[2.75rem] leading-tight tracking-tight text-ink-900 text-balance">
            {title}
          </h1>
        </div>
        {description && (
          <p className="mt-2 text-base text-ink-600 max-w-2xl leading-relaxed">{description}</p>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>}
    </div>
  );
}
