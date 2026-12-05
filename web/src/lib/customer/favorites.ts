import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export interface CustomerFavoritesState {
  savedAtMap: Record<string, string>;
  dbReady: boolean;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("favorite_professionals") &&
    (msg.includes("does not exist") || msg.includes("schema cache"))
  );
}

export async function fetchCustomerFavoritesState(
  customerId: string
): Promise<CustomerFavoritesState> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const { data, error } = await supabase
    .from("favorite_professionals")
    .select("professional_id, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return { savedAtMap: {}, dbReady: false };
    }
    return { savedAtMap: {}, dbReady: false };
  }

  const savedAtMap: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.professional_id) {
      savedAtMap[String(row.professional_id)] = String(
        row.created_at ?? new Date().toISOString()
      );
    }
  }

  return { savedAtMap, dbReady: true };
}
