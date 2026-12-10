export type ItemType = "LOST" | "FOUND";

export type ItemStatus =
  | "OPEN"
  | "MATCH_PENDING"
  | "VERIFYING"
  | "HANDOVER_SCHEDULED"
  | "RESOLVED"
  | "EXPIRED";

export type MatchStatus = "DETECTED" | "VERIFICATION_SENT" | "VERIFIED" | "REJECTED";

export type VerificationStatus = "PENDING" | "APPROVED" | "ESCALATED" | "REJECTED";

export interface ExtractedItemMetadata {
  category: string;
  brand: string | null;
  color_primary: string;
  color_secondary: string | null;
  material: string | null;
  visible_serial_or_id: string | null;
  distinctive_marks: string[];
  normalized_summary: string;
  pii_redacted_types?: string[];
}

export interface PrivateItemMetadata {
  hidden_details?: string;
  encrypted?: string;
  hash?: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  targetAttribute: string;
}

export interface VerificationAnswer {
  questionId: string;
  answer: string;
}

export interface CampusZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface SafeDropPoint {
  id: string;
  name: string;
  location: string;
  hours: string;
  lat: number;
  lng: number;
}

export interface ItemReportRecord {
  id: string;
  type: ItemType;
  status: ItemStatus;
  userId: string;
  organizationId: string;
  title: string;
  rawDescription: string;
  aiExtractedMetadata: ExtractedItemMetadata;
  privateMetadata: PrivateItemMetadata | null;
  imageUrls: string[];
  embedding: number[];
  locationName: string;
  latitude: number;
  longitude: number;
  zoneId: string;
  incidentTimestamp: string;
  createdAt: string;
  updatedAt: string;
}

export interface MatchCandidateRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  semanticScore: number;
  attributeScore: number;
  spatialScore: number;
  temporalScore: number;
  compositeScore: number;
  status: MatchStatus;
  aiReasoning: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationSessionRecord {
  id: string;
  matchId: string;
  questions: VerificationQuestion[];
  userAnswers: VerificationAnswer[] | null;
  evaluationReasoning: string | null;
  trustScore: number | null;
  status: VerificationStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface HandoverRecord {
  id: string;
  matchId: string;
  dropPointName: string;
  dropPointLocation: string;
  scheduledTime: string;
  handoverPin: string;
  qrToken: string;
  completedAt: string | null;
  createdAt: string;
}
