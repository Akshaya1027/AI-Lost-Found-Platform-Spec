import { encryptPrivateMetadata, redactPII } from "@/lib/crypto";
import { GEMINI_FLASH_MODEL, generateEmbedding768, getGeminiClient } from "./gemini";
import { ExtractedItemMetadata, ItemType, PrivateItemMetadata } from "./types";

export interface IntakeInput {
  type: ItemType;
  title?: string;
  rawDescription: string;
  imageBase64List?: Array<{ mimeType: string; data: string }>;
  hiddenDetails?: string;
}

export interface IntakeOutput {
  suggestedTitle: string;
  publicDescription: string;
  extractedMetadata: ExtractedItemMetadata;
  privateMetadata: PrivateItemMetadata | null;
  embedding: number[];
}

const KNOWN_CATEGORIES = [
  { key: "Electronics", terms: ["laptop", "macbook", "phone", "iphone", "airpods", "ipad", "charger", "headphones", "camera", "kindle", "watch"] },
  { key: "Bags & Backpacks", terms: ["backpack", "bag", "tote", "duffel", "purse", "satchel", "briefcase", "sleeve"] },
  { key: "Wallets & IDs", terms: ["wallet", "cardholder", "id card", "passport", "license", "badge", "purse"] },
  { key: "Keys", terms: ["key", "keys", "keychain", "fob", "lanyard", "carabiner"] },
  { key: "Apparel", terms: ["jacket", "hoodie", "coat", "sweater", "hat", "cap", "glasses", "sunglasses", "scarf"] },
  { key: "Books & Stationery", terms: ["notebook", "textbook", "book", "binder", "calculator", "pen"] },
  { key: "Bottles & Gear", terms: ["bottle", "hydro flask", "thermos", "umbrella", "tumbler"] },
];

const KNOWN_BRANDS = [
  "Apple", "Samsung", "Sony", "Bose", "Dell", "HP", "Lenovo", "Patagonia",
  "North Face", "Herschel", "Fjallraven", "Hydro Flask", "Yeti", "Nike",
  "Adidas", "Ray-Ban", "Anker", "Logitech", "JBL", "Canon",
];

const KNOWN_COLORS = [
  "Black", "Blue", "Navy", "White", "Silver", "Gray", "Grey", "Red",
  "Green", "Yellow", "Orange", "Purple", "Pink", "Brown", "Tan", "Gold",
];

const KNOWN_MATERIALS = [
  "Nylon", "Canvas", "Leather", "Silicone", "Aluminum", "Plastic", "Denim", "Cotton", "Stainless Steel",
];

