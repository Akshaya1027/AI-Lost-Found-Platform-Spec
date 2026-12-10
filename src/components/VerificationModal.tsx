"use client";

import { useState } from "react";
import { ShieldCheck, Loader2, X } from "lucide-react";
import { VerificationSessionRecord } from "@/lib/agents/types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Textarea } from "./ui/input";

interface VerificationModalProps {
  verification: VerificationSessionRecord;
  itemTitle: string;
  onClose: () => void;
  onCompleted: () => void;
}

export function VerificationModal({
  verification,
  itemTitle,
  onClose,
  onCompleted,
}: VerificationModalProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    status: string;
    trustScore: number | null;
    reasoning: string | null;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        verificationId: verification.id,
        answers: verification.questions.map((q) => ({
          questionId: q.id,
          answer: answers[q.id] || "",
        })),
      };
      const res = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.verification) {
        setResult({
          status: data.verification.status,
          trustScore: data.verification.trustScore,
          reasoning: data.verification.evaluationReasoning,
        });
        onCompleted();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <Badge variant="purple" className="mb-1.5">
              Agent 3: Ownership Verification Challenge
            </Badge>
            <h2 className="text-lg font-bold text-slate-900">Verify Ownership: {itemTitle}</h2>
            <p className="text-xs text-slate-500">
              Answer these non-leading security questions derived from hidden item metadata.
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-4 ${
                result.status === "APPROVED"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : result.status === "ESCALATED"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-red-200 bg-red-50 text-red-900"
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span>Verification Result: {result.status}</span>
                <span>Trust Score: {result.trustScore}%</span>
              </div>
              <p className="mt-2 text-sm">{result.reasoning}</p>
            </div>
            <div className="flex justify-end">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {verification.questions.map((q, idx) => (
              <div key={q.id}>
                <label className="mb-1.5 block text-sm font-medium text-slate-800">
                  {idx + 1}. {q.question}
                </label>
                <Textarea
                  placeholder="Provide specific details..."
                  value={answers[q.id] || ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  required
                  className="min-h-[72px]"
                />
              </div>
            ))}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Evaluating...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Submit Answers
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
