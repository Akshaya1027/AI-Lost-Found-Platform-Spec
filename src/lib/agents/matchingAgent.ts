import { cosineSimilarity } from "./gemini";
import { ItemReportRecord, MatchCandidateRecord } from "./types";

/**
 * Haversine distance in meters between two lat/lng coordinates.
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeAttributeScore(lost: ItemReportRecord, found: ItemReportRecord): number {
  const l = lost.aiExtractedMetadata;
  const f = found.aiExtractedMetadata;
  let score = 0;
  let max = 0;

  // Category (weight 45)
  max += 45;
  if (l.category && f.category && l.category.toLowerCase() === f.category.toLowerCase()) {
    score += 45;
  }

  // Primary Color (weight 30)
  max += 30;
  if (
    l.color_primary &&
    f.color_primary &&
    l.color_primary !== "Unknown" &&
    f.color_primary !== "Unknown" &&
    l.color_primary.toLowerCase() === f.color_primary.toLowerCase()
  ) {
    score += 30;
  }

  // Brand (weight 25)
  max += 25;
  if (l.brand && f.brand) {
    if (l.brand.toLowerCase() === f.brand.toLowerCase()) score += 25;
  } else if (!l.brand && !f.brand) {
    score += 12;
  }

  return Math.round((score / max) * 100);
}

export function computeSpatialScore(lost: ItemReportRecord, found: ItemReportRecord): { score: number; distanceMeters: number } {
  const distanceMeters = haversineMeters(lost.latitude, lost.longitude, found.latitude, found.longitude);
  let score = 0;
  if (lost.zoneId === found.zoneId) {
    score = Math.max(85, 100 - (distanceMeters / 200) * 15);
  } else if (distanceMeters <= 400) {
    score = 80 - ((distanceMeters - 150) / 250) * 25;
  } else if (distanceMeters <= 1200) {
    score = 55 - ((distanceMeters - 400) / 800) * 35;
  } else {
    score = Math.max(5, 20 - (distanceMeters - 1200) / 500);
  }
  return { score: Math.round(Math.max(0, Math.min(100, score))), distanceMeters: Math.round(distanceMeters) };
}

export function computeTemporalScore(lostIso: string, foundIso: string): number {
  const lostMs = new Date(lostIso).getTime();
  const foundMs = new Date(foundIso).getTime();
  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  // Grace window of -2 hours for user estimation errors
  if (diffHours < -2) {
    return 10;
  }
  if (diffHours < 0) {
    return 80;
  }
  if (diffHours <= 6) return 100;
  if (diffHours <= 24) return 90;
  if (diffHours <= 72) return 75;
  if (diffHours <= 168) return 55;
  return Math.max(20, Math.round(55 - (diffHours - 168) / 24));
}

export interface ScoredCandidate {
  lostItem: ItemReportRecord;
  foundItem: ItemReportRecord;
  semanticScore: number;
  attributeScore: number;
  spatialScore: number;
  temporalScore: number;
  compositeScore: number;
  aiReasoning: string;
  tier: "HIGH" | "PROBABLE" | "LOW";
}

/**
 * Agent 2: Spatiotemporal & Semantic Matching Agent
 * Composite Score = Visual/Semantic (50%) + Attribute Exact Match (25%) + Spatial (15%) + Temporal (10%)
 */
export function evaluateMatchPair(lostItem: ItemReportRecord, foundItem: ItemReportRecord): ScoredCandidate {
  const semanticRaw = cosineSimilarity(lostItem.embedding, foundItem.embedding);
  const semanticScore = Math.round(semanticRaw * 100);
  const attributeScore = computeAttributeScore(lostItem, foundItem);
  const { score: spatialScore, distanceMeters } = computeSpatialScore(lostItem, foundItem);
  const temporalScore = computeTemporalScore(lostItem.incidentTimestamp, foundItem.incidentTimestamp);

  const compositeScore = Math.round(
    semanticScore * 0.5 + attributeScore * 0.25 + spatialScore * 0.15 + temporalScore * 0.1
  );

  const tier: "HIGH" | "PROBABLE" | "LOW" =
    compositeScore >= 80 ? "HIGH" : compositeScore >= 55 ? "PROBABLE" : "LOW";

  const sameZone = lostItem.zoneId === foundItem.zoneId;
  const aiReasoning = [
    `Semantic similarity ${semanticScore}%`,
    `Attribute match ${attributeScore}% (${lostItem.aiExtractedMetadata.category}/${lostItem.aiExtractedMetadata.color_primary})`,
    `Spatial proximity ${spatialScore}% (${distanceMeters}m${sameZone ? ", same zone" : ""})`,
    `Temporal plausibility ${temporalScore}%`,
  ].join(" · ");

  return {
    lostItem,
    foundItem,
    semanticScore,
    attributeScore,
    spatialScore,
    temporalScore,
    compositeScore,
    aiReasoning,
    tier,
  };
}

export function findTopMatchesForReport(
  target: ItemReportRecord,
  candidates: ItemReportRecord[],
  topK = 5
): ScoredCandidate[] {
  const oppositeType = target.type === "LOST" ? "FOUND" : "LOST";
  const eligible = candidates.filter(
    (c) => c.type === oppositeType && c.status !== "RESOLVED" && c.status !== "EXPIRED"
  );

  const scored = eligible.map((candidate) => {
    const lostItem = target.type === "LOST" ? target : candidate;
    const foundItem = target.type === "FOUND" ? target : candidate;
    return evaluateMatchPair(lostItem, foundItem);
  });

  return scored
    .filter((s) => s.compositeScore >= 55)
    .sort((a, b) => b.compositeScore - a.compositeScore)
    .slice(0, topK);
}

export function toMatchCandidateRecord(
  id: string,
  scored: ScoredCandidate,
  status: MatchCandidateRecord["status"] = "DETECTED"
): MatchCandidateRecord {
  const now = new Date().toISOString();
  return {
    id,
    lostItemId: scored.lostItem.id,
    foundItemId: scored.foundItem.id,
    semanticScore: scored.semanticScore,
    attributeScore: scored.attributeScore,
    spatialScore: scored.spatialScore,
    temporalScore: scored.temporalScore,
    compositeScore: scored.compositeScore,
    status,
    aiReasoning: scored.aiReasoning,
    createdAt: now,
    updatedAt: now,
  };
}
