import crypto from "crypto";
import { readStore, writeStore } from "../store";
import { createHandoverPlan } from "./handoverAgent";
import { IntakeInput, runIntakeAgent } from "./intakeAgent";
import { findTopMatchesForReport, toMatchCandidateRecord } from "./matchingAgent";
import {
  HandoverRecord,
  ItemReportRecord,
  MatchCandidateRecord,
  VerificationAnswer,
  VerificationSessionRecord,
} from "./types";
import { evaluateVerificationAnswers, generateVerificationQuestions } from "./verificationAgent";

export interface SubmitReportParams extends IntakeInput {
  userId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  zoneId: string;
  incidentTimestamp: string;
  imageUrls?: string[];
}

export interface SubmitReportResult {
  report: ItemReportRecord;
  matches: MatchCandidateRecord[];
  verificationsTriggered: VerificationSessionRecord[];
}

/**
 * 4-Agent Coordinated State Machine:
 * 1. Agent 1 (Intake & Enrichment) -> extracts metadata, redacts PII, encrypts private details, embeds 768-dim vector
 * 2. Agent 2 (Spatiotemporal & Semantic Matching) -> scores opposite-type reports
 * 3. Agent 3 (Ownership Verification) -> triggered immediately if compositeScore >= 80%
 * 4. Agent 4 (Recovery & Handover) -> triggered when Verification Trust Score >= 85%
 */
export async function submitReportPipeline(params: SubmitReportParams): Promise<SubmitReportResult> {
  const intake = await runIntakeAgent({
    type: params.type,
    title: params.title,
    rawDescription: params.rawDescription,
    imageBase64List: params.imageBase64List,
    hiddenDetails: params.hiddenDetails,
  });

  const store = readStore();
  const now = new Date().toISOString();

  const report: ItemReportRecord = {
    id: `rep-${crypto.randomBytes(5).toString("hex")}`,
    type: params.type,
    status: "OPEN",
    userId: params.userId,
    organizationId: store.organization.id,
    title: intake.suggestedTitle,
    rawDescription: intake.publicDescription,
    aiExtractedMetadata: intake.extractedMetadata,
    privateMetadata: intake.privateMetadata,
    imageUrls: params.imageUrls ?? [],
    embedding: intake.embedding,
    locationName: params.locationName,
    latitude: params.latitude,
    longitude: params.longitude,
    zoneId: params.zoneId,
    incidentTimestamp: params.incidentTimestamp,
    createdAt: now,
    updatedAt: now,
  };

  store.reports.unshift(report);

  // Agent 2: Spatiotemporal & Semantic Matching
  const scoredMatches = findTopMatchesForReport(report, store.reports, 5);
  const createdMatches: MatchCandidateRecord[] = [];
  const verificationsTriggered: VerificationSessionRecord[] = [];

  for (const scored of scoredMatches) {
    const matchId = `match-${crypto.randomBytes(5).toString("hex")}`;
    const isHighConfidence = scored.tier === "HIGH";

    const matchRecord = toMatchCandidateRecord(
      matchId,
      scored,
      isHighConfidence ? "VERIFICATION_SENT" : "DETECTED"
    );
    store.matches.unshift(matchRecord);
    createdMatches.push(matchRecord);

    // Update item statuses
    const lost = store.reports.find((r) => r.id === scored.lostItem.id);
    const found = store.reports.find((r) => r.id === scored.foundItem.id);

    if (isHighConfidence) {
      if (lost) lost.status = "VERIFYING";
      if (found) found.status = "VERIFYING";

      // Agent 3: Generate Ownership Verification Questions immediately
      const questions = await generateVerificationQuestions(scored.lostItem, scored.foundItem);
      const verification: VerificationSessionRecord = {
        id: `ver-${crypto.randomBytes(5).toString("hex")}`,
        matchId,
        questions,
        userAnswers: null,
        evaluationReasoning: null,
        trustScore: null,
        status: "PENDING",
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };
      store.verifications.unshift(verification);
      verificationsTriggered.push(verification);
    } else {
      if (lost && lost.status === "OPEN") lost.status = "MATCH_PENDING";
      if (found && found.status === "OPEN") found.status = "MATCH_PENDING";
    }
  }

  writeStore(store);

  return {
    report,
    matches: createdMatches,
    verificationsTriggered,
  };
}

/**
 * Evaluates claimant answers via Agent 3 and triggers Agent 4 Handover if approved (>= 85%).
 */
export async function submitVerificationResponse(
  verificationId: string,
  answers: VerificationAnswer[]
): Promise<{
  verification: VerificationSessionRecord;
  handover: HandoverRecord | null;
}> {
  const store = readStore();
  const verification = store.verifications.find((v) => v.id === verificationId);
  if (!verification) {
    throw new Error("Verification session not found");
  }

  const match = store.matches.find((m) => m.id === verification.matchId);
  if (!match) {
    throw new Error("Match candidate not found");
  }

  const lostItem = store.reports.find((r) => r.id === match.lostItemId);
  const foundItem = store.reports.find((r) => r.id === match.foundItemId);
  if (!lostItem || !foundItem) {
    throw new Error("Linked item reports not found");
  }

  const evaluation = await evaluateVerificationAnswers(
    lostItem,
    foundItem,
    verification.questions,
    answers
  );

  const now = new Date().toISOString();
  verification.userAnswers = answers;
  verification.trustScore = evaluation.trustScore;
  verification.status = evaluation.status;
  verification.evaluationReasoning = evaluation.reasoning;
  verification.attempts += 1;
  verification.updatedAt = now;

  let handover: HandoverRecord | null = null;

  if (evaluation.status === "APPROVED") {
    match.status = "VERIFIED";
    match.updatedAt = now;
    lostItem.status = "HANDOVER_SCHEDULED";
    foundItem.status = "HANDOVER_SCHEDULED";
    lostItem.updatedAt = now;
    foundItem.updatedAt = now;

    // Agent 4: Recovery & Handover Coordinator
    handover = createHandoverPlan(match.id, foundItem, store.organization.safeDropPoints);
    store.handovers.unshift(handover);
  } else if (evaluation.status === "REJECTED") {
    match.status = "REJECTED";
    match.updatedAt = now;
    lostItem.status = "OPEN";
    foundItem.status = "OPEN";
  }

  writeStore(store);
  return { verification, handover };
}

/**
 * Agent 4 Loop Closure: Confirms handover via 6-digit PIN or QR Token.
 */
export function confirmHandoverByPinOrQr(codeOrToken: string): HandoverRecord {
  const store = readStore();
  const clean = codeOrToken.trim();
  const handover = store.handovers.find(
    (h) => !h.completedAt && (h.handoverPin === clean || h.qrToken.toUpperCase() === clean.toUpperCase())
  );
  if (!handover) {
    throw new Error("Invalid or already redeemed Handover PIN / QR Token");
  }

  const now = new Date().toISOString();
  handover.completedAt = now;

  const match = store.matches.find((m) => m.id === handover.matchId);
  if (match) {
    const lost = store.reports.find((r) => r.id === match.lostItemId);
    const found = store.reports.find((r) => r.id === match.foundItemId);
    if (lost) {
      lost.status = "RESOLVED";
      lost.updatedAt = now;
    }
    if (found) {
      found.status = "RESOLVED";
      found.updatedAt = now;
    }
  }

  writeStore(store);
  return handover;
}
