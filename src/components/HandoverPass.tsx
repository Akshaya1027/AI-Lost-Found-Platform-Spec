"use client";

import { QRCodeSVG } from "qrcode.react";
import { MapPin, Clock, KeyRound, CheckCircle2 } from "lucide-react";
import { HandoverRecord } from "@/lib/agents/types";
import { Badge } from "./ui/badge";

interface HandoverPassProps {
  handover: HandoverRecord;
  itemTitle: string;
}

export function HandoverPass({ handover, itemTitle }: HandoverPassProps) {
  const isCompleted = Boolean(handover.completedAt);

  return (
    <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant={isCompleted ? "success" : "default"}>
              {isCompleted ? "Handover Completed" : "Agent 4: Digital Handover Pass"}
            </Badge>
            <span className="text-xs font-mono text-slate-500">{handover.qrToken}</span>
          </div>
          <h4 className="text-base font-bold text-slate-900">{itemTitle}</h4>

          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-emerald-600" />
              <span className="font-medium text-slate-800">{handover.dropPointName}</span> — {handover.dropPointLocation}
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              Scheduled Window: {new Date(handover.scheduledTime).toLocaleString()}
            </div>
            <div className="flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-purple-600" />
              6-Digit Handover PIN:{" "}
              <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-white">
                {handover.handoverPin}
              </span>
            </div>
          </div>

          {isCompleted && (
            <div className="flex items-center gap-1.5 pt-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Verified &amp; Resolved at {new Date(handover.completedAt!).toLocaleString()}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <QRCodeSVG value={handover.qrToken} size={108} />
          <span className="mt-1.5 text-[10px] font-medium text-slate-500">Scan at Drop-off Desk</span>
        </div>
      </div>
    </div>
  );
}
