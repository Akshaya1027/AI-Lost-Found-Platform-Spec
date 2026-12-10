"use client";

import { useEffect, useState } from "react";
import { MapPin, Lock, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ItemReportRecord } from "@/lib/agents/types";

export default function PublicFeedPage() {
  const [reports, setReports] = useState<ItemReportRecord[]>([]);
  const [filterType, setFilterType] = useState<"ALL" | "LOST" | "FOUND">("ALL");
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/reports?scope=public")
      .then((r) => r.json())
      .then((data) => setReports(data.reports || []))
      .catch(() => {});
  }, []);

  const filtered = reports.filter((r) => {
    if (filterType !== "ALL" && r.type !== filterType) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        r.rawDescription.toLowerCase().includes(q) ||
        r.locationName.toLowerCase().includes(q) ||
        r.aiExtractedMetadata.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Public Live Feed</h1>
          <p className="text-sm text-slate-600">
            Anonymized Found items &amp; Lost alerts. Private verification details and PII are redacted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search items, brands, zones..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          {(["ALL", "FOUND", "LOST"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                filterType === t
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <Card key={item.id} className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <Badge variant={item.type === "FOUND" ? "success" : "warning"}>{item.type}</Badge>
                <Badge variant="outline">{item.aiExtractedMetadata.category}</Badge>
              </div>
              <CardTitle className="pt-2 text-base">{item.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-600">
              <p className="line-clamp-3">{item.rawDescription}</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge>{item.aiExtractedMetadata.color_primary}</Badge>
                {item.aiExtractedMetadata.brand && <Badge>{item.aiExtractedMetadata.brand}</Badge>}
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {item.locationName}
                </span>
                <span className="flex items-center gap-1 text-emerald-700">
                  <Lock className="h-3 w-3" />
                  Hidden Clues Protected
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