function heuristicExtract(text: string): Omit<ExtractedItemMetadata, "pii_redacted_types"> {
  const lower = text.toLowerCase();

  let category = "Other";
  for (const c of KNOWN_CATEGORIES) {
    if (c.terms.some((t) => lower.includes(t))) {
      category = c.key;
      break;
    }
  }

  const brand = KNOWN_BRANDS.find((b) => lower.includes(b.toLowerCase())) ?? null;
  const foundColors = KNOWN_COLORS.filter((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(lower));
  const color_primary = foundColors[0] ?? "Unknown";
  const color_secondary = foundColors[1] ?? null;
  const material = KNOWN_MATERIALS.find((m) => lower.includes(m.toLowerCase())) ?? null;

  const distinctive_marks: string[] = [];
  const markMatch = text.match(/(?:sticker|scratch|dent|patch|keychain|engraving|pin|tag|logo)[^.;,]*/gi);
  if (markMatch) {
    for (const m of markMatch.slice(0, 4)) {
      distinctive_marks.push(m.trim());
    }
  }

  return {
    category,
    brand,
    color_primary,
    color_secondary,
    material,
    visible_serial_or_id: null,
    distinctive_marks,
    normalized_summary: text.trim().slice(0, 220),
  };
}

/**
 * Agent 1: Multimodal Intake & Enrichment Agent
 * - Runs Gemini 2.5 Flash Vision + JSON extraction when GEMINI_API_KEY is available
 * - Redacts sensitive PII from public listings
 * - Encrypts private/hidden details for Agent 3 verification
 * - Generates a 768-dim multimodal embedding
 */
export async function runIntakeAgent(input: IntakeInput): Promise<IntakeOutput> {
  const { redactedText, redactedFields } = redactPII(input.rawDescription);

  let extracted: ExtractedItemMetadata = {
    ...heuristicExtract(`${input.title ?? ""} ${redactedText}`),
    pii_redacted_types: redactedFields,
  };
  let suggestedTitle = input.title?.trim() || "";

  const ai = getGeminiClient();
  if (ai) {
    try {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        {
          text: `You are Agent 1 (Multimodal Intake & Enrichment) for a Lost & Found platform.
Analyze the item description and any attached images. Extract structured JSON with these exact keys:
{
  "suggestedTitle": "concise 4-7 word item title without PII",
  "category": "one of Electronics, Bags & Backpacks, Wallets & IDs, Keys, Apparel, Books & Stationery, Bottles & Gear, Other",
  "brand": "brand name or null",
  "color_primary": "primary color",
  "color_secondary": "secondary color or null",
  "material": "material or null",
  "visible_serial_or_id": "partially masked or null",
  "distinctive_marks": ["array of visible stickers, scratches, keychains, patches"],
  "normalized_summary": "clean 1-2 sentence normalized description without any PII",
  "inferred_hidden_details": "details visible only inside/private if FOUND item, else null"
}
Item Type: ${input.type}
User Title: ${input.title ?? "None"}
User Description (PII-redacted): ${redactedText}
Respond with valid JSON only.`,
        },
      ];

      if (input.imageBase64List?.length) {
        for (const img of input.imageBase64List.slice(0, 3)) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
        }
      }

      const resp = await ai.models.generateContent({
        model: GEMINI_FLASH_MODEL,
        contents: [{ role: "user", parts }],
        config: { responseMimeType: "application/json" },
      });

      const rawJson = resp.text?.trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson);
        extracted = {
          category: parsed.category || extracted.category,
          brand: parsed.brand ?? extracted.brand,
          color_primary: parsed.color_primary || extracted.color_primary,
          color_secondary: parsed.color_secondary ?? extracted.color_secondary,
          material: parsed.material ?? extracted.material,
          visible_serial_or_id: parsed.visible_serial_or_id ?? null,
          distinctive_marks: Array.isArray(parsed.distinctive_marks) ? parsed.distinctive_marks : extracted.distinctive_marks,
          normalized_summary: parsed.normalized_summary || redactedText,
          pii_redacted_types: redactedFields,
        };
        if (!suggestedTitle && parsed.suggestedTitle) {
          suggestedTitle = parsed.suggestedTitle;
        }
      }
    } catch (err) {
      console.warn("[Agent 1 Intake] Gemini extraction failed, using heuristic fallback:", err);
    }
  }

  if (!suggestedTitle) {
    const parts = [extracted.color_primary !== "Unknown" ? extracted.color_primary : "", extracted.brand ?? "", extracted.category];
    suggestedTitle = parts.filter(Boolean).join(" ").trim() || "Reported Item";
  }

  let privateMetadata: PrivateItemMetadata | null = null;
  const hidden = input.hiddenDetails?.trim();
  if (hidden) {
    const { encrypted, hash } = encryptPrivateMetadata({ hidden_details: hidden });
    privateMetadata = {
      hidden_details: hidden,
      encrypted,
      hash,
    };
  }

  const embeddingText = [
    suggestedTitle,
    extracted.category,
    extracted.brand ?? "",
    extracted.color_primary,
    extracted.color_secondary ?? "",
    extracted.material ?? "",
    extracted.distinctive_marks.join(", "),
    extracted.normalized_summary,
    redactedText,
  ]
    .filter(Boolean)
    .join(" | ");

  const embedding = await generateEmbedding768(embeddingText);

  return {
    suggestedTitle,
    publicDescription: redactedText,
    extractedMetadata: extracted,
    privateMetadata,
    embedding,
  };
}
