"use client";

import React from "react";
import { CheckCircle, Lock, Shield, Unlock, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import type { PinStatus } from "@/hooks/useOwnerPinManagement";

interface PinManagementModalProps {
  open: boolean;
  stylistId: number | null;
  stylistName: string;
  pinValue: string;
  loading: boolean;
  pinStatus: PinStatus | undefined;
  onClose: () => void;
  onSetPin: (stylistId: number, pin: string) => void;
  onRemovePin: (stylistId: number) => void;
  onPinValueChange: (value: string) => void;
}

export function PinManagementModal({
  open,
  stylistId,
  stylistName,
  pinValue,
  loading,
  pinStatus,
  onClose,
  onSetPin,
  onRemovePin,
  onPinValueChange,
}: PinManagementModalProps) {
  if (!open || !stylistId) return null;

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-management-modal-title"
        className="bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl p-6 max-w-sm w-full relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close PIN dialog"
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="mb-4 pr-8">
          <h3
            id="pin-management-modal-title"
            className="text-lg font-semibold text-slate-50 flex items-center gap-2"
          >
            <Shield className="w-5 h-5 text-indigo-300" aria-hidden="true" />
            Employee PIN
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">{stylistName}</p>
        </div>

        {pinStatus?.has_pin ? (
          <div className="space-y-4">
            <div className="rounded-xl p-4 bg-[#182034] border border-emerald-500/30">
              <div className="flex items-center gap-2 text-emerald-300 mb-1.5">
                <CheckCircle className="w-4 h-4" aria-hidden="true" />
                <span className="text-sm font-medium">PIN is set</span>
              </div>
              <p className="text-xs text-slate-300">
                Set on {new Date(pinStatus.pin_set_at!).toLocaleDateString()}
              </p>
            </div>

            <Button
              type="button"
              variant="danger"
              size="md"
              onClick={() => onRemovePin(stylistId)}
              disabled={loading}
              className="w-full"
            >
              {loading ? "Removing..." : "Remove PIN"}
            </Button>

            <div className="border-t border-slate-800/90 pt-4">
              <p className="text-xs text-slate-300 mb-2.5">Or set a new PIN:</p>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Input
                    type="password"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    value={pinValue}
                    onChange={(e) => onPinValueChange(e.target.value)}
                    placeholder="4-8 digits"
                    maxLength={8}
                    className="text-center tracking-widest"
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => onSetPin(stylistId, pinValue)}
                  disabled={loading || pinValue.length < 4}
                >
                  Update
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Set a 4-8 digit PIN so this employee can log in to the Employee Portal.
            </p>
            <Input
              type="password"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={pinValue}
              onChange={(e) => onPinValueChange(e.target.value)}
              placeholder="Enter PIN (4-8 digits)"
              maxLength={8}
              className="h-12 text-center text-lg tracking-widest"
            />
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => onSetPin(stylistId, pinValue)}
              disabled={loading || pinValue.length < 4}
              className="w-full"
            >
              {loading ? "Setting PIN..." : "Set PIN"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

interface PinStatusButtonProps {
  stylistId: number;
  stylistName: string;
  pinStatus: PinStatus | undefined;
  onOpenModal: (stylistId: number, stylistName: string) => void;
}

export function PinStatusButton({
  stylistId,
  stylistName,
  pinStatus,
  onOpenModal,
}: PinStatusButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onOpenModal(stylistId, stylistName)}
      className={`text-xs px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors cursor-pointer ${
        pinStatus?.has_pin
          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
          : "bg-[#182034] border border-slate-700/80 text-slate-300 hover:text-slate-50 hover:border-slate-600"
      }`}
    >
      {pinStatus?.has_pin ? (
        <>
          <Lock className="w-3 h-3" aria-hidden="true" />
          PIN Set
        </>
      ) : (
        <>
          <Unlock className="w-3 h-3" aria-hidden="true" />
          Set PIN
        </>
      )}
    </button>
  );
}
