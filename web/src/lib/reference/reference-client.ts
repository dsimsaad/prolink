import type { SupabaseClient } from "@supabase/supabase-js";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import type { AreaOption, CategoryOption } from "@/lib/customer/types";

const TTL_MS = 5 * 60 * 1000;

let cachedCategories: { data: CategoryOption[]; expiresAt: number } | null = null;
let inflightCategories: Promise<CategoryOption[]> | null = null;

let cachedAreas: { data: AreaOption[]; expiresAt: number } | null = null;
let inflightAreas: Promise<AreaOption[]> | null = null;

export async function fetchClientCategories(
  supabase: SupabaseClient
): Promise<CategoryOption[]> {
  const now = Date.now();
  if (cachedCategories && now < cachedCategories.expiresAt) {
    return cachedCategories.data;
  }
  if (inflightCategories) {
    return inflightCategories;
  }

  inflightCategories = (async () => {
    try {
      const { data, error } = await supabase
        .from("categories")
        .select("id, name, is_active")
        .order("name", { ascending: true });
      if (error || !data) {
        return cachedCategories?.data ?? [];
      }
      const mapped = data.map((row) => ({
        id: Number(row.id),
        name: String(row.name),
        is_active: Boolean(row.is_active),
      }));
      cachedCategories = { data: mapped, expiresAt: Date.now() + TTL_MS };
      return mapped;
    } finally {
      inflightCategories = null;
    }
  })();

  return inflightCategories;
}

export async function fetchClientAreas(
  supabase: SupabaseClient
): Promise<AreaOption[]> {
  const now = Date.now();
  if (cachedAreas && now < cachedAreas.expiresAt) {
    return cachedAreas.data;
  }
  if (inflightAreas) {
    return inflightAreas;
  }

  inflightAreas = (async () => {
    try {
      const { data, error } = await supabase
        .from("areas")
        .select("id, name, lat, lng")
        .order("name", { ascending: true });
      if (error || !data) {
        return cachedAreas?.data ?? [];
      }
      const mapped = data.map((row) => {
        const lat =
          row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
        const lng =
          row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
        return {
          id: Number(row.id),
          name: formatAreaDisplayName(String(row.name), lat, lng),
          lat,
          lng,
        };
      });
      cachedAreas = { data: mapped, expiresAt: Date.now() + TTL_MS };
      return mapped;
    } finally {
      inflightAreas = null;
    }
  })();

  return inflightAreas;
}
