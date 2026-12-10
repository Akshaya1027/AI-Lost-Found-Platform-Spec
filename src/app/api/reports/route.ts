import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { submitReportPipeline } from "@/lib/agents/orchestrator";
import { readStore } from "@/lib/store";

const CreateReportSchema = z.object({
  type: z.enum(["LOST", "FOUND"]),
  userId: z.string().min(1).default("user-owner-1"),
  title: z.string().optional(),
  rawDescription: z.string().min(5),
  hiddenDetails: z.string().optional(),
  imageBase64List: z
    .array(z.object({ mimeType: z.string(), data: z.string() }))
    .optional(),
  imageUrls: z.array(z.string()).optional(),
  locationName: z.string().min(2),
  latitude: z.number(),
  longitude: z.number(),
  zoneId: z.string().min(1),
  incidentTimestamp: z.string().min(1),
});

export async function GET(req: NextRequest) {
  const store = readStore();
  const scope = req.nextUrl.searchParams.get("scope") || "public";

  const reports = store.reports.map((r) => {
    // Never leak privateMetadata or raw embeddings to public feed
    const base = {
      ...r,
      embedding: undefined,
      privateMetadata: scope === "admin" ? r.privateMetadata : null,
    };
    return base;
  });

  return NextResponse.json({
    organization: store.organization,
    reports,
    matches: store.matches,
    verifications: store.verifications,
    handovers: store.handovers,
  });
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = CreateReportSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid report payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await submitReportPipeline(parsed.data);
    return NextResponse.json(
      {
        report: { ...result.report, embedding: undefined, privateMetadata: null },
        matches: result.matches,
        verificationsTriggered: result.verificationsTriggered,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API /reports POST]", err);
    return NextResponse.json({ error: "Failed to create report" }, { status: 500 });
  }
}
