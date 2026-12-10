import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!client) {
    client = new GoogleGenAI({ apiKey });
  }
  return client;
}

export const GEMINI_FLASH_MODEL = "gemini-2.5-flash";
export const GEMINI_PRO_MODEL = "gemini-2.5-pro";
export const GEMINI_EMBEDDING_MODEL = "text-embedding-004";

/**
 * Generates a 768-dim embedding via Gemini text-embedding-004,
 * or falls back to a deterministic semantic bag-of-n-grams 768-dim unit vector
 * when GEMINI_API_KEY is not configured.
 */
export async function generateEmbedding768(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: text,
      });
      const values = response.embeddings?.[0]?.values;
      if (values && values.length === 768) {
        return values;
      }
    } catch (err) {
      console.warn("[Gemini Embedding] Falling back to local semantic vector:", err);
    }
  }
  return deterministicSemanticEmbedding(text, 768);
}

/**
 * Deterministic 768-dim normalized projection using character trigrams and word tokens.
 * Preserves high cosine similarity for overlapping attributes, brands, colors, and descriptions.
 */
export function deterministicSemanticEmbedding(text: string, dims = 768): number[] {
  const vec = new Float64Array(dims);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const tokens = normalized.split(/\s+/).filter((t) => t.length > 1);

  const addFeature = (feature: string, weight: number) => {
    let h1 = 2166136261;
    let h2 = 16777619;
    for (let i = 0; i < feature.length; i++) {
      const c = feature.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = Math.imul(h2 ^ (c * 31), 2166136261);
    }
    const idx = Math.abs(h1) % dims;
    const sign = (h2 & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (const token of tokens) {
    addFeature(`w:${token}`, 2.5);
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        addFeature(`tri:${token.slice(i, i + 3)}`, 0.8);
      }
    }
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    addFeature(`bi:${tokens[i]}_${tokens[i + 1]}`, 1.5);
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;

  const result = new Array<number>(dims);
  for (let i = 0; i < dims; i++) {
    result[i] = Number((vec[i] / norm).toFixed(6));
  }
  return result;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}
