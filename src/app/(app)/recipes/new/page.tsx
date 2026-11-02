"use client";
import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Camera, Link2, Type, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Segmented, Alert } from "@/components/ui/misc";
import { UploadButton } from "@/components/scan/camera";
import { RecipeEditor } from "@/components/food/recipe-editor";
import { upload, errorMessage } from "@/lib/client/api";
import { emptyNutrients } from "@/lib/nutrition/nutrients";

type Tab = "photo" | "url" | "text" | "manual";

export default function NewRecipe() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("photo");
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function analyze() {
    const fd = new FormData();
    if (tab === "photo") {
      if (!files.length) return toast.error("Add at least one photo");
      files.forEach((f) => fd.append("image", f));
    } else if (tab === "url") {
      if (!/^https?:\/\//.test(url)) return toast.error("Enter a full URL starting with https://");
      fd.append("url", url);
    } else {
      if (text.trim().length < 5) return toast.error("Type the ingredients, one per line");
      fd.append("text", text);
    }
    setBusy(true);
    try {
      const r = await upload<{ scanId: string }>("/api/recipes/analyze", fd);
      router.push(`/scan/job/${r.scanId}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="New recipe" subtitle="We extract ingredients and compute nutrition per serving" back="/recipes" />
      <div className="space-y-4 px-5">
        <Segmented value={tab} onChange={setTab} options={[{ value: "photo", label: <span className="inline-flex items-center gap-1"><Camera className="h-3.5 w-3.5" />Photo</span> }, { value: "url", label: <span className="inline-flex items-center gap-1"><Link2 className="h-3.5 w-3.5" />URL</span> }, { value: "text", label: <span className="inline-flex items-center gap-1"><Type className="h-3.5 w-3.5" />Text</span> }, { value: "manual", label: "Manual" }]} />
        {tab === "manual" ? (
          <RecipeEditor draft={{ name: "", servings: 4, servingsStated: true, ingredients: [{ name: "Ingredient", ref: null, quantity: 100, unit: "g", nutrients: emptyNutrients(), status: "unmatched", message: "Pick a food for this ingredient." }] }} />
        ) : (
          <>
            <Card><CardContent className="space-y-4">
              {tab === "photo" && (
                <>
                  <p className="text-sm text-fg-muted">Photograph a cookbook page, a screenshot of a recipe, or the dish itself (up to 3 photos).</p>
                  <div className="grid grid-cols-3 gap-2">
                    {files.map((f, i) => (
                      <div key={i} className="relative aspect-square overflow-hidden rounded-2xl bg-muted">
                        <Image src={URL.createObjectURL(f)} alt="" fill className="object-cover" unoptimized />
                        <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white" aria-label="Remove photo"><X className="h-3.5 w-3.5" /></button>
                      </div>
                    ))}
                    {files.length < 3 && (
                      <UploadButton multiple onFile={(fs) => setFiles([...files, ...fs].slice(0, 3))} className="grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-border text-fg-muted"><Camera className="h-6 w-6" /></UploadButton>
                    )}
                  </div>
                </>
              )}
              {tab === "url" && <Field label="Recipe URL" hint="Most recipe sites work (we read their structured recipe data)."><Input type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>}
              {tab === "text" && <Field label="Ingredients" hint="One per line, e.g. “2 cups cooked rice”. Include servings if you know them."><Textarea className="min-h-48" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Serves 4\n500 g chicken breast\n2 cups white rice, cooked\n1 tbsp olive oil"} /></Field>}
            </CardContent></Card>
            <Alert tone="info">Nutrition comes from USDA records matched to each ingredient — you can review and change every match before saving.</Alert>
            <Button size="lg" className="w-full" onClick={analyze} loading={busy}>Analyze recipe</Button>
          </>
        )}
      </div>
    </div>
  );
}
