import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import type { AreaOption, CategoryOption } from "@/lib/customer/types";

function getPublicAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const fetchCategoriesCached = unstable_cache(
  async (): Promise<CategoryOption[]> => {
    const client = getPublicAnonClient();
    if (!client) return [];
    const { data, error } = await client
      .from("categories")
      .select("id, name, is_active")
      .order("name", { ascending: true });
    if (error || !data) return [];
    return data.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      is_active: Boolean(row.is_active),
    }));
  },
  ["ref-categories-v1"],
  { revalidate: 300 }
);

const fetchAreasCached = unstable_cache(
  async (): Promise<AreaOption[]> => {
    const client = getPublicAnonClient();
    if (!client) return [];
    const { data, error } = await client
      .from("areas")
      .select("id, name, lat, lng")
      .order("name", { ascending: true });
    if (error || !data) return [];
    return data.map((row) => {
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
  },
  ["ref-areas-v1"],
  { revalidate: 300 }
);

export const getCachedAllCategories = cache(async () => fetchCategoriesCached());

export const getCachedAreas = cache(async () => fetchAreasCached());

export const getCachedReferenceMaps = cache(async () => {
  const [allCategories, areas] = await Promise.all([
    getCachedAllCategories(),
    getCachedAreas(),
  ]);
  const categories = allCategories.filter((c) => c.is_active);
  const categoryMap = new Map<number, string>();
  for (const c of allCategories) {
    categoryMap.set(c.id, c.name);
  }
  const areaMap = new Map<number, string>();
  for (const a of areas) {
    areaMap.set(a.id, a.name);
  }
  return {
    categories,
    allCategories,
    areas,
    categoryMap,
    areaMap,
  };
});
