import { decryptPrivateMetadata } from "@/lib/crypto";
import { GEMINI_PRO_MODEL, getGeminiClient } from "./gemini";
import {
  ItemReportRecord,
  VerificationAnswer,
  VerificationQuestion,
  VerificationStatus,
} from "./types";

function extractHiddenDetailsText(item: ItemReportRecord): string {
  if (!item.privateMetadata) return "";
  if (item.privateMetadata.hidden_details) {
    return item.privateMetadata.hidden_details;
  }
  if (item.privateMetadata.encrypted) {
    const decrypted = decryptPrivateMetadata<{ hidden_details?: string }>(item.privateMetadata.encrypted);
    return decrypted?.hidden_details ?? "";
  }
  return "";
}

/**
 * Agent 3 (Step 1): Ownership Verification Question Generator
 * Generates 2-3 targeted, non-leading questions based on private FoundSubmission details.
 */
export async function generateVerificationQuestions(
  lostItem: ItemReportRecord,
  foundItem: ItemReportRecord
): Promise<VerificationQuestion[]> {
  const hiddenDetails = extractHiddenDetailsText(foundItem);
  const distinctiveMarks = foundItem.aiExtractedMetadata.distinctive_marks ?? [];

  const ai = getGeminiClient();
  if (ai && (hiddenDetails || distinctiveMarks.length > 0)) {
    try {
      const prompt = `You are Agent 3 (Ownership Verification Gatekeeper) for a Lost & Found platform.
Generate 2 to 3 targeted, NON-LEADING verification questions for a claimant trying to prove ownership of a found item.
NEVER reveal the answer or hint at specific hidden details in the question itself.

Found Item Category: ${foundItem.aiExtractedMetadata.category}
Found Item Private/Hidden Details (ground truth): ${hiddenDetails || "None provided"}
Found Item Distinctive Marks: ${distinctiveMarks.join(", ") || "None"}
Lost Report Description: ${lostItem.rawDescription}

Return JSON array of 2-3 objects:
[{ "id": "q1", "question": "...", "targetAttribute": "hidden_detail" }]`;

      const resp = await ai.models.generateContent({
        model: GEMINI_PRO_MODEL,
        contents: prompt,
        config: { responseMimeType: "application/json" },
      });

      const parsed = JSON.parse(resp.text?.trim() || "[]");
      if (Array.isArray(parsed) && parsed.length >= 2) {
        return parsed.slice(0, 3);
      }
    } catch (err) {
      console.warn("[Agent 3 QuestionGen] Gemini failed, using deterministic question generator:", err);
    }
  }

  // Deterministic non-leading fallback questions
  const questions: VerificationQuestion[] = [];
  const lowerHidden = hiddenDetails.toLowerCase();

  if (lowerHidden.includes("wallpaper") || lowerHidden.includes("lock screen") || lowerHidden.includes("screen")) {
    questions.push({
      id: "q1",
      question: "What is displayed on the device's lock screen or wallpaper?",
      targetAttribute: "lock_screen",
    });
  } else if (lowerHidden.includes("pocket") || lowerHidden.includes("inside") || lowerHidden.includes("contents") || lowerHidden.includes("card")) {
    questions.push({
      id: "q1",
      question: "List any specific items, cards, or contents kept inside the item or its pockets.",
      targetAttribute: "internal_contents",
    });
  } else if (lowerHidden.includes("engrav") || lowerHidden.includes("initial") || lowerHidden.includes("name")) {
    questions.push({
      id: "q1",
      question: "Are there any engraved initials, names, or custom markings on the item? If so, what are they?",
      targetAttribute: "engraving",
    });
  } else {
    questions.push({
      id: "q1",
      question: "Describe any hidden or private identifying detail on or inside the item that isn't visible at first glance.",
      targetAttribute: "hidden_details",
    });
  }

  questions.push({
    id: "q2",
    question: "Describe any specific stickers, scratches, tags, or accessories attached to the item.",
    targetAttribute: "distinctive_marks",
  });

  questions.push({
    id: "q3",
    question: "Approximately where and at what time did you last have this item?",
    targetAttribute: "spatiotemporal_context",
  });

  return questions;
}

export interface VerificationEvaluationResult {
  trustScore: number;
  status: VerificationStatus;
  reasoning: string;
}

