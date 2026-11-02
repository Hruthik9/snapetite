"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DiaryEntry, FoodCandidate } from "@/lib/types";
import type { LogInput } from "@/lib/validation";

/** IndexedDB persistence: pending writes survive reloads, app kills and network loss. */

export type QueuedOp =
  | { clientId: string; type: "log"; payload: LogInput; preview: DiaryEntry; createdAt: number; attempts: number; lastError?: string }
  | { clientId: string; type: "water"; payload: { clientId: string; date: string; amountMl: number }; createdAt: number; attempts: number; lastError?: string };

interface Schema extends DBSchema {
  queue: { key: string; value: QueuedOp; indexes: { byCreated: number } };
  foods: { key: string; value: FoodCandidate & { cachedAt: number } };
  diary: { key: string; value: { date: string; entries: DiaryEntry[]; cachedAt: number } };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;

export function db() {
  if (!dbp) {
    dbp = openDB<Schema>("snapetite", 1, {
      upgrade(d) {
        const q = d.createObjectStore("queue", { keyPath: "clientId" });
        q.createIndex("byCreated", "createdAt");
        d.createObjectStore("foods", { keyPath: "key" });
        d.createObjectStore("diary", { keyPath: "date" });
        d.createObjectStore("kv");
      },
    });
  }
  return dbp;
}

export async function enqueue(op: QueuedOp) {
  await (await db()).put("queue", op);
  notify();
}
export async function queued(): Promise<QueuedOp[]> {
  return (await db()).getAllFromIndex("queue", "byCreated");
}
export async function dequeue(clientId: string) {
  await (await db()).delete("queue", clientId);
  notify();
}
export async function markFailed(clientId: string, error: string) {
  const d = await db();
  const op = await d.get("queue", clientId);
  if (op) await d.put("queue", { ...op, attempts: op.attempts + 1, lastError: error });
  notify();
}

export async function cacheFoods(foods: FoodCandidate[]) {
  const d = await db();
  const tx = d.transaction("foods", "readwrite");
  await Promise.all([...foods.map((f) => tx.store.put({ ...f, cachedAt: Date.now() })), tx.done]);
}
export async function cachedFoods(): Promise<FoodCandidate[]> {
  return (await db()).getAll("foods");
}

export async function cacheDiary(date: string, entries: DiaryEntry[]) {
  await (await db()).put("diary", { date, entries, cachedAt: Date.now() });
}
export async function cachedDiary(date: string): Promise<DiaryEntry[] | null> {
  return (await (await db()).get("diary", date))?.entries ?? null;
}

const listeners = new Set<() => void>();
export function onQueueChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  listeners.forEach((l) => l());
}
