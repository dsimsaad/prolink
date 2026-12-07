import { createClient } from "@/utils/supabase/client";
import type { JobStatus } from "@/lib/customer/types";

export function canChatOnJob(
  status: JobStatus,
  hasAssignedProfessional: boolean
): boolean {
  return (
    hasAssignedProfessional &&
    (status === "Assigned" || status === "In progress" || status === "Disputed")
  );
}

export async function resolveOrEnsureJobConversationId(
  jobId: string
): Promise<string | null> {
  const supabase = createClient();

  try {
    const { data, error } = await supabase.rpc("ensure_job_conversation", {
      p_job_id: jobId,
    });
    if (!error && typeof data === "string" && data.trim().length > 0) {
      return data.trim();
    }
  } catch {
    // Fall back to direct SELECT below if RPC is not yet deployed
  }

  try {
    const { data } = await supabase
      .from("conversations")
      .select("id")
      .eq("job_id", jobId)
      .maybeSingle();
    return data?.id ? String(data.id) : null;
  } catch {
    return null;
  }
}
