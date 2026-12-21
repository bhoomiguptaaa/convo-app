"use client";

import React from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  DollarSign,
  Gift,
  Pause,
  Percent,
  Play,
  X,
} from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import type { OwnerService, PromoDraft } from "@/lib/owner-types";
import { DAY_OPTIONS, PROMO_DISCOUNTS, PROMO_TYPES } from "@/lib/owner-types";

interface PromoWizardProps {
  open: boolean;
  step: number;
  error: string;
  saving: boolean;
  draft: PromoDraft;
  services: OwnerService[];
  onClose: () => void;
  onNext: () => void;
  onBack: () => void;
  onCreate: () => void;
  onUpdateDraft: (updates: Partial<PromoDraft>) => void;
}

export function PromoWizard({
  open,
  step,
  error,
  saving,
  draft,
  services,
  onClose,
  onNext,
  onBack,
  onCreate,
  onUpdateDraft,
}: PromoWizardProps) {
  if (!open) return null;
  const safeServices = Array.isArray(services) ? services : [];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overlay px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promo-wizard-title"
        className="w-full max-w-2xl bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3
              id="promo-wizard-title"
              className="text-lg font-semibold text-slate-50 flex items-center gap-2"
            >
              <Gift className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Add promotion
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Guided setup with structured options.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close promotion wizard"
            className="p-2 rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="mt-6 space-y-4">
          {step === 0 && (
            <div>
              <p className="text-sm font-medium text-slate-50 mb-3">
                Promotion type
              </p>
              <div className="flex flex-wrap gap-2">
                {PROMO_TYPES.map((option) => {
                  const selected = draft.type === option.value;
                  return (
                    <button
                      type="button"
                      key={option.value}
                      onClick={() => onUpdateDraft({ type: option.value })}
                      className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        selected
                          ? "bg-indigo-500 text-white"
                          : "bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50 hover:border-slate-600"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <p className="text-sm font-medium text-slate-50 mb-3">
                Promotion copy
              </p>
              <div className="flex gap-2 mb-4">
                {(["ai", "custom"] as const).map((mode) => {
                  const selected = draft.copy_mode === mode;
                  return (
                    <button
                      type="button"
                      key={mode}
                      onClick={() => onUpdateDraft({ copy_mode: mode })}
                      className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        selected
                          ? "bg-indigo-500 text-white"
                          : "bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50"
                      }`}
                    >
                      {mode === "ai" ? "AI generated" : "Write my own"}
                    </button>
                  );
                })}
              </div>
              {draft.copy_mode === "custom" && (
                <Textarea
                  value={draft.custom_copy}
                  onChange={(e) => onUpdateDraft({ custom_copy: e.target.value })}
                  rows={3}
                  placeholder="Enter the exact promotional line (placeholders like {service_name} are ok)."
                />
              )}
            </div>
          )}

          {step === 2 && (
            <div>
              <p className="text-sm font-medium text-slate-50 mb-3">
                Discount details
              </p>
              <div className="flex flex-wrap gap-2 mb-4">
                {PROMO_DISCOUNTS.map((option) => {
                  const selected = draft.discount_type === option.value;
                  return (
                    <button
                      type="button"
                      key={option.value}
                      onClick={() =>
                        onUpdateDraft({ discount_type: option.value })
                      }
                      className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                        selected
                          ? "bg-indigo-500 text-white"
                          : "bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50"
                      }`}
                    >
                      {option.value === "PERCENT" ? (
                        <Percent className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <DollarSign className="w-4 h-4" aria-hidden="true" />
                      )}
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {draft.discount_type &&
                ["PERCENT", "FIXED"].includes(draft.discount_type) && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Input
                        type="number"
                        value={draft.discount_value}
                        onChange={(e) =>
                          onUpdateDraft({ discount_value: e.target.value })
                        }
                        placeholder={
                          draft.discount_type === "PERCENT"
                            ? "Percent"
                            : "Amount in USD"
                        }
                        min={0}
                      />
                    </div>
                    <span className="text-xs text-slate-300">
                      {draft.discount_type === "PERCENT" ? "%" : "USD"}
                    </span>
                  </div>
                )}
              {draft.discount_type &&
                ["FREE_ADDON", "BUNDLE"].includes(draft.discount_type) && (
                  <Input
                    type="text"
                    value={draft.perk_description}
                    onChange={(e) =>
                      onUpdateDraft({ perk_description: e.target.value })
                    }
                    placeholder="Optional perk description (e.g., free beard trim)"
                  />
                )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {draft.type === "SERVICE_COMBO_PROMO" && (
                <div>
                  <p className="text-sm font-medium text-slate-50 mb-2">
                    Service selection
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={draft.service_id ?? ""}
                      onChange={(e) =>
                        onUpdateDraft({
                          service_id: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full h-10 rounded-xl bg-[#182034] border border-slate-700/80 px-3.5 text-sm text-slate-50 focus:outline-none focus:border-indigo-400"
                    >
                      <option value="">Primary service</option>
                      {safeServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={draft.combo_secondary_service_id ?? ""}
                      onChange={(e) =>
                        onUpdateDraft({
                          combo_secondary_service_id: e.target.value
                            ? Number(e.target.value)
                            : null,
                        })
                      }
                      className="w-full h-10 rounded-xl bg-[#182034] border border-slate-700/80 px-3.5 text-sm text-slate-50 focus:outline-none focus:border-indigo-400"
                    >
                      <option value="">Secondary service</option>
                      {safeServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {safeServices.length === 0 && (
                    <p className="text-xs text-rose-300 mt-2 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Add a service before creating a combo promotion.
                    </p>
                  )}
                </div>
              )}

              {draft.type === "SEASONAL_PROMO" && (
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Start date"
                    type="date"
                    value={draft.start_at}
                    onChange={(e) =>
                      onUpdateDraft({ start_at: e.target.value })
                    }
                  />
                  <Input
                    label="End date"
                    type="date"
                    value={draft.end_at}
                    onChange={(e) => onUpdateDraft({ end_at: e.target.value })}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Minimum spend (USD)"
                  type="number"
                  value={draft.min_spend}
                  onChange={(e) =>
                    onUpdateDraft({ min_spend: e.target.value })
                  }
                  min={0}
                />
                <Input
                  label="Usage limit per customer"
                  type="number"
                  value={draft.usage_limit}
                  onChange={(e) =>
                    onUpdateDraft({ usage_limit: e.target.value })
                  }
                  min={0}
                />
              </div>

              <div>
                <p className="text-xs font-medium text-slate-300 mb-2">
                  Valid days
                </p>
                <div className="flex flex-wrap gap-2">
                  {DAY_OPTIONS.map((day) => {
                    const selected = draft.valid_days.includes(day.value);
                    return (
                      <button
                        type="button"
                        key={day.value}
                        onClick={() => {
                          onUpdateDraft({
                            valid_days: selected
                              ? draft.valid_days.filter((d) => d !== day.value)
                              : [...draft.valid_days, day.value],
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? "bg-indigo-500 text-white"
                            : "bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50"
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-[#182034] border border-slate-700/80 rounded-xl p-4">
                <div>
                  <p className="text-sm font-medium text-slate-50">
                    Activation
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Enable or pause the promotion.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateDraft({ active: !draft.active })}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                    draft.active
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "bg-[#111726] border border-slate-700/80 text-slate-300"
                  }`}
                >
                  {draft.active ? (
                    <Play className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  )}
                  {draft.active ? "Active" : "Paused"}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs px-3 py-2 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onBack}
            disabled={step === 0}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </Button>

          {step < 4 ? (
            <Button type="button" variant="primary" size="md" onClick={onNext}>
              Next
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={onCreate}
              loading={saving}
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              Create promotion
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default PromoWizard;
