import Link from "next/link";
import { ArrowRight, Brain, Compass, LockKeyhole, QrCode, Search, PlusCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const AGENTS = [
  {
    step: "Agent 1",
    title: "Multimodal Intake & Enrichment",
    desc: "Extracts category, brand, colors, and distinctive marks via Gemini Vision while redacting PII and generating 768-dim embeddings.",
    icon: Brain,
  },
  {
    step: "Agent 2",
    title: "Spatiotemporal & Semantic Matching",
    desc: "Combines pgvector cosine similarity (50%), attribute match (25%), Haversine proximity (15%), and temporal plausibility (10%).",
    icon: Compass,
  },
  {
    step: "Agent 3",
    title: "Ownership Verification Gatekeeper",
    desc: "Generates 2–3 non-leading security questions from hidden Found metadata and scores answers to prevent false claims.",
    icon: LockKeyhole,
  },
  {
    step: "Agent 4",
    title: "Recovery & Handover Coordinator",
    desc: "Schedules safe institutional drop-off points and issues a time-limited 6-digit PIN & QR Pass to close the recovery loop.",
    icon: QrCode,
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 px-6 py-12 text-white shadow-lg sm:px-10">
        <Badge className="mb-4 border-blue-400/30 bg-blue-500/20 text-blue-200">
          4-Agent Autonomous Lost &amp; Found Platform
        </Badge>
        <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">
          Reuniting lost items with their owners autonomously.
        </h1>
        <p className="mt-4 max-w-2xl text-base text-slate-300">
          Powered by multimodal vision analysis, spatiotemporal vector matching, anti-fraud ownership verification, and verified QR/PIN handover passes.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/report/lost">
            <Button size="lg" className="bg-blue-500 hover:bg-blue-400">
              <Search className="h-4 w-4" />
              Report a Lost Item
            </Button>
          </Link>
          <Link href="/report/found">
            <Button size="lg" variant="outline" className="border-slate-600 bg-slate-800/70 text-white hover:bg-slate-800">
              <PlusCircle className="h-4 w-4" />
              Submit a Found Item
            </Button>
          </Link>
          <Link href="/dashboard">
            <Button size="lg" variant="ghost" className="text-slate-200 hover:bg-white/10 hover:text-white">
              Open Dashboard
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      <section>
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">4-Agent Coordinated State Machine</h2>
            <p className="text-sm text-slate-600">Triggered automatically on every LostReport or FoundSubmission.</p>
          </div>
          <Link href="/feed" className="text-sm font-medium text-blue-600 hover:underline">
            Browse Live Feed →
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AGENTS.map((a) => {
            const Icon = a.icon;
            return (
              <Card key={a.step}>
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <Badge>{a.step}</Badge>
                    <Icon className="h-5 w-5 text-blue-600" />
                  </div>
                  <CardTitle className="text-base">{a.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-slate-600">{a.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
