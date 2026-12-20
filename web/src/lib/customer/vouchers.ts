import type { SupabaseClient } from "@supabase/supabase-js";

export type CustomerVoucherStatus = "active" | "redeemed" | "expired";

export interface CustomerVoucher {
  id: string;
  customer_id: string;
  code: string;
  amount_pkr: number;
  status: CustomerVoucherStatus;
  reason: string | null;
  source_job_id: string | null;
  issued_by: string | null;
  redeemed_job_id: string | null;
  redeemed_at: string | null;
  expires_at: string;
  created_at: string;
}

function isMissingVoucherTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("customer_vouchers") &&
    (msg.includes("does not exist") || msg.includes("schema cache"))
  );
}

function normalizeVoucherRow(row: Record<string, unknown>): CustomerVoucher {
  const rawStatus = String(row.status ?? "active");
  const status: CustomerVoucherStatus =
    rawStatus === "redeemed" || rawStatus === "expired" ? rawStatus : "active";

  return {
    id: String(row.id),
    customer_id: String(row.customer_id),
    code: String(row.code ?? ""),
    amount_pkr: Number(row.amount_pkr ?? 0),
    status,
    reason: typeof row.reason === "string" && row.reason.trim() ? row.reason.trim() : null,
    source_job_id: row.source_job_id ? String(row.source_job_id) : null,
    issued_by: row.issued_by ? String(row.issued_by) : null,
    redeemed_job_id: row.redeemed_job_id ? String(row.redeemed_job_id) : null,
    redeemed_at: row.redeemed_at ? String(row.redeemed_at) : null,
    expires_at: String(row.expires_at ?? ""),
    created_at: String(row.created_at ?? ""),
  };
}

export function isVoucherActive(voucher: CustomerVoucher): boolean {
  if (voucher.status !== "active") return false;
  if (!voucher.expires_at) return true;
  const expiresMs = Date.parse(voucher.expires_at);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs > Date.now();
}

export function getEffectiveVoucherStatus(
  voucher: CustomerVoucher
): CustomerVoucherStatus {
  if (voucher.status === "redeemed") return "redeemed";
  return isVoucherActive(voucher) ? "active" : "expired";
}

export async function fetchCustomerVouchers(
  supabase: SupabaseClient,
  customerId: string
): Promise<{ vouchers: CustomerVoucher[]; dbReady: boolean }> {
  const { data, error } = await supabase
    .from("customer_vouchers")
    .select(
      "id, customer_id, code, amount_pkr, status, reason, source_job_id, issued_by, redeemed_job_id, redeemed_at, expires_at, created_at"
    )
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingVoucherTableError(error)) {
      return { vouchers: [], dbReady: false };
    }
    return { vouchers: [], dbReady: false };
  }

  const vouchers = ((data ?? []) as Record<string, unknown>[]).map(
    normalizeVoucherRow
  );
  return { vouchers, dbReady: true };
}

export async function issueCustomerVoucherRpc(
  supabase: SupabaseClient,
  input: {
    customerId: string;
    amountPkr: number;
    sourceJobId?: string | null;
    reason?: string | null;
    expiresDays?: number;
  }
): Promise<CustomerVoucher> {
  const { data, error } = await supabase.rpc("admin_issue_customer_voucher", {
    p_customer_id: input.customerId,
    p_amount_pkr: Math.round(input.amountPkr),
    p_source_job_id: input.sourceJobId ?? null,
    p_reason: input.reason ?? null,
    p_expires_days: input.expiresDays ?? 90,
  });

  if (error) {
    throw new Error(error.message);
  }

  return normalizeVoucherRow((data ?? {}) as Record<string, unknown>);
}

export async function redeemCustomerVoucherRpc(
  supabase: SupabaseClient,
  voucherId: string,
  jobId: string
): Promise<CustomerVoucher> {
  const { data, error } = await supabase.rpc("redeem_customer_voucher", {
    p_voucher_id: voucherId,
    p_job_id: jobId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return normalizeVoucherRow((data ?? {}) as Record<string, unknown>);
}
