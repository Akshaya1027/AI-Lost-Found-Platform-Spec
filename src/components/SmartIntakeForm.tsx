"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Upload, Lock, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { CampusZone, ExtractedItemMetadata, ItemType } from "@/lib/agents/types";
import { CampusMapPicker } from "./CampusMapPicker";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input, Textarea } from "./ui/input";

interface SmartIntakeFormProps {
  type: ItemType;
}

export function SmartIntakeForm({ type }: SmartIntakeFormProps) {
  const router = useRouter();
  const [zones, setZones] = useState<CampusZone[]>([]);
  const [title, setTitle] = useState("");
  const [rawDescription, setRawDescription] = useState("");
  const [hiddenDetails, setHiddenDetails] = useState("");
  const [locationName, setLocationName] = useState("Main Library & Study Commons");
  const [zoneId, setZoneId] = useState("zone-lib");
  const [latitude, setLatitude] = useState(37.4275);
  const [longitude, setLongitude] = useState(-122.1697);
  const [incidentTimestamp, setIncidentTimestamp] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [images, setImages] = useState<Array<{ name: string; mimeType: string; data: string; preview: string }>>([]);
  const [aiPreview, setAiPreview] = useState<ExtractedItemMetadata | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/reports")
      .then((r) => r.json())
      .then((data) => {
        if (data.organization?.zones?.length) {
          setZones(data.organization.zones);
          const first = data.organization.zones[0];
          setZoneId(first.id);
          setLatitude(first.lat);
          setLongitude(first.lng);
          setLocationName(first.name);
        }
      })
      .catch(() => {});
  }, []);

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const loaded: Array<{ name: string; mimeType: string; data: string; preview: string }> = [];

    for (const file of Array.from(files).slice(0, 3)) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(",")[1] || "";
      loaded.push({
        name: file.name,
        mimeType: file.type || "image/jpeg",
        data: base64,
        preview: dataUrl,
      });
    }
    setImages(loaded);
    await runAiAutoFill(loaded);
  };

  const runAiAutoFill = async (
    imageList = images,
    descOverride = rawDescription
  ) => {
    setAnalyzing(true);
    try {
      const res = await fetch("/api/intake/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          title,
          rawDescription: descOverride || "Uploaded item photo for visual analysis.",
          imageBase64List: imageList.map((i) => ({ mimeType: i.mimeType, data: i.data })),
        }),
      });
      const data = await res.json();
      if (data.extractedMetadata) {
        setAiPreview(data.extractedMetadata);
        if (!title && data.suggestedTitle) {
          setTitle(data.suggestedTitle);
        }
      }
    } catch {
      // Non-blocking preview
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (rawDescription.trim().length < 5) {
      setError("Please provide at least a short description of the item.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          userId: type === "LOST" ? "user-owner-1" : "user-finder-1",
          title: title || undefined,
          rawDescription,
          hiddenDetails: hiddenDetails || undefined,
          imageBase64List: images.map((i) => ({ mimeType: i.mimeType, data: i.data })),
          imageUrls: images.map((i) => i.preview),
          locationName,
          latitude,
          longitude,
          zoneId,
          incidentTimestamp: new Date(incidentTimestamp).toISOString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit report");
        setSubmitting(false);
        return;
      }
      router.push(`/dashboard?created=${data.report.id}&matches=${data.matches?.length ?? 0}`);
    } catch {
      setError("Network error while submitting report");
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Badge variant={type === "LOST" ? "warning" : "success"} className="mb-2">
          {type === "LOST" ? "Lost Item Report" : "Found Item Submission"}
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {type === "LOST" ? "Report a Lost Item" : "Submit a Found Item"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Agent 1 will automatically extract attributes, redact sensitive PII, and trigger autonomous matching.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Upload className="h-4 w-4 text-blue-600" />
              1. Photo Upload &amp; Instant AI Auto-Fill
            </CardTitle>
            <CardDescription>
              Upload up to 3 photos. Gemini Vision detects category, brand, color, and distinctive marks.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center transition hover:border-blue-400 hover:bg-blue-50/30">
              <Upload className="mb-2 h-6 w-6 text-slate-400" />
              <span className="text-sm font-medium text-slate-700">
                Drag &amp; drop photos or click to browse
              </span>
              <span className="mt-1 text-xs text-slate-500">PNG, JPG, WEBP up to 5MB</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files)}
              />
            </label>

            {images.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {images.map((img, idx) => (
                  <img
                    key={idx}
                    src={img.preview}
                    alt={img.name}
                    className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
                  />
                ))}
              </div>
            )}

            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runAiAutoFill()}
                disabled={analyzing}
              >
                {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-blue-600" />}
                {analyzing ? "Analyzing with Agent 1..." : "Run AI Attribute Auto-Fill"}
              </Button>
            </div>

            {aiPreview && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs">
                <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-blue-900">
                  <CheckCircle2 className="h-4 w-4 text-blue-600" />
                  Agent 1 Extracted Attributes
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>Category: {aiPreview.category}</Badge>
                  <Badge>Color: {aiPreview.color_primary}</Badge>
                  {aiPreview.brand && <Badge>Brand: {aiPreview.brand}</Badge>}
                  {aiPreview.material && <Badge>Material: {aiPreview.material}</Badge>}
                  {aiPreview.distinctive_marks.map((m, i) => (
                    <Badge key={i} variant="purple">
                      Mark: {m}
                    </Badge>
                  ))}
                  {aiPreview.pii_redacted_types && aiPreview.pii_redacted_types.length > 0 && (
                    <Badge variant="danger">
                      PII Redacted: {aiPreview.pii_redacted_types.join(", ")}
                    </Badge>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Item Details &amp; Private Verification Clues</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Item Title</label>
              <Input
                placeholder={type === "LOST" ? "e.g., Blue Herschel Backpack with Stickers" : "e.g., Blue Backpack found near Study Commons"}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Public Description <span className="text-red-500">*</span>
              </label>
              <Textarea
                placeholder="Describe visible features, brand, color, stickers, or where it was last seen. Any phone numbers, emails, or ID numbers are automatically redacted."
                value={rawDescription}
                onChange={(e) => setRawDescription(e.target.value)}
                required
              />
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="mb-1.5 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-sm font-semibold text-emerald-950">
                  <Lock className="h-4 w-4 text-emerald-700" />
                  Private Distinguishing Details
                </label>
                <Badge variant="success">Encrypted &amp; Hidden from Public</Badge>
              </div>
              <p className="mb-2 text-xs text-emerald-800">
                Never shown in the public feed. Used exclusively by Agent 3 (Ownership Verification) to verify the true owner.
              </p>
              <Textarea
                placeholder={
                  type === "FOUND"
                    ? "e.g., Laptop lock screen shows a Golden Retriever; front pocket contains a red USB-C drive and calculus notebook."
                    : "e.g., Inside pocket has a red SanDisk USB drive and my engraved initials 'J.M.' on the zipper pull."
                }
                value={hiddenDetails}
                onChange={(e) => setHiddenDetails(e.target.value)}
                className="bg-white"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Spatiotemporal Context</CardTitle>
            <CardDescription>Helps Agent 2 compute Haversine proximity and temporal plausibility.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CampusMapPicker
              zones={zones}
              selectedZoneId={zoneId}
              latitude={latitude}
              longitude={longitude}
              onSelect={(zId, lat, lng, zName) => {
                setZoneId(zId);
                setLatitude(lat);
                setLongitude(lng);
                setLocationName(zName);
              }}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Specific Location Name</label>
                <Input
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  {type === "LOST" ? "Approximate Time Lost" : "Time Found"}
                </label>
                <Input
                  type="datetime-local"
                  value={incidentTimestamp}
                  onChange={(e) => setIncidentTimestamp(e.target.value)}
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Running 4-Agent Pipeline...
              </>
            ) : (
              `Submit ${type === "LOST" ? "Lost Report" : "Found Item"}`
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
