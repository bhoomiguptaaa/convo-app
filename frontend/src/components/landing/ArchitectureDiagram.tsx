import React from "react";
import {
  Database,
  KeyRound,
  Lock,
  MessageSquare,
  Phone,
  Server,
  Shield,
  Sparkles,
  Webhook,
} from "lucide-react";
import { Badge } from "@/components/ui";

const CHANNELS = [
  {
    title: "Web Chat",
    detail: "Tenant-scoped UI & booking holds",
    icon: MessageSquare,
  },
  {
    title: "Voice IVR (Twilio)",
    detail: "7-stage deterministic call state",
    icon: Phone,
  },
  {
    title: "WhatsApp / SMS",
    detail: "Fail-closed webhook intake",
    icon: Webhook,
  },
  {
    title: "Custom GPT API",
    detail: "OpenAPI actions + X-API-Key",
    icon: Sparkles,
  },
] as const;

const CORE_BLOCKS = [
  {
    title: "ShopContext Tenant Isolation",
    detail: "Immutable slug/ID guard enforced by CI AST check",
  },
  {
    title: "Deterministic Booking State Machine",
    detail: "Shared slot logic across chat, voice & cab flows",
  },
  {
    title: "SELECT FOR UPDATE Locking",
    detail: "Row-level transaction locks around overlapping slots",
  },
  {
    title: "RAG Owner Assistant",
    detail: "Semantic search over bookings & voice transcripts",
  },
] as const;

const DATA_AUTH = [
  {
    title: "PostgreSQL 16",
    detail: "pgvector embeddings + btree_gist exclusions",
    icon: Database,
  },
  {
    title: "Clerk Core 3 RS256 JWKS",
    detail: "Single-flight JWKS cache + owner/manager RBAC",
    icon: Shield,
  },
  {
    title: "Stylist PIN HS256 JWT",
    detail: "bcrypt hashes + scoped exp & shop_id claims",
    icon: KeyRound,
  },
] as const;

function HorizontalConnector() {
  return (
    <div
      aria-hidden="true"
      className="hidden lg:flex items-center justify-center px-1"
    >
      <svg
        viewBox="0 0 48 24"
        className="w-10 h-6 text-indigo-400"
        fill="none"
      >
        <path
          d="M2 12h40m0 0-7-6m7 6-7 6"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function VerticalConnector() {
  return (
    <div
      aria-hidden="true"
      className="flex lg:hidden items-center justify-center py-2"
    >
      <svg
        viewBox="0 0 24 32"
        className="w-5 h-7 text-indigo-400"
        fill="none"
      >
        <path
          d="M12 2v24m0 0-5-5m5 5 5-5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function ArchitectureDiagram() {
  return (
    <div className="rounded-2xl bg-[#111726] border border-slate-800/90 p-5 sm:p-7">
      <div className="flex flex-col lg:grid lg:grid-cols-[1fr_auto_1.25fr_auto_1fr] lg:items-stretch gap-3">
        {/* Left Column: Channels */}
        <div className="rounded-xl bg-[#090d16]/70 border border-slate-800/90 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Channels
            </span>
            <Badge variant="neutral">Ingress</Badge>
          </div>
          <div className="space-y-2.5 flex-1">
            {CHANNELS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-lg bg-[#182034] border border-slate-700/80 px-3 py-2.5 flex items-start gap-2.5"
                >
                  <Icon
                    className="w-4 h-4 text-indigo-300 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-50">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <HorizontalConnector />
        <VerticalConnector />

        {/* Center Core: FastAPI Async Engine */}
        <div className="rounded-xl bg-[#182034] border border-indigo-500/40 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Server
                className="w-4 h-4 text-indigo-300 shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-50 truncate">
                FastAPI Async Engine
              </span>
            </div>
            <Badge variant="accent">Core</Badge>
          </div>
          <div className="space-y-2.5 flex-1">
            {CORE_BLOCKS.map((block) => (
              <div
                key={block.title}
                className="rounded-lg bg-[#111726] border border-slate-800/90 px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <Lock
                    className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-slate-50">
                    {block.title}
                  </p>
                </div>
                <p className="text-xs text-slate-300 mt-1 pl-5">
                  {block.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        <HorizontalConnector />
        <VerticalConnector />

        {/* Right Column: Data & Auth */}
        <div className="rounded-xl bg-[#090d16]/70 border border-slate-800/90 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Data &amp; Auth
            </span>
            <Badge variant="neutral">Persistence</Badge>
          </div>
          <div className="space-y-2.5 flex-1">
            {DATA_AUTH.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-lg bg-[#182034] border border-slate-700/80 px-3 py-2.5 flex items-start gap-2.5"
                >
                  <Icon
                    className="w-4 h-4 text-indigo-300 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-50">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ArchitectureDiagram;
