"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app/shell";
import { ProductForm } from "@/components/food/product-form";

function NewFood() {
  const sp = useSearchParams();
  const router = useRouter();
  const barcode = sp.get("barcode");
  return (
    <div>
      <PageHeader title="New food" subtitle="Enter values from the package label" back="/foods" />
      <div className="px-5">
        <ProductForm mode="manual" draft={{ barcodes: barcode ? [barcode] : [], servingUnit: "g" }} onSaved={({ productId }) => router.replace(`/foods/${productId}?log=1`)} />
      </div>
    </div>
  );
}
export default function Page() {
  return <Suspense><NewFood /></Suspense>;
}
