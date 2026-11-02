"use client";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/shell";
import { Alert, Skeleton } from "@/components/ui/misc";
import { GoalsEditor, profileToGoalInput } from "@/components/app/goals-editor";
import { useProfile } from "@/lib/client/hooks";

export default function GoalsPage() {
  const p = useProfile();
  const qc = useQueryClient();
  const g = p.data?.goals as Record<string, number> | null | undefined;
  const input = profileToGoalInput(p.data?.profile);
  return (
    <div>
      <PageHeader title="Nutrition goals" subtitle="Applies from today; past days keep their targets" back="/profile" />
      <div className="space-y-4 px-5">
        {p.isLoading ? <Skeleton className="h-96 w-full rounded-3xl" /> : (
          <>
            {!input && <Alert tone="info">Complete your <Link href="/onboarding" className="font-semibold underline">profile</Link> to get an estimate, or enter custom targets below.</Alert>}
            <GoalsEditor
              key={String(g?.calorie_target_kcal ?? "none")}
              input={input}
              current={g ? { calorieTargetKcal: g.calorie_target_kcal, proteinG: g.protein_g, carbsG: g.carbs_g, fatG: g.fat_g, fiberG: g.fiber_g, sodiumMg: g.sodium_mg } : null}
              onSaved={() => { qc.invalidateQueries({ queryKey: ["profile"] }); qc.invalidateQueries({ queryKey: ["daily"] }); }}
            />
          </>
        )}
      </div>
    </div>
  );
}
