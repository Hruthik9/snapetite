"use client";
import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/shell";
import { Alert, Skeleton } from "@/components/ui/misc";
import { RecipeEditor } from "@/components/food/recipe-editor";
import { api, errorMessage } from "@/lib/client/api";
import type { RecipeDetail } from "../page";
import type { FoodRef } from "@/lib/types";

export default function EditRecipe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useQuery({ queryKey: ["recipe", id], queryFn: () => api<RecipeDetail>(`/api/recipes/${id}`), staleTime: 0 });
  const r = q.data;
  return (
    <div>
      <PageHeader title="Edit recipe" back={`/recipes/${id}`} />
      <div className="px-5">
        {q.isLoading && <Skeleton className="h-96 w-full rounded-3xl" />}
        {q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {r && (
          <RecipeEditor
            draft={{
              id,
              name: r.name,
              servings: r.servings,
              cookedWeightG: r.cookedWeightG,
              instructions: r.instructions,
              sourceUrl: r.sourceUrl,
              ingredients: r.ingredients.map((i) => {
                const ref: FoodRef | null = i.productId ? { kind: "product", productId: i.productId } : i.sourceCode === "usda" && i.sourceRecordId ? { kind: "usda", fdcId: i.sourceRecordId } : null;
                return { id: i.id, name: i.name, ref, quantity: i.quantity, unit: i.unit, grams: i.grams, nutrients: i.nutrients, preparation: i.preparation, sourceCode: i.sourceCode, verification: i.verification, status: ref ? "ok" : "unmatched" };
              }),
            }}
          />
        )}
      </div>
    </div>
  );
}