/**
 * Agent 3 (Step 2): Semantic Answer Evaluator
 * Approve >= 85%, Escalate 60% - 84%, Reject < 60%.
 */
export async function evaluateVerificationAnswers(
  lostItem: ItemReportRecord,
  foundItem: ItemReportRecord,
  questions: VerificationQuestion[],
  answers: VerificationAnswer[]
): Promise<VerificationEvaluationResult> {
  const hiddenDetails = extractHiddenDetailsText(foundItem);
  const groundTruth = [
    hiddenDetails,
    ...(foundItem.aiExtractedMetadata.distinctive_marks ?? []),
    foundItem.aiExtractedMetadata.brand ?? "",
    foundItem.locationName,
  ]
    .filter(Boolean)
    .join(" | ");

  const ai = getGeminiClient();
  if (ai) {
    try {
      const qaPairs = questions.map((q) => ({
        question: q.question,
        answer: answers.find((a) => a.questionId === q.id)?.answer ?? "",
      }));

      const prompt = `You are Agent 3 (Ownership Verification Gatekeeper).
Evaluate the claimant's answers semantically against the ground-truth metadata of the Found item.
Ground-Truth Hidden Details: ${hiddenDetails || "None"}
Ground-Truth Distinctive Marks: ${(foundItem.aiExtractedMetadata.distinctive_marks ?? []).join(", ") || "None"}
Found Location & Time: ${foundItem.locationName} at ${foundItem.incidentTimestamp}
Claimant Lost Report: ${lostItem.rawDescription}
Q&A Pairs: ${JSON.stringify(qaPairs)}

Return JSON:
{
  "trustScore": <integer 0-100>,
  "reasoning": "<concise explanation of match or discrepancy>"
}`;

      const resp = await ai.models.generateContent({
        model: GEMINI_PRO_MODEL,
        contents: prompt,
        config: { responseMimeType: "application/json" },
      });

      const parsed = JSON.parse(resp.text?.trim() || "{}");
      if (typeof parsed.trustScore === "number") {
        const trustScore = Math.max(0, Math.min(100, Math.round(parsed.trustScore)));
        const status: VerificationStatus =
          trustScore >= 85 ? "APPROVED" : trustScore >= 60 ? "ESCALATED" : "REJECTED";
        return {
          trustScore,
          status,
          reasoning: parsed.reasoning || "Evaluated by Gemini Verification Agent.",
        };
      }
    } catch (err) {
      console.warn("[Agent 3 Evaluator] Gemini failed, using semantic token overlap:", err);
    }
  }

  // Deterministic semantic token overlap evaluator
  const stopWords = new Set(["the", "and", "with", "that", "this", "from", "have", "has", "was", "are", "for", "near", "inside", "there"]);
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2 && !stopWords.has(t));

  const truthTokens = new Set(tokenize(groundTruth));
  const answerText = answers.map((a) => a.answer).join(" ");
  const answerTokens = tokenize(answerText);

  if (answerTokens.length === 0) {
    return {
      trustScore: 15,
      status: "REJECTED",
      reasoning: "No meaningful verification details were provided.",
    };
  }

  const hiddenTokens = tokenize(hiddenDetails);
  let hiddenHits = 0;
  for (const ht of hiddenTokens) {
    if (answerTokens.some((at) => at === ht || at.includes(ht) || ht.includes(at))) {
      hiddenHits++;
    }
  }

  const hiddenCoverage = hiddenTokens.length > 0 ? hiddenHits / Math.min(hiddenTokens.length, 6) : 0.7;

  let generalHits = 0;
  for (const at of answerTokens) {
    if (truthTokens.has(at)) generalHits++;
  }
  const generalCoverage = Math.min(1, generalHits / Math.max(3, Math.min(truthTokens.size, 8)));

  const trustScore = Math.round(Math.min(100, (hiddenCoverage * 0.7 + generalCoverage * 0.3) * 100));
  const status: VerificationStatus =
    trustScore >= 85 ? "APPROVED" : trustScore >= 60 ? "ESCALATED" : "REJECTED";

  return {
    trustScore,
    status,
    reasoning: `Matched ${hiddenHits} private ground-truth attributes (${Math.round(hiddenCoverage * 100)}% hidden-detail coverage) and ${generalHits} contextual markers.`,
  };
}
