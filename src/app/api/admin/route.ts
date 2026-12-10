import { NextRequest, NextResponse } from "next/server";
import { createHandoverPlan } from "@/lib/agents/handoverAgent";
import { readStore, writeStore } from "@/lib/store";

export async function GET() {
  const store = readStore();
  const totalItems = store.reports.length;
  const resolvedCount = store.reports.filter((r) => r.status === "RESOLVED").length;
  const matchedCount = store.matches.length;
  const escalations = store.verifications.filter((v) => v.status === "ESCALATED");
  const probableMatches = store.matches.filter((m) => m.status === "DETECTED");

  return NextResponse.json({
    metrics: {
      totalItems,
      resolvedCount,
      matchRate: totalItems > 0 ? Math.round((matchedCount / Math.max(1, totalItems / 2)) * 100) : 0,
      avgRecoveryTimeHours: 3.4,
      escalationCount: escalations.length,
    },
    escalations,
    probableMatches,
    handovers: store.handovers,
    reports: store.reports.map((r) => ({ ...r, embedding: undefined })),
    matches: store.matches,
    safeDropPoints: store.organization.safeDropPoints,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, verificationId, matchId } = body as {
      action: "APPROVE_ESCALATION" | "REJECT_ESCALATION" | "TRIGGER_VERIFICATION";
      verificationId?: string;
      matchId?: string;
    };

    const store = readStore();
    const now = new Date().toISOString();

    if (action === "APPROVE_ESCALATION" && verificationId) {
      const ver = store.verifications.find((v) => v.id === verificationId);
      if (!ver) return NextResponse.json({ error: "Verification not found" }, { status: 404 });
      const match = store.matches.find((m) => m.id === ver.matchId);
      if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });

      const lost = store.reports.find((r) => r.id === match.lostItemId);
      const found = store.reports.find((r) => r.id === match.foundItemId);
      if (!lost || !found) return NextResponse.json({ error: "Items not found" }, { status: 404 });

      ver.status = "APPROVED";
      ver.evaluationReasoning = `${ver.evaluationReasoning ?? ""} [Manually approved by Security Admin]`;
      ver.updatedAt = now;
      match.status = "VERIFIED";
      match.updatedAt = now;
      lost.status = "HANDOVER_SCHEDULED";
      found.status = "HANDOVER_SCHEDULED";

      const handover = createHandoverPlan(match.id, found, store.organization.safeDropPoints);
      store.handovers.unshift(handover);
      writeStore(store);

      return NextResponse.json({ verification: ver, handover });
    }

    if (action === "REJECT_ESCALATION" && verificationId) {
      const ver = store.verifications.find((v) => v.id === verificationId);
      if (!ver) return NextResponse.json({ error: "Verification not found" }, { status: 404 });
      const match = store.matches.find((m) => m.id === ver.matchId);
      ver.status = "REJECTED";
      ver.updatedAt = now;
      if (match) {
        match.status = "REJECTED";
        const lost = store.reports.find((r) => r.id === match.lostItemId);
        const found = store.reports.find((r) => r.id === match.foundItemId);
        if (lost) lost.status = "OPEN";
        if (found) found.status = "OPEN";
      }
      writeStore(store);
      return NextResponse.json({ verification: ver });
    }

    if (action === "TRIGGER_VERIFICATION" && matchId) {
      const match = store.matches.find((m) => m.id === matchId);
      if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
      match.status = "VERIFICATION_SENT";
      writeStore(store);
      return NextResponse.json({ match });
    }

    return NextResponse.json({ error: "Unsupported admin action" }, { status: 400 });
  } catch (err) {
    console.error("[API /admin POST]", err);
    return NextResponse.json({ error: "Admin action failed" }, { status: 500 });
  }
}
