import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";

function getKey(): Buffer {
  const secret = process.env.METADATA_ENCRYPTION_KEY || "dev-secret-key-change-in-production-32bytes";
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptPrivateMetadata(payload: Record<string, unknown>): {
  encrypted: string;
  hash: string;
} {
  const plaintext = JSON.stringify(payload);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, encrypted]).toString("base64");
  const hash = crypto.createHash("sha256").update(plaintext).digest("hex");
  return { encrypted: combined, hash };
}

export function decryptPrivateMetadata<T = Record<string, unknown>>(encryptedPayload: string): T | null {
  try {
    const buf = Buffer.from(encryptedPayload, "base64");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export interface RedactionResult {
  redactedText: string;
  redactedFields: string[];
}

/**
 * Redacts sensitive PII (credit card digits, SSNs, student/national IDs, emails, phone numbers)
 * from public-facing descriptions while recording what types were redacted.
 */
export function redactPII(input: string): RedactionResult {
  let redactedText = input;
  const redactedFields: string[] = [];

  const patterns: Array<{ label: string; regex: RegExp; replacement: string }> = [
    {
      label: "card_number",
      regex: /\b(?:\d[ -]*?){13,16}\b/g,
      replacement: "[REDACTED CARD]",
    },
    {
      label: "ssn",
      regex: /\b\d{3}-\d{2}-\d{4}\b/g,
      replacement: "[REDACTED ID]",
    },
    {
      label: "student_or_serial_id",
      regex: /\b(?:ID|SID|Serial|SN|Passport)[:#\s-]*[A-Z0-9]{5,14}\b/gi,
      replacement: "[REDACTED ID]",
    },
    {
      label: "email",
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z]{2,}\b/gi,
      replacement: "[REDACTED EMAIL]",
    },
    {
      label: "phone",
      regex: /\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})\b/g,
      replacement: "[REDACTED PHONE]",
    },
  ];

  for (const { label, regex, replacement } of patterns) {
    if (regex.test(redactedText)) {
      redactedFields.push(label);
      redactedText = redactedText.replace(regex, replacement);
    }
  }

  return { redactedText, redactedFields };
}
