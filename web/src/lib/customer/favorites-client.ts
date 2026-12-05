"use client";

import { createClient } from "@/utils/supabase/client";

const STORAGE_PREFIX = "prolink:favorites:";

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function isMissingTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("favorite_professionals") &&
    (msg.includes("does not exist") || msg.includes("schema cache"))
  );
}

export function readLocalFavorites(userId: string): Record<string, string> {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === "string" && typeof v === "string") {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeLocalFavorites(
  userId: string,
  map: Record<string, string>
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function resolveInitialFavorites(
  userId: string,
  serverMap: Record<string, string>,
  dbReady: boolean
): Record<string, string> {
  if (dbReady) {
    writeLocalFavorites(userId, serverMap);
    return serverMap;
  }
  return { ...readLocalFavorites(userId), ...serverMap };
}

export async function toggleFavoriteProfessional({
  userId,
  professionalId,
  isCurrentlyFavorite,
}: {
  userId: string;
  professionalId: string;
  isCurrentlyFavorite: boolean;
}): Promise<{
  isFavorite: boolean;
  savedAt: string | null;
  persistedToDb: boolean;
}> {
  const nextIsFavorite = !isCurrentlyFavorite;
  const nowIso = new Date().toISOString();

  // Always update local storage mirror first
  const local = readLocalFavorites(userId);
  if (nextIsFavorite) {
    local[professionalId] = nowIso;
  } else {
    delete local[professionalId];
  }
  writeLocalFavorites(userId, local);

  const supabase = createClient();

  if (nextIsFavorite) {
    const { error } = await supabase.from("favorite_professionals").upsert(
      {
        customer_id: userId,
        professional_id: professionalId,
      },
      { onConflict: "customer_id,professional_id" }
    );

    if (error) {
      if (isMissingTableError(error)) {
        return { isFavorite: true, savedAt: nowIso, persistedToDb: false };
      }
      // Revert local mirror on unexpected DB error
      delete local[professionalId];
      writeLocalFavorites(userId, local);
      throw new Error(error.message || "Could not save professional.");
    }

    return { isFavorite: true, savedAt: nowIso, persistedToDb: true };
  }

  const { error } = await supabase
    .from("favorite_professionals")
    .delete()
    .eq("customer_id", userId)
    .eq("professional_id", professionalId);

  if (error) {
    if (isMissingTableError(error)) {
      return { isFavorite: false, savedAt: null, persistedToDb: false };
    }
    // Revert local mirror on unexpected DB error
    local[professionalId] = nowIso;
    writeLocalFavorites(userId, local);
    throw new Error(error.message || "Could not remove professional.");
  }

  return { isFavorite: false, savedAt: null, persistedToDb: true };
}
