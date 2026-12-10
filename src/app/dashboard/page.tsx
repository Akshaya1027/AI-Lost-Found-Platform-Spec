"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Sparkles, Clock, MapPin, PlusCircle } from "lucide-react";
import { HandoverPass } from "@/components/HandoverPass";
import { VerificationModal } from "@/components/VerificationModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  HandoverRecord,
  ItemReportRecord,
  MatchCandidateRecord,
  VerificationSessionRecord,
} from "@/lib/agents/types";

interface DashboardData {
  reports: ItemReportRecord[];
  matches: MatchCandidateRecord[];
  verifications: VerificationSessionRecord[];
  handovers: HandoverRecord[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [activeVerification, setActiveVerification] = useState<{
    verification: VerificationSessionRecord;
    title: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    const res = await fetch("/api/reports");
    const json = await res.json();
    setData(json);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading your recovery dashboard...</div>;
  }

  const getStatusBadge = (report: ItemReportRecord) => {
    const relatedMatch = data.matches.find(
      (m) => m.lostItemId === report.id || m.foundItemId === report.id
    );
    switch (report.status) {
      case "VERIFYING":
        return (
          <Badge variant="purple">
            Action Required: Verify Ownership ({relatedMatch?.compositeScore ?? 90}%)
          </Badge>
        );
      case "MATCH_PENDING":
        return (
          <Badge variant="warning">
            Potential Match Found ({relatedMatch?.compositeScore ?? 65}%)
          </Badge>
        );
      case "HANDOVER_SCHEDULED":
        return <Badge variant="success">Verified — Handover Scheduled</Badge>;
      case "RESOLVED":
        return <Badge variant="success">Resolved</Badge>;
      default:
        return <Badge>Scanning matches...</Badge>;
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Recovery Dashboard</h1>
          <p className="text-sm text-slate-600">
            Track live agentic matching, complete ownership challenges, and access your QR/PIN handover passes.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/report/lost">
            <Button variant="outline" size="sm">
              Report Lost
            </Button>
          </Link>
          <Link href="/report/found">
            <Button size="sm">
              <PlusCircle className="h-4 w-4" />
              Report Found
            </Button>
          </Link>
        </div>
      </div>

      {data.handovers.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Active Digital Handover Passes</h2>
          <div className="grid gap-4">
            {data.handovers.map((h) => {
              const match = data.matches.find((m) => m.id === h.matchId);
              const item = data.reports.find((r) => r.id === match?.lostItemId) || data.reports[0];
              return <HandoverPass key={h.id} handover={h} itemTitle={item?.title ?? "Matched Item"} />;
            })}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Active Reports ({data.reports.length})</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {data.reports.map((report) => {
            const match = data.matches.find(
              (m) => m.lostItemId === report.id || m.foundItemId === report.id
            );
            const verification = match
              ? data.verifications.find((v) => v.matchId === match.id)
              : undefined;

            return (
              <Card key={report.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={report.type === "LOST" ? "warning" : "success"}>
                      {report.type}
                    </Badge>
                    {getStatusBadge(report)}
                  </div>
                  <CardTitle className="pt-2 text-base">{report.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-slate-600">
                  <p>{report.rawDescription}</p>

                  <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {report.locationName}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {new Date(report.incidentTimestamp).toLocaleString()}
                    </span>
                  </div>

                  {match && (
                    <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-950">
                      <div className="mb-1 flex items-center gap-1.5 font-semibold">
                        <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                        Agent 2 Match Score: {match.compositeScore}% ({match.status})
                      </div>
                      <p className="text-blue-800">{match.aiReasoning}</p>
                    </div>
                  )}

                  {verification && verification.status === "PENDING" && (
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        setActiveVerification({
                          verification,
                          title: report.title,
                        })
                      }
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Answer Ownership Verification Questions
                    </Button>
                  )}

                  {verification && verification.status === "ESCALATED" && (
                    <Badge variant="warning">
                      Escalated to Security Desk (Trust Score: {verification.trustScore}%)
                    </Badge>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {activeVerification && (
        <VerificationModal
          verification={activeVerification.verification}
          itemTitle={activeVerification.title}
          onClose={() => setActiveVerification(null)}
          onCompleted={loadData}
        />
      )}
    </div>
  );
}
