import React from "react";
import { Badge, type BadgeVariant } from "./badge";
import { Card } from "./card";

interface KpiCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  delta?: string;
  deltaVariant?: BadgeVariant;
  hint?: string;
  className?: string;
}

export function KpiCard({
  label,
  value,
  icon,
  delta,
  deltaVariant = "neutral",
  hint,
  className = "",
}: KpiCardProps) {
  return (
    <Card className={`p-5 ${className}`.trim()}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 tabular-nums">
            {value}
          </p>
        </div>
        {icon && (
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
      </div>
      {(delta || hint) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {delta && <Badge variant={deltaVariant}>{delta}</Badge>}
          {hint && <span className="text-xs text-slate-400">{hint}</span>}
        </div>
      )}
    </Card>
  );
}

export default KpiCard;
