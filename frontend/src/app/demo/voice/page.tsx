import Link from "next/link";
import { ArrowLeft, LayoutDashboard, MessageSquare } from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import { VoiceIvrSimulator } from "@/components/landing";
import { Badge, LinkButton, PortalHeader } from "@/components/ui";

export default function DemoVoicePage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <BackendWakeupBanner />

      <PortalHeader
        subtitle="Voice IVR FSM Simulator"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton href="/demo/owner" variant="secondary" size="sm">
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Owner Demo</span>
            </LinkButton>
            <LinkButton href="/s/atelier-studio/chat" variant="primary" size="sm">
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guest Chat</span>
            </LinkButton>
          </div>
        }
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to overview</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">Browser-Playable Demo</Badge>
              <Badge variant="neutral">Atelier Hair Studio · America/New_York</Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
              Twilio Voice IVR 7-Stage State Machine
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-3xl">
              Step through how Convo processes noisy phone speech deterministically without per-turn LLM calls — matching services, ranking openings, locking the stylist row, and emitting an async post-call summary + RFC 5545 calendar invite.
            </p>
          </div>
        </div>

        <VoiceIvrSimulator />
      </main>
    </div>
  );
}
