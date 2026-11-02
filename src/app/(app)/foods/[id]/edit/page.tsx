"use client";
import { use } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/shell";
import { Alert, Skeleton } from "@/components/ui/misc";
import { ProductForm } from "@/components/food/product-form";
import { api, errorMessage } from "@/lib/client/api";
import type { FoodCandidate } from "@/lib/types";

export default function EditFood({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["food", id], queryFn: () => api<{ product: FoodCandidate; barcodes: { raw_value: string }[]; flavor: string | null }>(`/api/foods/${id}`), staleTime: 0 });
  const p = q.data?.product;
  return (
    <div>
      <PageHeader title="Edit food" subtitle={p ? `Editing version ${p.version}` : undefined} back={`/foods/${id}`} />
      <div className="px-5">
        {q.isLoading && <Skeleton className="h-96 w-full rounded-3xl" />}
        {q.isError && <Alert tone="danger">{errorMessage(q.error)}</Alert>}
        {p && (
          <>
            <Alert tone="info" className="mb-4">Changes create a new version. Existing diary entries keep their original values unless you recalculate them.</Alert>
            <ProductForm
              mode="edit"
              productId={id}
              expectedVersion={p.version}
              origin={{ sourceCode: p.sourceCode, verification: p.verification, sourceRecordId: p.sourceRecordId, sourceUrl: p.sourceUrl }}
              draft={{
                name: p.name, brand: p.brand, flavor: q.data?.flavor, category: p.category,
                barcodes: q.data?.barcodes.map((b) => b.raw_value) ?? [],
                servingSize: p.basis.servingSize, servingUnit: p.basis.servingUnit, servingLabel: p.basis.servingLabel,
                servingSizeG: p.basis.servingSizeG, servingSizeMl: p.basis.servingSizeMl, servingsPerContainer: p.basis.servingsPerContainer,
                densityGPerMl: p.basis.densityGPerMl, portions: p.basis.portions, nutrients: p.basis.nutrients,
                ingredientsText: p.ingredientsText, allergens: p.allergens, imageUrl: p.imageUrl,
              }}
              onSaved={() => {
                qc.invalidateQueries({ queryKey: ["food", id] });
                qc.invalidateQueries({ queryKey: ["food-versions", id] });
                qc.invalidateQueries({ queryKey: ["library"] });
                router.replace(`/foods/${id}`);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
