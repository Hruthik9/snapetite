"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Segmented, Skeleton } from "@/components/ui/misc";
import { useProfile } from "@/lib/client/hooks";
import { api, errorMessage } from "@/lib/client/api";
import { ACTIVITY_LABELS, type ActivityLevel, type GoalType, type Sex } from "@/lib/nutrition/goals";
import { CM_PER_IN, KG_PER_LB, today } from "@/lib/utils";

export default function EditProfilePage() {
  const p = useProfile();
  if (p.isLoading) {
    return (
      <div>
        <PageHeader title="Edit profile" back="/profile" />
        <div className="px-5"><Skeleton className="h-64 w-full rounded-[24px]" /></div>
      </div>
    );
  }
  return <EditProfileForm profile={p.data?.profile ?? null} imperial={p.data?.preferences?.unit_system === "imperial"} />;
}

function EditProfileForm({ profile, imperial }: { profile: Record<string, unknown> | null; imperial: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [units, setUnits] = useState<"metric" | "imperial">(imperial ? "imperial" : "metric");
  const h = (profile?.height_cm as number | null) ?? null;
  const w = (profile?.weight_kg as number | null) ?? null;
  const tw = (profile?.target_weight_kg as number | null) ?? null;

  const [displayName, setDisplayName] = useState((profile?.display_name as string) ?? "");
  const [sex, setSex] = useState<Sex | "">(((profile?.sex as Sex) ?? "") as Sex | "");
  const [birthDate, setBirthDate] = useState((profile?.birth_date as string) ?? "");
  const [heightCm, setHeightCm] = useState(h ? String(Math.round(h)) : "");
  const [heightFt, setHeightFt] = useState(h ? String(Math.floor(h / CM_PER_IN / 12)) : "");
  const [heightIn, setHeightIn] = useState(h ? String(Math.round((h / CM_PER_IN) % 12)) : "");
  const [weight, setWeight] = useState(w ? String(Math.round((imperial ? w / KG_PER_LB : w) * 10) / 10) : "");
  const [targetWeight, setTargetWeight] = useState(tw ? String(Math.round((imperial ? tw / KG_PER_LB : tw) * 10) / 10) : "");
  const [activity, setActivity] = useState<ActivityLevel | "">(((profile?.activity_level as ActivityLevel) ?? "") as ActivityLevel | "");
  const [goal, setGoal] = useState<GoalType | "">(((profile?.goal_type as GoalType) ?? "") as GoalType | "");
  const [busy, setBusy] = useState(false);

  const wUnit = units === "metric" ? "kg" : "lb";

  function switchUnits(next: "metric" | "imperial") {
    if (next === units) return;
    if (next === "imperial") {
      const cm = Number(heightCm);
      if (cm > 0) {
        const totalIn = cm / CM_PER_IN;
        setHeightFt(String(Math.floor(totalIn / 12)));
        setHeightIn(String(Math.round(totalIn % 12)));
      }
      if (Number(weight) > 0) setWeight(String(Math.round((Number(weight) / KG_PER_LB) * 10) / 10));
      if (Number(targetWeight) > 0) setTargetWeight(String(Math.round((Number(targetWeight) / KG_PER_LB) * 10) / 10));
    } else {
      const ft = Number(heightFt) || 0;
      const inch = Number(heightIn) || 0;
      if (ft > 0 || inch > 0) setHeightCm(String(Math.round((ft * 12 + inch) * CM_PER_IN)));
      if (Number(weight) > 0) setWeight(String(Math.round(Number(weight) * KG_PER_LB * 10) / 10));
      if (Number(targetWeight) > 0) setTargetWeight(String(Math.round(Number(targetWeight) * KG_PER_LB * 10) / 10));
    }
    setUnits(next);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cm = units === "metric" ? (heightCm ? Number(heightCm) : null) : ((Number(heightFt) || 0) * 12 + (Number(heightIn) || 0)) * CM_PER_IN || null;
    const kg = weight ? (units === "metric" ? Number(weight) : Number(weight) * KG_PER_LB) : null;
    const targetKg = targetWeight ? (units === "metric" ? Number(targetWeight) : Number(targetWeight) * KG_PER_LB) : null;
    if (cm !== null && (cm < 90 || cm > 260)) return toast.error("Height must be 90–260 cm");
    if (kg !== null && (kg < 25 || kg > 400)) return toast.error("Weight must be 25–400 kg");
    if (targetKg !== null && (targetKg < 25 || targetKg > 400)) return toast.error("Target weight must be 25–400 kg");

    setBusy(true);
    try {
      await api("/api/profile", {
        method: "PATCH",
        json: {
          displayName: displayName.trim() || null,
          sex: sex || null,
          birthDate: birthDate || null,
          heightCm: cm ? Math.round(cm * 10) / 10 : null,
          weightKg: kg ? Math.round(kg * 10) / 10 : null,
          targetWeightKg: targetKg ? Math.round(targetKg * 10) / 10 : null,
          activityLevel: activity || null,
          goalType: goal || null,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      await api("/api/preferences", { method: "PATCH", json: { unitSystem: units } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["profile"] }), qc.invalidateQueries({ queryKey: ["daily"] })]);
      toast.success("Profile updated");
      router.replace("/profile");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Edit profile" subtitle="Update your details without redoing setup" back="/profile" />
      <form onSubmit={save} className="space-y-4 px-5 pb-10">
        <Card>
          <CardContent className="space-y-4">
            <Field label="Name">
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your first name" maxLength={80} />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Units</span>
              <Segmented className="w-48" value={units} onChange={switchUnits} options={[{ value: "metric", label: "Metric" }, { value: "imperial", label: "Imperial" }]} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sex at birth">
                <NativeSelect value={sex} onChange={(e) => setSex(e.target.value as Sex | "")}>
                  <option value="">Not set</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </NativeSelect>
              </Field>
              <Field label="Date of birth">
                <Input type="date" max={today()} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
              </Field>
            </div>
            {units === "metric" ? (
              <Field label="Height (cm)">
                <Input inputMode="decimal" className="num" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="175" />
              </Field>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Height (ft)"><Input inputMode="numeric" className="num" value={heightFt} onChange={(e) => setHeightFt(e.target.value)} placeholder="5" /></Field>
                <Field label="(in)"><Input inputMode="numeric" className="num" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} placeholder="9" /></Field>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Current weight (${wUnit})`}>
                <Input inputMode="decimal" className="num" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </Field>
              <Field label={`Goal weight (${wUnit})`}>
                <Input inputMode="decimal" className="num" value={targetWeight} onChange={(e) => setTargetWeight(e.target.value)} placeholder="Optional" />
              </Field>
            </div>
            <Field label="Activity level">
              <NativeSelect value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel | "")}>
                <option value="">Not set</option>
                {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((a) => (
                  <option key={a} value={a}>{ACTIVITY_LABELS[a].label}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Goal">
              <NativeSelect value={goal} onChange={(e) => setGoal(e.target.value as GoalType | "")}>
                <option value="">Not set</option>
                <option value="lose">Lose weight</option>
                <option value="maintain">Maintain weight</option>
                <option value="gain">Gain weight</option>
                <option value="custom">Custom targets</option>
              </NativeSelect>
            </Field>
          </CardContent>
        </Card>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save changes</Button>
        <Button type="button" variant="outline" className="w-full" asChild>
          <Link href="/onboarding"><Sparkles className="h-4 w-4" /> Open guided setup wizard</Link>
        </Button>
      </form>
    </div>
  );
}
