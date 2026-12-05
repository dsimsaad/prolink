"use client";

import { createClient } from "@/utils/supabase/client";
import {
  calculateLevelFromXp,
  PROFESSIONAL_CHALLENGES,
} from "@/lib/levels/xp";

const LOGIN_DAYS_KEY_PREFIX = "prolink:pro_login_days:";
const CLAIMED_CHALLENGES_KEY_PREFIX = "prolink:pro_claimed_challenges:";

function todayKarachiDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function readLocalLoginDays(userId: string): string[] {
  if (typeof window === "undefined" || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${LOGIN_DAYS_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((d): d is string => typeof d === "string")
      : [];
  } catch {
    return [];
  }
}

export function recordLocalLoginDay(userId: string): number {
  if (typeof window === "undefined" || !userId) return 1;
  const today = todayKarachiDate();
  const existing = readLocalLoginDays(userId);
  const set = new Set(existing);
  set.add(today);
  const next = Array.from(set).sort();
  try {
    window.localStorage.setItem(
      `${LOGIN_DAYS_KEY_PREFIX}${userId}`,
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage errors
  }
  return next.length;
}

export function readLocalClaimedChallenges(userId: string): string[] {
  if (typeof window === "undefined" || !userId) return [];
  try {
    const raw = window.localStorage.getItem(
      `${CLAIMED_CHALLENGES_KEY_PREFIX}${userId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function saveLocalClaimedChallenge(userId: string, challengeId: string): void {
  if (typeof window === "undefined" || !userId) return;
  const set = new Set(readLocalClaimedChallenges(userId));
  set.add(challengeId);
  try {
    window.localStorage.setItem(
      `${CLAIMED_CHALLENGES_KEY_PREFIX}${userId}`,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // Ignore storage errors
  }
}

export async function recordProfessionalLoginDayClient(
  userId: string
): Promise<number> {
  const localCount = recordLocalLoginDay(userId);
  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("record_professional_login_day");
    if (!error && typeof data === "number" && data > 0) {
      return Math.max(data, localCount);
    }
  } catch {
    // Fallback to local login day count when migration is not applied yet
  }
  return localCount;
}

export interface ClaimChallengeResult {
  claimed: boolean;
  xpDelta: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  persistedInDb: boolean;
}

export async function claimProfessionalChallengeClient(args: {
  userId: string;
  challengeId: string;
  currentXp: number;
}): Promise<ClaimChallengeResult> {
  const def = PROFESSIONAL_CHALLENGES.find((c) => c.id === args.challengeId);
  if (!def) {
    throw new Error("Unknown challenge.");
  }

  const levelBefore = calculateLevelFromXp(args.currentXp);

  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_professional_challenge", {
      p_challenge_key: def.id,
    });

    if (!error && data && typeof data === "object") {
      const row = data as {
        claimed?: boolean;
        xp_delta?: number;
        xp_after?: number;
        level_before?: number;
        level_after?: number;
      };
      saveLocalClaimedChallenge(args.userId, def.id);
      const xpAfter = Number(row.xp_after ?? args.currentXp + def.xpReward);
      return {
        claimed: Boolean(row.claimed ?? true),
        xpDelta: Number(row.xp_delta ?? def.xpReward),
        xpAfter,
        levelBefore: Number(row.level_before ?? levelBefore),
        levelAfter: Number(row.level_after ?? calculateLevelFromXp(xpAfter)),
        persistedInDb: true,
      };
    }

    // If DB returned an authorization / eligibility error (not missing function), surface it
    if (error && error.code !== "42883" && error.code !== "PGRST202") {
      const msg = (error.message ?? "").toLowerCase();
      if (!msg.includes("does not exist") && !msg.includes("schema cache")) {
        throw new Error(error.message || "Could not claim challenge reward.");
      }
    }
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes("schema cache")) {
      // Only rethrow genuine business rule errors from RPC
      if (err.message.toLowerCase().includes("not yet completed")) {
        throw err;
      }
    }
  }

  // Fallback when migration 032 is not yet applied on Supabase
  saveLocalClaimedChallenge(args.userId, def.id);
  const xpAfter = args.currentXp + def.xpReward;
  return {
    claimed: true,
    xpDelta: def.xpReward,
    xpAfter,
    levelBefore,
    levelAfter: calculateLevelFromXp(xpAfter),
    persistedInDb: false,
  };
}
