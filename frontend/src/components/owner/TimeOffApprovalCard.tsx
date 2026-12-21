"use client";

import React from "react";
import { Calendar, CheckCircle, XCircle } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import type { TimeOffRequestItem } from "@/hooks/useOwnerTimeOffRequests";
import type { OwnerStylist } from "@/lib/owner-types";

interface TimeOffApprovalCardProps {
  requests: TimeOffRequestItem[];
  stylists: OwnerStylist[];
  loading: boolean;
  reviewLoading: number | null;
  onRefresh: () => void;
  onApprove: (requestId: number) => void;
  onReject: (requestId: number) => void;
}

export function TimeOffApprovalCard({
  requests,
  stylists,
  loading,
  reviewLoading,
  onRefresh,
  onApprove,
  onReject,
}: TimeOffApprovalCardProps) {
  const safeRequests = Array.isArray(requests) ? requests : [];
  const safeStylists = Array.isArray(stylists) ? stylists : [];

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-amber-300" aria-hidden="true" />
          Pending Time Off Requests
        </h3>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {loading && safeRequests.length === 0 ? (
        <div className="text-xs text-slate-300 flex items-center gap-2">
          <div className="spinner w-4 h-4" aria-hidden="true" />
          <span>Loading...</span>
        </div>
      ) : safeRequests.length === 0 ? (
        <div className="text-xs text-slate-400 py-4 text-center">
          No pending requests
        </div>
      ) : (
        <div className="space-y-3 max-h-72 overflow-y-auto scrollbar-hide">
          {safeRequests.map((request) => {
            const stylist = safeStylists.find((s) => s.id === request.stylist_id);
            const stylistLabel =
              request.stylist_name ||
              stylist?.name ||
              `Stylist #${request.stylist_id}`;
            const startDateValid =
              request.start_date && !Number.isNaN(Date.parse(request.start_date));
            const endDateValid =
              request.end_date && !Number.isNaN(Date.parse(request.end_date));

            return (
              <div
                key={request.id}
                className="rounded-xl p-3.5 bg-[#182034] border border-amber-500/30 space-y-2.5"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm font-medium text-slate-50">
                    {stylistLabel}
                  </span>
                  <Badge variant="warning">Pending</Badge>
                </div>

                <div className="text-xs text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                    {startDateValid
                      ? new Date(request.start_date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })
                      : "—"}
                    {endDateValid && request.start_date !== request.end_date && (
                      <>
                        {" - "}
                        {new Date(request.end_date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                      </>
                    )}
                  </span>
                  {request.reason && (
                    <p className="mt-1 text-slate-400 italic">{request.reason}</p>
                  )}
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onApprove(request.id)}
                    disabled={reviewLoading === request.id}
                    className="flex-1 bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => onReject(request.id)}
                    disabled={reviewLoading === request.id}
                    className="flex-1"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export default TimeOffApprovalCard;
