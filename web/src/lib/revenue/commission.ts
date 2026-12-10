/**
 * Platform Commission & Revenue Share Policy (Single Source of Truth).
 *
 * ProLink retains a flat 10% platform commission from each completed job's
 * agreed revenue; professionals keep the remaining 90% as their net profit.
 */

export const PLATFORM_COMMISSION_RATE = 0.1;
export const PLATFORM_COMMISSION_PCT = 10;
export const PRO_NET_SHARE_PCT = 90;

export interface RevenueSplit {
  grossPkr: number;
  platformFeePkr: number;
  netProfitPkr: number;
}

/**
 * Splits a gross job revenue amount (PKR) into ProLink's 10% platform fee
 * and the professional's 90% net profit, guaranteeing exact integer addition.
 */
export function computeRevenueSplit(grossRevenuePkr: number): RevenueSplit {
  const safeGross = Number.isFinite(grossRevenuePkr)
    ? Math.max(0, Math.round(grossRevenuePkr))
    : 0;
  const platformFeePkr = Math.round(safeGross * PLATFORM_COMMISSION_RATE);
  const netProfitPkr = Math.max(0, safeGross - platformFeePkr);
  return {
    grossPkr: safeGross,
    platformFeePkr,
    netProfitPkr,
  };
}
