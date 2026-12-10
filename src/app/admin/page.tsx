"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, CheckCircle2, QrCode, MapPin, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  HandoverRecord,
  ItemReportRecord,
  MatchCandidateRecord,
  SafeDropPoint,
  VerificationSessionRecord,
} from "@/lib/agents/types";

interface AdminData {
  metrics: {
    totalItems: number;
    resolvedCount: number;
    matchRate: number;
    avgRecoveryTimeHours: number;
    escalationCount: number;
  };
  escalations: VerificationSessionRecord[];
  handovers: HandoverRecord[];
  reports: ItemReportRecord[];
  matches: MatchCandidateRecord[];
  safeDropPoints: SafeDropPoint[];
}

export default function AdminPage() {
  const [data, setData] = useState<AdminData | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [scanMessage, setScanMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadAdmin = useCallback(async () => {
    const res = await fetch("/api/admin");
    const json = await res.json();
    setData(json);
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanMessage(null);
    const res = await fetch("/api/handover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pinInput }),
    });
    const json = await res.json();
    if (res.ok) {
      setScanMessage({
        ok: true,
        text: `Handover confirmed at ${json.handover.dropPointName}. Items marked RESOLVED.`,
      });
      setPinInput("");
      loadAdmin();
    } else {
      setScanMessage({ ok: false, text: json.error || "Invalid PIN or QR Token" });
    }
  };

  const handleEscalationAction = async (
    verificationId: string,
    action: "APPROVE_ESCALATION" | "REJECT_ESCALATION"
  ) => {
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, verificationId }),
    });
    loadAdmin();
  };

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading Security Operations Center...</div>;
  }

  return (
    <div className="space-y-8">
      <div>
        <Badge variant="danger" className="mb-2">
          Admin &amp; Security Operations Center
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Operations &amp; Handover Console</h1>
        <p className="text-sm text-slate-600">
          Monitor recovery metrics, review escalated ownership claims, and verify QR/PIN handovers at drop-off desks.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Indexed Reports</CardDescription>
            <CardTitle className="text-2xl">{data.metrics.totalItems}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Resolved Recoveries</CardDescription>
            <CardTitle className="text-2xl text-emerald-600">{data.metrics.resolvedCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Autonomous Match Rate</CardDescription>
            <CardTitle className="flex items-center gap-2 text-2xl">
              {data.metrics.matchRate}%
              <TrendingUp className="h-5 w-5 text-blue-600" />
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Escalation Queue</CardDescription>
            <CardTitle className="text-2xl text-amber-600">{data.metrics.escalationCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-5 w-5 text-blue-600" />
              QR / 6-Digit PIN Handover Scanner
            </CardTitle>
            <CardDescription>
              Enter the owner&apos;s 6-digit Handover PIN or QR Token to complete the transfer and mark items RESOLVED.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleConfirmHandover} className="flex gap-2">
              <Input
                placeholder="Enter 6-digit PIN or LF-PASS-..."
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                required
              />
              <Button type="submit">Verify &amp; Release</Button>
            </form>

            {scanMessage && (
              <div
                className={`rounded-lg border p-3 text-sm ${
                  scanMessage.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                {scanMessage.text}
              </div>
            )}

            <div className="space-y-2 pt-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Scheduled &amp; Completed Handovers
              </h4>
              {data.handovers.length === 0 ? (
                <p className="text-xs text-slate-500">No handovers scheduled yet.</p>
              ) : (
                data.handovers.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-800">{h.dropPointName}</div>
                      <div className="font-mono text-slate-500">
                        PIN: {h.handoverPin} · {h.qrToken}
                      </div>
                    </div>
                    <Badge variant={h.completedAt ? "success" : "default"}>
                      {h.completedAt ? "COMPLETED" : "AWAITING PICKUP"}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Escalated Ownership Claims (60%–84% Trust Score)
            </CardTitle>
            <CardDescription>
              Human-in-the-loop review for medium-confidence verification sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.escalations.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                No escalated claims requiring manual review.
              </div>
            ) : (
              data.escalations.map((esc) => (
                <div key={esc.id} className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-amber-950">
                    <span>Verification {esc.id}</span>
                    <span>Trust Score: {esc.trustScore}%</span>
                  </div>
                  <p className="text-amber-900">{esc.evaluationReasoning}</p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() => handleEscalationAction(esc.id, "APPROVE_ESCALATION")}
                    >
                      Approve &amp; Issue Pass
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleEscalationAction(esc.id, "REJECT_ESCALATION")}
                    >
                      Reject Claim
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-5 w-5 text-emerald-600" />
            Safe Drop-off Point Inventory
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {data.safeDropPoints.map((dp) => (
            <div key={dp.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="font-semibold text-slate-900">{dp.name}</div>
              <div className="text-xs text-slate-600">{dp.location}</div>
              <div className="mt-1 text-xs font-medium text-emerald-700">Hours: {dp.hours}</div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
