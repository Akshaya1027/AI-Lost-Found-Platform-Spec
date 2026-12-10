# Lost & Found Detective — AI-Powered Agentic Lost & Found Platform

A full-stack, Next.js 15 + TypeScript + Prisma (`pgvector`) + Gemini 2.5 platform that autonomously bridges Lost Reports and Found Submissions using a **4-Agent Coordinated State Machine**.

## Architecture

1. **Agent 1: Multimodal Intake & Enrichment (`src/lib/agents/intakeAgent.ts`)**
   - Extracts `category`, `brand`, `color_primary`, `color_secondary`, `material`, and `distinctive_marks` via Gemini 2.5 Flash Vision (with deterministic fallback when `GEMINI_API_KEY` is unset).
   - Redacts sensitive PII (cards, SSNs, student IDs, emails, phones) from public listings (`src/lib/crypto.ts`).
   - Encrypts `privateMetadata` using AES-256-GCM and generates 768-dim embeddings (`text-embedding-004`).

2. **Agent 2: Spatiotemporal & Semantic Matching (`src/lib/agents/matchingAgent.ts`)**
   - Composite Score: `50%` Semantic Similarity + `25%` Attribute Exact Match + `15%` Haversine Spatial Proximity + `10%` Temporal Plausibility.
   - Thresholds: `>= 80%` triggers Agent 3 immediately; `55%–79%` queues for probable review; `< 55%` stays indexed.

3. **Agent 3: Ownership Verification Gatekeeper (`src/lib/agents/verificationAgent.ts`)**
   - Generates 2–3 non-leading verification questions from hidden Found metadata.
   - Evaluates claimant responses (`>= 85%` Approved, `60%–84%` Escalated to Security Admin, `< 60%` Rejected).

4. **Agent 4: Recovery & Handover Coordinator (`src/lib/agents/handoverAgent.ts`)**
   - Selects the nearest Safe Drop-off Point and issues a 6-digit Handover PIN + QR Token (`LF-PASS-...`).
   - Closes the loop to `RESOLVED` when scanned/entered in the Admin Operations Center.

## Quick Start

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

Open `http://localhost:3000` to access:
- `/report/lost` & `/report/found` — Smart AI Intake Forms
- `/dashboard` — User Recovery Dashboard, Verification Modal & QR/PIN Pass
- `/feed` — Public Anonymized Live Feed
- `/admin` — Security Operations Center & QR/PIN Scanner

## End-to-End Verification

Run the included verification suite:
```bash
python3 scripts/verify_e2e.py
```
