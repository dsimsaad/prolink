import type { OpportunityJobRow } from "@/lib/pro/types";

// Comparator ordering urgent opportunities first, then newest created_at descending.
// Kept in one function so it can later delegate to the engine's merge sort.
export function compareOpportunities(
  a: Pick<OpportunityJobRow, "urgency" | "created_at" | "id" | "is_direct_request">,
  b: Pick<OpportunityJobRow, "urgency" | "created_at" | "id" | "is_direct_request">
): number {
  const aDirect = a.is_direct_request ? 1 : 0;
  const bDirect = b.is_direct_request ? 1 : 0;
  if (aDirect !== bDirect) {
    return bDirect - aDirect;
  }

  const aUrgent = a.urgency === "urgent" ? 1 : 0;
  const bUrgent = b.urgency === "urgent" ? 1 : 0;
  if (aUrgent !== bUrgent) {
    return bUrgent - aUrgent;
  }

  const aTime = new Date(a.created_at).getTime();
  const bTime = new Date(b.created_at).getTime();
  if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
    return bTime - aTime;
  }

  return a.id.localeCompare(b.id);
}

export function sortOpportunities<
  T extends Pick<OpportunityJobRow, "urgency" | "created_at" | "id" | "is_direct_request">,
>(items: readonly T[]): T[] {
  const tsByItem = new Map<T, number>();
  for (const item of items) {
    tsByItem.set(item, Date.parse(item.created_at));
  }
  return [...items].sort((a, b) => {
    const aDirect = a.is_direct_request ? 1 : 0;
    const bDirect = b.is_direct_request ? 1 : 0;
    if (aDirect !== bDirect) return bDirect - aDirect;

    const aUrgent = a.urgency === "urgent" ? 1 : 0;
    const bUrgent = b.urgency === "urgent" ? 1 : 0;
    if (aUrgent !== bUrgent) return bUrgent - aUrgent;

    const aTime = tsByItem.get(a) ?? Number.NaN;
    const bTime = tsByItem.get(b) ?? Number.NaN;
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
      return bTime - aTime;
    }

    return a.id.localeCompare(b.id);
  });
}
