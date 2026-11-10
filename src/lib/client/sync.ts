"use client";
import { api, ApiClientError } from "./api";
import { dequeue, enqueue, markFailed, queued, type QueuedOp } from "./offline-db";
import { computeForQuantity } from "@/lib/nutrition/engine";
import { withTypicalDensity } from "@/lib/nutrition/density";
import type { DiaryEntry, FoodCandidate, MealType } from "@/lib/types";
import type { LogInput } from "@/lib/validation";
import { uuid } from "@/lib/utils";

/**
 * SyncService (client): every food log is written to IndexedDB first, then pushed.
 * The server de-duplicates by clientId, so replays after flaky networks never double-log.
 */

let syncing: Promise<SyncReport> | null = null;
export interface SyncReport {
  synced: number;
  failed: number;
  remaining: number;
}

export function syncNow(): Promise<SyncReport> {
  if (!syncing) syncing = doSync().finally(() => (syncing = null));
  return syncing;
}

async function doSync(): Promise<SyncReport> {
  const ops = await queued();
  if (!ops.length) return { synced: 0, failed: 0, remaining: 0 };
  let synced = 0;
  let failed = 0;
  for (let i = 0; i < ops.length; i += 25) {
    const batch = ops.slice(i, i + 25);
    try {
      const res = await api<{ results: { clientId: string; ok: boolean; error?: string; retryable?: boolean }[] }>("/api/sync", {
        method: "POST",
        json: { ops: batch.map((o) => ({ type: o.type, payload: o.payload })) },
      });
      for (const r of res.results) {
        if (r.ok) {
          await dequeue(r.clientId);
          synced++;
        } else {
          failed++;
          // permanent failures (e.g. food deleted) are dropped after a few attempts so the queue can't jam
          const op = batch.find((b) => b.clientId === r.clientId);
          if (!r.retryable && op && op.attempts >= 2) await dequeue(r.clientId);
          else await markFailed(r.clientId, r.error ?? "failed");
        }
      }
    } catch (e) {
      if (e instanceof ApiClientError && e.retryable) break; // offline: try later
      for (const b of batch) await markFailed(b.clientId, e instanceof Error ? e.message : "failed");
      failed += batch.length;
    }
  }
  return { synced, failed, remaining: (await queued()).length };
}

/** Build the optimistic preview with the same deterministic engine the server uses. */
export function previewEntry(food: FoodCandidate | null, input: LogInput, name: string): DiaryEntry {
  let nutrients = input.quickAdd
    ? ({ ...Object.fromEntries(Object.keys(input.quickAdd.nutrients).map((k) => [k, null])), ...input.quickAdd.nutrients } as DiaryEntry["nutrients"])
    : null;
  let grams: number | null = null;
  if (food) {
    try {
      const c = computeForQuantity(withTypicalDensity(food.basis, food.name), input.quantity, input.unit);
      nutrients = c.nutrients;
      grams = c.grams;
    } catch {
      /* server will validate */
    }
  }
  return {
    id: `pending:${input.clientId}`,
    clientId: input.clientId,
    logDate: input.date,
    mealType: input.mealType as MealType,
    loggedAt: new Date().toISOString(),
    productId: food?.productId ?? null,
    recipeId: null,
    mealId: null,
    displayName: name,
    brand: food?.brand ?? null,
    quantity: input.quantity,
    unit: input.unit,
    quantityG: grams,
    note: input.note ?? null,
    nutrients: nutrients ?? ({} as DiaryEntry["nutrients"]),
    sourceCode: food?.sourceCode ?? "user_entered",
    verification: food?.verification ?? "user_entered",
    nutritionVersion: food?.version ?? null,
    pending: true,
  };
}

/**
 * Log food: try the network immediately; on any retryable failure the entry stays in the
 * queue and syncs later. Non-retryable errors (validation, unit conversion) are thrown.
 */
export async function logEntry(input: Omit<LogInput, "clientId"> & { clientId?: string }, food: FoodCandidate | null, name: string) {
  const full: LogInput = { ...input, clientId: input.clientId ?? uuid(), loggedAt: input.loggedAt ?? new Date().toISOString() } as LogInput;
  const op: QueuedOp = { clientId: full.clientId, type: "log", payload: full, preview: previewEntry(food, full, name), createdAt: Date.now(), attempts: 0 };
  await enqueue(op);
  try {
    await api("/api/diary/log", { method: "POST", json: full });
    await dequeue(full.clientId);
    return { queued: false };
  } catch (e) {
    if (e instanceof ApiClientError && e.retryable) return { queued: true };
    await dequeue(full.clientId);
    throw e;
  }
}

export async function logWater(date: string, amountMl: number) {
  const clientId = uuid();
  const payload = { clientId, date, amountMl };
  await enqueue({ clientId, type: "water", payload, createdAt: Date.now(), attempts: 0 });
  try {
    await api("/api/water", { method: "POST", json: payload });
    await dequeue(clientId);
    return { queued: false };
  } catch (e) {
    if (e instanceof ApiClientError && e.retryable) return { queued: true };
    await dequeue(clientId);
    throw e;
  }
}
