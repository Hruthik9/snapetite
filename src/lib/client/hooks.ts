"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "./api";
import { cacheDiary, cachedDiary, onQueueChange, queued, type QueuedOp } from "./offline-db";
import { sumNutrients } from "@/lib/nutrition/engine";
import type { DiaryEntry, Goals, MealType } from "@/lib/types";
import type { Nutrients } from "@/lib/nutrition/nutrients";

export function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function useQueue(): QueuedOp[] {
  const [ops, setOps] = useState<QueuedOp[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => queued().then((q) => alive && setOps(q)).catch(() => {});
    load();
    const off = onQueueChange(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return ops;
}

/** Diary entries for a date = server entries (cached for offline) + not-yet-synced local entries. */
export function useDiary(date: string) {
  const q = useQuery({
    queryKey: ["diary", date],
    queryFn: async () => {
      try {
        const entries = await api<DiaryEntry[]>(`/api/diary?date=${date}`);
        cacheDiary(date, entries).catch(() => {});
        return { entries, offline: false };
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 0) {
          return { entries: (await cachedDiary(date)) ?? [], offline: true };
        }
        throw e;
      }
    },
  });
  const ops = useQueue();
  const entries = useMemo(() => {
    const server = q.data?.entries ?? [];
    const known = new Set(server.map((e) => e.clientId));
    const pending = ops
      .filter((o): o is Extract<QueuedOp, { type: "log" }> => o.type === "log" && o.payload.date === date && !known.has(o.clientId))
      .map((o) => o.preview);
    return [...server, ...pending];
  }, [q.data, ops, date]);
  const pendingWaterMl = ops
    .filter((o): o is Extract<QueuedOp, { type: "water" }> => o.type === "water" && o.payload.date === date)
    .reduce((s, o) => s + o.payload.amountMl, 0);
  return { ...q, entries, offline: q.data?.offline ?? false, pendingWaterMl };
}

export function totalsOf(entries: DiaryEntry[]): Nutrients {
  return sumNutrients(entries.map((e) => e.nutrients)).totals;
}

export interface DailyResponse {
  date: string;
  goals: Goals | null;
  totals: Nutrients;
  byMeal: Record<MealType, { count: number; totals: Nutrients }>;
  waterMl: number;
  waterGoalMl: number;
  activity: {
    caloriesBurnedKcal: number | null;
    steps: number | null;
    workouts?: { id: string; activity: string; intensity: string; durationMin: number | null; caloriesBurnedKcal: number }[];
    addExerciseToBudget?: boolean;
  };
  targetKcal?: number | null;
  remainingKcal: number | null;
  coach: {
    remaining: { kcal: number; protein: number; carbs: number; fat: number };
    message: string;
    suggestions: { productId: string; name: string; brand: string | null; servingLabel: string; kcal: number; protein: number; carbs: number; fat: number }[];
  } | null;
}

export function useDaily(date: string) {
  return useQuery({ queryKey: ["daily", date], queryFn: () => api<DailyResponse>(`/api/analytics/daily?date=${date}`) });
}

export interface ProfileResponse {
  email: string;
  emailVerified: boolean;
  isCoach?: boolean;
  profile: Record<string, unknown> | null;
  preferences: Record<string, unknown> | null;
  goals: Record<string, unknown> | null;
}
export function useProfile() {
  return useQuery({ queryKey: ["profile"], queryFn: () => api<ProfileResponse>("/api/profile"), staleTime: 60_000 });
}

export interface ScanJob<T = unknown> {
  id: string;
  mode: string;
  status: "pending" | "processing" | "completed" | "failed";
  error: string | null;
  result: T;
  imageUrl: string | null;
  imageId: string | null;
  provider: string | null;
  model: string | null;
}

export function useScanJob<T>(id: string | null) {
  return useQuery({
    queryKey: ["scan", id],
    queryFn: () => api<ScanJob<T>>(`/api/scans/${id}`),
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "processing" && q.state.data.status !== "pending" ? false : 1500),
  });
}

/** Invalidate everything derived from the diary (dashboard updates instantly after a change). */
export function useInvalidateDiary() {
  const qc = useQueryClient();
  return (date?: string) => {
    qc.invalidateQueries({ queryKey: date ? ["diary", date] : ["diary"] });
    qc.invalidateQueries({ queryKey: date ? ["daily", date] : ["daily"] });
    qc.invalidateQueries({ queryKey: ["weekly"] });
    qc.invalidateQueries({ queryKey: ["range"] });
  };
}

export interface InboxData { available: boolean; unread: number; messages: { id: string; kind: "note" | "goals"; body: string; createdAt: string; read: boolean; coachName: string }[] }

/** Notes from coaches (also drives the unread banner on Home). */
export function useInbox() {
  return useQuery({ queryKey: ["inbox"], queryFn: () => api<InboxData>("/api/inbox"), staleTime: 60_000, retry: false });
}
