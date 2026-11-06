"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import type { Nutrients } from "@/lib/nutrition/nutrients";

export interface RangeResponse {
  from: string;
  to: string;
  days: { date: string; entries: number; mealsLogged: number; nutrients: Nutrients; goal: { kcal: number; protein: number; carbs: number; fat: number; fiber?: number | null } | null }[];
  weights: { date: string; weightKg: number }[];
  summary: {
    daysLogged: number; totalDays: number; avgCalories: number | null; avgProtein: number | null; avgCarbs: number | null; avgFat: number | null;
    avgFiber: number | null; avgSugar: number | null; avgSodium: number | null; calorieAdherencePct: number | null; proteinAdherencePct: number | null;
    avgMealsLogged: number | null; macroSplit: { protein: number; carbs: number; fat: number }; weightChangeKg: number | null;
  };
  insights: { id: string; tone: string; title: string; body: string }[];
}

export function useRange(from: string, to: string) {
  return useQuery({ queryKey: ["range", from, to], queryFn: () => api<RangeResponse>(`/api/analytics/range?from=${from}&to=${to}`) });
}
