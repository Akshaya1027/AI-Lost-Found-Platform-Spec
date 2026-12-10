import fs from "fs";
import path from "path";
import { deterministicSemanticEmbedding } from "./agents/gemini";
import {
  CampusZone,
  HandoverRecord,
  ItemReportRecord,
  MatchCandidateRecord,
  SafeDropPoint,
  VerificationSessionRecord,
} from "./agents/types";

export interface PlatformUser {
  id: string;
  name: string;
  email: string;
  role: "USER" | "STAFF" | "ADMIN";
  trustScore: number;
}

export interface StoreState {
  organization: {
    id: string;
    name: string;
    type: "UNIVERSITY" | "PUBLIC_SPACE" | "EVENT";
    zones: CampusZone[];
    safeDropPoints: SafeDropPoint[];
  };
  users: PlatformUser[];
  reports: ItemReportRecord[];
  matches: MatchCandidateRecord[];
  verifications: VerificationSessionRecord[];
  handovers: HandoverRecord[];
}

const DATA_DIR =
  process.env.VERCEL === "1"
    ? path.join("/tmp", ".data")
    : path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

function createInitialState(): StoreState {
  const now = Date.now();
  const airpodsSummary =
    "Apple AirPods Pro in Clear Silicone Case | Electronics | Apple | White | Silver | Clear silicone protective case, Silver carabiner clip | Found near the 2nd floor quiet study tables";
  const jacketSummary =
    "Black Patagonia Nano Puff Jacket | Apparel | Patagonia | Black | Ripstop Nylon | Size Medium, Small stitched patch near left cuff | Left on a bench outside the Engineering Quad";

  return {
    organization: {
      id: "org-campus-main",
      name: "Pacific Crest University",
      type: "UNIVERSITY",
      zones: [
        { id: "zone-lib", name: "Main Library & Study Commons", lat: 37.4275, lng: -122.1697, radiusMeters: 180 },
        { id: "zone-eng", name: "Engineering Quad & Labs", lat: 37.4289, lng: -122.1731, radiusMeters: 220 },
        { id: "zone-union", name: "Student Union & Dining Hall", lat: 37.4241, lng: -122.1705, radiusMeters: 160 },
        { id: "zone-gym", name: "Athletics & Recreation Center", lat: 37.4312, lng: -122.1642, radiusMeters: 250 },
        { id: "zone-sci", name: "Science & Lecture Hall", lat: 37.4263, lng: -122.1718, radiusMeters: 150 },
      ],
      safeDropPoints: [
        {
          id: "drop-sec",
          name: "Campus Security Dispatch Desk",
          location: "Building 10, Ground Floor Lobby",
          hours: "24/7",
          lat: 37.4268,
          lng: -122.1701,
        },
        {
          id: "drop-lib",
          name: "Main Library Information & Lost-and-Found Desk",
          location: "Main Library Entrance, Desk B",
          hours: "07:00 - 23:00",
          lat: 37.4275,
          lng: -122.1697,
        },
        {
          id: "drop-union",
          name: "Student Union Welcome Center",
          location: "Student Union Room 104",
          hours: "08:00 - 21:00",
          lat: 37.4241,
          lng: -122.1705,
        },
      ],
    },
    users: [
      { id: "user-admin-1", name: "Chief Elena Vance", email: "security@pacificcrest.edu", role: "ADMIN", trustScore: 100 },
      { id: "user-finder-1", name: "Maya Lin", email: "maya.lin@pacificcrest.edu", role: "USER", trustScore: 98 },
      { id: "user-owner-1", name: "Alex Rivera", email: "alex.rivera@pacificcrest.edu", role: "USER", trustScore: 95 },
    ],
    reports: [
      {
        id: "seed-found-airpods",
        type: "FOUND",
        status: "OPEN",
        userId: "user-finder-1",
        organizationId: "org-campus-main",
        title: "Apple AirPods Pro in Clear Silicone Case",
        rawDescription: "Found near the 2nd floor quiet study tables. Has a small carabiner clip.",
        aiExtractedMetadata: {
          category: "Electronics",
          brand: "Apple",
          color_primary: "White",
          color_secondary: "Silver",
          material: "Silicone",
          visible_serial_or_id: null,
          distinctive_marks: ["Clear silicone protective case", "Silver carabiner clip"],
          normalized_summary: "White Apple AirPods Pro inside a clear silicone case with a silver carabiner clip.",
        },
        privateMetadata: {
          hidden_details: "Engraved initials 'A.R.' inside the charging lid; yellow star sticker on the back.",
        },
        imageUrls: [],
        embedding: deterministicSemanticEmbedding(airpodsSummary),
        locationName: "Main Library 2nd Floor",
        latitude: 37.4276,
        longitude: -122.1695,
        zoneId: "zone-lib",
        incidentTimestamp: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
        createdAt: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
        updatedAt: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
      },
      {
        id: "seed-lost-jacket",
        type: "LOST",
        status: "OPEN",
        userId: "user-owner-1",
        organizationId: "org-campus-main",
        title: "Black Patagonia Nano Puff Jacket",
        rawDescription: "Left on a bench outside the Engineering Quad after afternoon lab.",
        aiExtractedMetadata: {
          category: "Apparel",
          brand: "Patagonia",
          color_primary: "Black",
          color_secondary: null,
          material: "Nylon",
          visible_serial_or_id: null,
          distinctive_marks: ["Size Medium", "Small stitched patch near left cuff"],
          normalized_summary: "Black Patagonia Nano Puff jacket with a small stitched patch near the left cuff.",
        },
        privateMetadata: {
          hidden_details: "Blue transit pass and a brass locker key inside the zippered inner chest pocket.",
        },
        imageUrls: [],
        embedding: deterministicSemanticEmbedding(jacketSummary),
        locationName: "Engineering Quad West Bench",
        latitude: 37.4288,
        longitude: -122.173,
        zoneId: "zone-eng",
        incidentTimestamp: new Date(now - 1000 * 60 * 60 * 12).toISOString(),
        createdAt: new Date(now - 1000 * 60 * 60 * 12).toISOString(),
        updatedAt: new Date(now - 1000 * 60 * 60 * 12).toISOString(),
      },
    ],
    matches: [],
    verifications: [],
    handovers: [],
  };
}

export function readStore(): StoreState {
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialState();
    writeStore(initial);
    return initial;
  }
  const raw = fs.readFileSync(STORE_PATH, "utf-8");
  return JSON.parse(raw) as StoreState;
}

export function writeStore(state: StoreState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), "utf-8");
}
