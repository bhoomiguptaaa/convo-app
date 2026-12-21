"use client";

import React from "react";
import { Pause, Play, Plus, Tag, Trash2 } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import type { OwnerPromo, OwnerService } from "@/lib/owner-types";
import {
  formatPromoDiscount,
  formatPromoTrigger,
  formatPromoType,
  formatPromoWindow,
} from "@/lib/owner-utils";

interface PromosTabProps {
  promos: OwnerPromo[];
  services: OwnerService[];
  actionOpenId: number | null;
  actionLoading: boolean;
  onOpenWizard: () => void;
  onToggleActive: (promo: OwnerPromo) => void;
  onRemove: (promoId: number) => void;
  onSetActionOpenId: (id: number | null) => void;
}

function formatPromoServices(promo: OwnerPromo, services: OwnerService[]) {
  const safeServices = Array.isArray(services) ? services : [];
  if (promo.type !== "SERVICE_COMBO_PROMO") {
    if (!promo.service_id) return "";
    const svc = safeServices.find((s) => s.id === promo.service_id);
    return svc ? `Service: ${svc.name}` : "";
  }
  const comboIds = Array.isArray(promo.constraints_json?.combo_service_ids)
    ? (promo.constraints_json?.combo_service_ids as number[])
    : [];
  if (comboIds.length !== 2) return "";
  const names = comboIds
    .map((id) => safeServices.find((svc) => svc.id === id)?.name)
    .filter(Boolean);
  if (names.length !== 2) return "";
  return `Combo: ${names[0]} + ${names[1]}`;
}

export function PromosTab({
  promos,
  services,
  actionOpenId,
  actionLoading,
  onOpenWizard,
  onToggleActive,
  onRemove,
  onSetActionOpenId,
}: PromosTabProps) {
  const safePromos = Array.isArray(promos) ? promos : [];
  const safeServices = Array.isArray(services) ? services : [];

  const handleRemove = async (promoId: number) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to permanently remove this promotion?"
    );
    if (confirmDelete) {
      onRemove(promoId);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
            <Tag className="w-4 h-4 text-indigo-300" aria-hidden="true" />
            Current promotions
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Live view from the database.
          </p>
        </div>
        <Button type="button" variant="primary" size="sm" onClick={onOpenWizard}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add
        </Button>
      </div>

      <div className="space-y-3">
        {safePromos.length === 0 && (
          <div className="text-xs text-slate-400 text-center py-8">
            No promotions configured yet.
            <br />
            <span className="text-indigo-300">
              Click &quot;Add&quot; to create one!
            </span>
          </div>
        )}

        {safePromos.map((promo) => (
          <div
            key={promo.id}
            className="rounded-xl p-4 bg-[#182034] border border-slate-700/80 hover:border-slate-600 transition-colors cursor-pointer"
            onClick={() =>
              onSetActionOpenId(actionOpenId === promo.id ? null : promo.id)
            }
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSetActionOpenId(actionOpenId === promo.id ? null : promo.id);
              }
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-50">
                  {formatPromoType(promo.type)}
                </p>
                <p className="text-xs text-slate-300 mt-1">
                  {formatPromoDiscount(promo)} · {formatPromoTrigger(promo.trigger_point)}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {formatPromoWindow(promo)}
                </p>
                {formatPromoServices(promo, safeServices) && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {formatPromoServices(promo, safeServices)}
                  </p>
                )}
                <p className="text-xs font-mono text-slate-400 mt-1">
                  ID: {promo.id}
                </p>
              </div>
              <Badge variant={promo.active ? "success" : "neutral"}>
                {promo.active ? "Active" : "Paused"}
              </Badge>
            </div>

            {actionOpenId === promo.id && (
              <div className="mt-3 pt-3 border-t border-slate-700/80 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleActive(promo);
                  }}
                  disabled={actionLoading}
                >
                  {promo.active ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {promo.active ? "Pause" : "Activate"}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleRemove(promo.id);
                  }}
                  disabled={actionLoading}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Remove
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export default PromosTab;
