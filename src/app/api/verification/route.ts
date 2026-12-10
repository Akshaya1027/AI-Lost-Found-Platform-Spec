import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { submitVerificationResponse } from "@/lib/agents/orchestrator";

const VerificationAnswerSchema = z.object({
  verificationId: z.string().min(1),
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      answer: z.string().min(1),
    })
  ),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = VerificationAnswerSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid verification payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await submitVerificationResponse(parsed.data.verificationId, parsed.data.answers);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
