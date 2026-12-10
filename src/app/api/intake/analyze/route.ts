import { NextRequest, NextResponse } from "next/server";
import { runIntakeAgent } from "@/lib/agents/intakeAgent";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await runIntakeAgent({
      type: body.type === "FOUND" ? "FOUND" : "LOST",
      title: body.title,
      rawDescription: body.rawDescription || "",
      imageBase64List: body.imageBase64List,
      hiddenDetails: body.hiddenDetails,
    });

    return NextResponse.json({
      suggestedTitle: result.suggestedTitle,
      publicDescription: result.publicDescription,
      extractedMetadata: result.extractedMetadata,
    });
  } catch (err) {
    console.error("[API /intake/analyze]", err);
    return NextResponse.json({ error: "Failed to analyze item" }, { status: 500 });
  }
}
