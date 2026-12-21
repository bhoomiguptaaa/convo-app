"use client";

import React, { useState } from "react";
import { HelpCircle, MessageSquare, Send, Sparkles, X } from "lucide-react";
import {
  Button,
  Input,
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui";
import type { OwnerMessage } from "@/lib/owner-types";

export type AssistantTab = "commands" | "ask";

const TAB_OPTIONS: readonly SegmentedOption<AssistantTab>[] = [
  {
    value: "commands",
    label: "Commands",
    icon: <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  {
    value: "ask",
    label: "Ask AI",
    icon: <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />,
  },
];

interface AiAssistantPanelProps {
  messages: OwnerMessage[];
  inputValue: string;
  onInputChange: (value: string) => void;
  onSendMessage: (text: string) => void;
  chatLoading: boolean;
  quickActions: readonly string[];
  suggestedChips?: readonly string[];
  onChipClick: (chip: string) => void;
  bottomRef?: React.RefObject<HTMLDivElement | null>;
  askContent: React.ReactNode;
  activeTab?: AssistantTab;
  onTabChange?: (tab: AssistantTab) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

function PanelBody({
  messages,
  inputValue,
  onInputChange,
  onSendMessage,
  chatLoading,
  quickActions,
  suggestedChips = [],
  onChipClick,
  bottomRef,
  askContent,
  activeTab: controlledTab,
  onTabChange,
  onCloseMobile,
}: AiAssistantPanelProps) {
  const [uncontrolledTab, setUncontrolledTab] = useState<AssistantTab>("commands");
  const activeTab = controlledTab ?? uncontrolledTab;
  const setTab = (tab: AssistantTab) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setUncontrolledTab(tab);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#111726] border-l border-slate-800/90">
      {/* Header */}
      <div className="p-4 border-b border-slate-800/90 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-50 truncate">
                AI Assistant
              </h2>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close AI assistant panel"
              className="xl:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-50 hover:bg-[#182034] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <SegmentedControl
          options={TAB_OPTIONS}
          value={activeTab}
          onChange={setTab}
          ariaLabel="AI assistant mode"
          size="sm"
          className="w-full justify-between"
        />
      </div>

      {/* Mode Content */}
      {activeTab === "commands" ? (
        <>
          <div
            role="log"
            aria-live="polite"
            aria-label="Owner assistant conversation"
            className="flex-1 overflow-y-auto p-4 space-y-3"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                  msg.role === "user"
                    ? "ml-auto bg-indigo-500 text-white rounded-br-sm"
                    : "bg-[#182034] border border-slate-700/80 text-slate-200 rounded-bl-sm"
                }`}
              >
                {msg.text}
              </div>
            ))}
            {chatLoading && (
              <div role="status" className="text-xs text-slate-400 flex items-center gap-2">
                <span className="spinner w-3.5 h-3.5" aria-hidden="true" />
                <span>Thinking...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick Actions + Composer */}
          <div className="p-4 border-t border-slate-800/90 space-y-3 bg-[#0e1422]">
            {suggestedChips.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-400">Suggested</p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onChipClick(chip)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25 text-xs transition-colors cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-400">Quick actions</p>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {quickActions.map((action) => (
                  <button
                    key={action}
                    type="button"
                    onClick={() => onChipClick(action)}
                    className="px-2.5 py-1 rounded-lg bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50 hover:border-slate-600 text-xs transition-colors cursor-pointer"
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSendMessage(inputValue);
              }}
              className="flex items-center gap-2 pt-1"
            >
              <div className="flex-1 min-w-0">
                <Input
                  value={inputValue}
                  onChange={(e) => onInputChange(e.target.value)}
                  placeholder="Type a shop command..."
                  aria-label="Owner command input"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={chatLoading || !inputValue.trim()}
                aria-label="Send command"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">{askContent}</div>
      )}
    </div>
  );
}

export function AiAssistantPanel(props: AiAssistantPanelProps) {
  return (
    <>
      {/* Fixed 352px Right Rail on xl */}
      <aside className="hidden xl:block w-[352px] shrink-0">
        <div className="sticky top-0 h-screen">
          <PanelBody {...props} onCloseMobile={undefined} />
        </div>
      </aside>

      {/* Slide-Over Drawer for < xl */}
      {props.mobileOpen && (
        <div className="fixed inset-0 z-50 xl:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={props.onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[360px] max-w-[92vw] h-full shadow-2xl">
            <PanelBody {...props} />
          </aside>
        </div>
      )}
    </>
  );
}

export default AiAssistantPanel;
