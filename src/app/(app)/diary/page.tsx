import { Suspense } from "react";
import { DiaryDay } from "./day";
export const metadata = { title: "Diary" };
export default function Page() {
  return <Suspense><DiaryDay /></Suspense>;
}
