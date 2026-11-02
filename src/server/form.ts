import "server-only";
import type { NextRequest } from "next/server";
import { ApiError } from "./http";
import { MAX_UPLOAD_BYTES } from "./images";

/** Parse multipart uploads with an overall size guard. */
export async function readForm(req: NextRequest, maxFiles = 1) {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES * maxFiles + 64 * 1024) throw new ApiError(413, "payload_too_large", "Upload is too large");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "invalid_form", "Expected multipart/form-data");
  }
  const files = form.getAll("image").filter((f): f is File => f instanceof File);
  if (files.length > maxFiles) throw new ApiError(400, "too_many_files", `At most ${maxFiles} image(s)`);
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v.trim().slice(0, 20000) : null;
  };
  return { files, text };
}
