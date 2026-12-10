import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { confirmHandoverByPinOrQr } from "@/lib/agents/orchestrator";

const HandoverConfirmSchema = z.object({
  code: z.string().min(4),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = HandoverConfirmSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Provide a valid 6-digit PIN or QR Token" }, { status: 400 });
    }

    const handover = confirmHandoverByPinOrQr(parsed.data.code);
    return NextResponse.json({ handover });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Handover confirmation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
