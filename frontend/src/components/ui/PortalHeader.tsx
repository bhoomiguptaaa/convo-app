import React from "react";
import Link from "next/link";
import { Badge } from "./badge";

export interface PortalNavLink {
  href: string;
  label: string;
}

interface PortalHeaderProps {
  brandHref?: string;
  subtitle?: string;
  badge?: string;
  navLinks?: readonly PortalNavLink[];
  rightSlot?: React.ReactNode;
  maxWidthClassName?: string;
}

export function ConvoBrandMark() {
  return (
    <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center shadow-sm shadow-indigo-500/30 shrink-0">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="w-5 h-5 text-white"
        aria-hidden="true"
      >
        <path
          d="M7 8.5C7 6.567 8.567 5 10.5 5h6C18.433 5 20 6.567 20 8.5v4c0 1.933-1.567 3.5-3.5 3.5H12l-3.5 3v-3H7.5C5.567 16 4 14.433 4 12.5v-1C4 9.843 5.343 8.5 7 8.5Z"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <circle cx="11" cy="10.5" r="1" fill="currentColor" />
        <circle cx="15" cy="10.5" r="1" fill="currentColor" />
      </svg>
    </div>
  );
}

export function PortalHeader({
  brandHref = "/",
  subtitle,
  badge,
  navLinks = [],
  rightSlot,
  maxWidthClassName = "max-w-6xl",
}: PortalHeaderProps) {
  return (
    <header className="sticky top-0 z-40 bg-[#090d16]/90 backdrop-blur-xl border-b border-slate-800/90">
      <div
        className={`${maxWidthClassName} mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={brandHref}
            className="flex items-center gap-3 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-xl"
          >
            <ConvoBrandMark />
            <div className="min-w-0">
              <span className="block text-base font-semibold tracking-tight text-slate-50 leading-none">
                Convo
              </span>
              {subtitle && (
                <span className="block text-xs text-slate-400 mt-1 truncate">
                  {subtitle}
                </span>
              )}
            </div>
          </Link>
          {badge && (
            <Badge variant="accent" className="hidden sm:inline-flex">
              {badge}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          {navLinks.length > 0 && (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1"
            >
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-300 hover:text-slate-50 hover:bg-[#182034]/70 transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
          {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
        </div>
      </div>
    </header>
  );
}

export default PortalHeader;
