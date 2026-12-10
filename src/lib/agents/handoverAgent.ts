import crypto from "crypto";
import { haversineMeters } from "./matchingAgent";
import { HandoverRecord, ItemReportRecord, SafeDropPoint } from "./types";

/**
 * Agent 4: Recovery & Handover Coordinator Agent
 * - Selects the nearest institution-approved Safe Drop-off Point
 * - Generates a time-limited 6-digit Handover PIN and unique QR token
 */
export function createHandoverPlan(
  matchId: string,
  foundItem: ItemReportRecord,
  safeDropPoints: SafeDropPoint[]
): HandoverRecord {
  let selectedDrop = safeDropPoints[0] ?? {
    id: "drop-sec",
    name: "Campus Security Dispatch Desk",
    location: "Building 10, Ground Floor Lobby",
    hours: "24/7",
    lat: foundItem.latitude,
    lng: foundItem.longitude,
  };

  let minDistance = Infinity;
  for (const dp of safeDropPoints) {
    const dist = haversineMeters(foundItem.latitude, foundItem.longitude, dp.lat, dp.lng);
    if (dist < minDistance) {
      minDistance = dist;
      selectedDrop = dp;
    }
  }

  const pinNum = crypto.randomInt(100000, 999999);
  const handoverPin = String(pinNum);
  const qrToken = `LF-PASS-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  // Schedule handover 2 hours from now by default
  const scheduledTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();

  return {
    id: `handover-${crypto.randomBytes(4).toString("hex")}`,
    matchId,
    dropPointName: selectedDrop.name,
    dropPointLocation: selectedDrop.location,
    scheduledTime,
    handoverPin,
    qrToken,
    completedAt: null,
    createdAt: now,
  };
}
