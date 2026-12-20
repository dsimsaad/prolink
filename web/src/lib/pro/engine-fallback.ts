import { createClient } from "@/utils/supabase/client";
import { normalizeGender, type GenderValue } from "@/utils/gender";
import type {
  CoveredAreaDto,
  ProfessionalDisputeJobResponse,
  ProfessionalMarkDoneResponse,
  ProfessionalOfferDto,
  ProfessionalStartJobResponse,
  ProfessionalSubmitOfferResponse,
  ProfessionalWithdrawOfferResponse,
  ProLocationCoverageResponse,
  SubmitOrUpdateOfferInput,
} from "@/lib/api/professional";
import type { JobStatus, OfferStatus } from "@/lib/customer/types";
import {
  computeFallbackBounds,
  findNearestAreaPreview,
  type GeoArea,
  haversineKm,
  isInsideServiceArea,
  type ServiceAreaBounds,
} from "@/lib/geo/helpers";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";

interface RawAreaRow {
  id: number | string;
  name: string;
  lat: number | string | null;
  lng: number | string | null;
}

interface RawEdgeRow {
  from_area: number | string;
  to_area: number | string;
  minutes: number | string;
}

function clampTravelMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 30;
  return Math.min(90, Math.max(5, Math.round(minutes)));
}

function runDijkstraFromArea(
  startAreaId: number,
  edges: RawEdgeRow[],
  maxMinutes: number
): Map<number, number> {
  const adjacency = new Map<number, { to: number; minutes: number }[]>();
  for (const row of edges) {
    const from = Number(row.from_area);
    const to = Number(row.to_area);
    const mins = Number(row.minutes);
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      !Number.isFinite(mins) ||
      mins <= 0
    ) {
      continue;
    }
    const list = adjacency.get(from);
    if (list) {
      list.push({ to, minutes: mins });
    } else {
      adjacency.set(from, [{ to, minutes: mins }]);
    }
  }

  const dist = new Map<number, number>();
  dist.set(startAreaId, 0);
  const visited = new Set<number>();
  const queue: { id: number; minutes: number }[] = [
    { id: startAreaId, minutes: 0 },
  ];

  while (queue.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i += 1) {
      if (queue[i].minutes < queue[bestIdx].minutes) {
        bestIdx = i;
      }
    }
    const current = queue.splice(bestIdx, 1)[0];
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    if (current.minutes > maxMinutes) {
      continue;
    }

    const neighbors = adjacency.get(current.id) ?? [];
    for (const edge of neighbors) {
      const nextMinutes = current.minutes + edge.minutes;
      if (nextMinutes > maxMinutes) continue;
      const prevBest = dist.get(edge.to);
      if (prevBest === undefined || nextMinutes < prevBest) {
        dist.set(edge.to, nextMinutes);
        queue.push({ id: edge.to, minutes: nextMinutes });
      }
    }
  }

  return dist;
}

export async function fallbackPreviewProfessionalLocation(input: {
  lat: number;
  lng: number;
  travelMinutes: number;
}): Promise<ProLocationCoverageResponse> {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    throw new Error("Please choose a valid location inside our service area.");
  }

  const supabase = createClient();
  const maxMinutes = clampTravelMinutes(input.travelMinutes);

  const [areasRes, edgesRes, serviceAreaRes] = await Promise.all([
    supabase
      .from("areas")
      .select("id, name, lat, lng")
      .order("id", { ascending: true }),
    supabase.from("area_edges").select("from_area, to_area, minutes"),
    supabase
      .from("service_area")
      .select("min_lat, max_lat, min_lng, max_lng, label")
      .eq("id", true)
      .maybeSingle(),
  ]);

  if (areasRes.error) {
    throw new Error(
      areasRes.error.message || "Could not load Lahore service areas."
    );
  }

  const areas: GeoArea[] = ((areasRes.data ?? []) as RawAreaRow[]).map(
    (row) => {
      const lat =
        row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
      const lng =
        row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
      return {
        id: Number(row.id),
        name: String(row.name),
        lat: lat !== null && Number.isFinite(lat) ? lat : null,
        lng: lng !== null && Number.isFinite(lng) ? lng : null,
      };
    }
  );

  if (areas.length === 0) {
    throw new Error("No service areas are currently configured.");
  }

  let bounds: ServiceAreaBounds = computeFallbackBounds(areas);
  if (!serviceAreaRes.error && serviceAreaRes.data) {
    const minLat = Number(serviceAreaRes.data.min_lat);
    const maxLat = Number(serviceAreaRes.data.max_lat);
    const minLng = Number(serviceAreaRes.data.min_lng);
    const maxLng = Number(serviceAreaRes.data.max_lng);
    if (
      Number.isFinite(minLat) &&
      Number.isFinite(maxLat) &&
      Number.isFinite(minLng) &&
      Number.isFinite(maxLng) &&
      minLat < maxLat &&
      minLng < maxLng
    ) {
      bounds = {
        minLat,
        maxLat,
        minLng,
        maxLng,
        label: serviceAreaRes.data.label
          ? String(serviceAreaRes.data.label)
          : "Service area",
      };
    }
  }

  if (!isInsideServiceArea(input.lat, input.lng, bounds)) {
    throw new Error("That point is outside our current service area.");
  }

  let homeArea: GeoArea | null = null;
  try {
    const { data: rpcAreaId, error: snapErr } = await supabase.rpc(
      "snap_to_area",
      {
        p_lat: input.lat,
        p_lng: input.lng,
      }
    );
    if (!snapErr && rpcAreaId !== null && rpcAreaId !== undefined) {
      const targetId = Number(rpcAreaId);
      homeArea = areas.find((a) => a.id === targetId) ?? null;
    }
  } catch {
    homeArea = null;
  }

  if (!homeArea) {
    homeArea = findNearestAreaPreview(input.lat, input.lng, areas) ?? areas[0];
  }

  const areaById = new Map<number, GeoArea>(areas.map((a) => [a.id, a]));
  const rawEdges = (!edgesRes.error && Array.isArray(edgesRes.data)
    ? edgesRes.data
    : []) as RawEdgeRow[];

  const dist = runDijkstraFromArea(homeArea.id, rawEdges, maxMinutes);

  if (
    dist.size <= 1 &&
    typeof homeArea.lat === "number" &&
    typeof homeArea.lng === "number"
  ) {
    for (const candidate of areas) {
      if (
        candidate.id === homeArea.id ||
        typeof candidate.lat !== "number" ||
        typeof candidate.lng !== "number"
      ) {
        continue;
      }
      const km = haversineKm(
        homeArea.lat,
        homeArea.lng,
        candidate.lat,
        candidate.lng
      );
      const estMinutes = Math.max(5, Math.round((km / 25) * 60));
      if (estMinutes <= maxMinutes) {
        dist.set(candidate.id, estMinutes);
      }
    }
  }

  const allCovered: CoveredAreaDto[] = Array.from(dist.entries())
    .sort((a, b) => {
      if (a[1] !== b[1]) return a[1] - b[1];
      return a[0] - b[0];
    })
    .map(([areaId, minutes]) => {
      const area = areaById.get(areaId);
      const displayName = area
        ? formatAreaDisplayName(area.name, area.lat, area.lng)
        : formatAreaDisplayName(`Area ${areaId}`);
      return {
        areaId,
        name: displayName,
        minutes,
      };
    });

  const truncated = allCovered.length > 12;
  const covered = allCovered.slice(0, 12);

  return {
    homeArea: {
      id: homeArea.id,
      name: formatAreaDisplayName(homeArea.name, homeArea.lat, homeArea.lng),
    },
    covered,
    truncated,
  };
}

export async function fallbackSaveProfessionalLocation(input: {
  lat: number;
  lng: number;
  travelMinutes: number;
}): Promise<ProLocationCoverageResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to save your base location.");
  }

  const maxMinutes = clampTravelMinutes(input.travelMinutes);
  const preview = await fallbackPreviewProfessionalLocation({
    lat: input.lat,
    lng: input.lng,
    travelMinutes: maxMinutes,
  });

  const distinctAreaIds = Array.from(
    new Set([preview.homeArea.id, ...preview.covered.map((c) => c.areaId)])
  ).slice(0, 12);

  const { error: deleteErr } = await supabase
    .from("professional_areas")
    .delete()
    .eq("professional_id", user.id);

  if (deleteErr) {
    throw new Error(
      deleteErr.message || "Could not update your covered service areas."
    );
  }

  if (distinctAreaIds.length > 0) {
    const { error: insertErr } = await supabase
      .from("professional_areas")
      .insert(
        distinctAreaIds.map((areaId) => ({
          professional_id: user.id,
          area_id: areaId,
        }))
      );

    if (insertErr) {
      throw new Error(
        insertErr.message || "Could not save your covered service areas."
      );
    }
  }

  try {
    await supabase
      .from("profiles")
      .update({ area_id: preview.homeArea.id })
      .eq("id", user.id);
  } catch {
    // Non-fatal sync for customer default area_id
  }

  try {
    const { error: locErr } = await supabase
      .from("professional_locations")
      .upsert(
        {
          profile_id: user.id,
          lat: input.lat,
          lng: input.lng,
          base_area_id: preview.homeArea.id,
          travel_minutes: maxMinutes,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "profile_id" }
      );
    if (locErr && locErr.code !== "42501") {
      console.warn(
        "Could not persist exact professional_locations pin:",
        locErr.message
      );
    }
  } catch {
    // professional_locations may only accept service-role writes via RLS
  }

  return preview;
}

export async function fallbackSubmitProfessionalOffer(
  jobId: string,
  input: SubmitOrUpdateOfferInput
): Promise<ProfessionalSubmitOfferResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to submit an offer.");
  }

  const [
    { data: genderRow, error: genderColErr },
    { data: jobRow, error: jobErr },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("gender")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("jobs")
      .select("id, customer_id, title, status")
      .eq("id", jobId)
      .maybeSingle(),
  ]);

  const resolvedGender = !genderColErr
    ? normalizeGender(genderRow?.gender) ?? normalizeGender(user.user_metadata?.gender)
    : normalizeGender(user.user_metadata?.gender);

  if (!resolvedGender) {
    throw new Error(
      "Please select your gender in your profile before submitting an offer."
    );
  }

  if (jobErr || !jobRow) {
    throw new Error(jobErr?.message || "Job not found.");
  }

  if (jobRow.customer_id === user.id) {
    throw new Error("You cannot send an offer on a job you posted yourself.");
  }

  const previousStatus = String(jobRow.status) as JobStatus;
  if (previousStatus !== "Open" && previousStatus !== "Offers received") {
    throw new Error("This job is no longer open for offers.");
  }

  const { data: created, error: insertErr } = await supabase
    .from("offers")
    .insert({
      job_id: jobId,
      professional_id: user.id,
      price: input.price,
      inspection_fee: input.inspectionFee,
      eta_minutes: input.etaMinutes,
      message: input.message?.trim() || null,
      status: "pending",
    })
    .select(
      "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
    )
    .single();

  if (insertErr || !created) {
    if (insertErr?.code === "23505") {
      throw new Error("You have already submitted an offer for this job.");
    }
    throw new Error(
      insertErr?.message || "Could not submit your offer right now."
    );
  }

  let nextJobStatus: JobStatus = previousStatus;
  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "notify_offer_received",
      { p_offer_id: String(created.id) }
    );
    if (!rpcError && rpcData && typeof rpcData === "object") {
      const statusCandidate = (rpcData as { jobStatus?: unknown }).jobStatus;
      if (
        statusCandidate === "Open" ||
        statusCandidate === "Offers received" ||
        statusCandidate === "Assigned" ||
        statusCandidate === "In progress" ||
        statusCandidate === "Completed" ||
        statusCandidate === "Cancelled" ||
        statusCandidate === "Expired" ||
        statusCandidate === "Disputed" ||
        statusCandidate === "Draft"
      ) {
        nextJobStatus = statusCandidate;
      }
    }
  } catch {
    // Non-fatal if migration 021 is not yet applied; offer record was already inserted
  }

  return {
    id: String(created.id),
    jobId: String(created.job_id),
    professionalId: String(created.professional_id),
    price: Number(created.price),
    inspectionFee: Number(created.inspection_fee ?? 0),
    etaMinutes: Number(created.eta_minutes),
    message: created.message ? String(created.message) : null,
    status: String(created.status) as OfferStatus,
    createdAt: String(created.created_at),
    jobPreviousStatus: previousStatus,
    jobStatus: nextJobStatus,
  };
}

export async function fallbackUpdateProfessionalOffer(
  offerId: string,
  input: SubmitOrUpdateOfferInput
): Promise<ProfessionalOfferDto> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to update your offer.");
  }

  const { data: updated, error } = await supabase
    .from("offers")
    .update({
      price: input.price,
      inspection_fee: input.inspectionFee,
      eta_minutes: input.etaMinutes,
      message: input.message?.trim() || null,
    })
    .eq("id", offerId)
    .eq("professional_id", user.id)
    .eq("status", "pending")
    .select(
      "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
    )
    .maybeSingle();

  if (error || !updated) {
    throw new Error(
      error?.message ||
        "Only pending offers on open jobs can be edited or withdrawn."
    );
  }

  return {
    id: String(updated.id),
    jobId: String(updated.job_id),
    professionalId: String(updated.professional_id),
    price: Number(updated.price),
    inspectionFee: Number(updated.inspection_fee ?? 0),
    etaMinutes: Number(updated.eta_minutes),
    message: updated.message ? String(updated.message) : null,
    status: String(updated.status) as OfferStatus,
    createdAt: String(updated.created_at),
  };
}

export async function fallbackWithdrawProfessionalOffer(
  offerId: string
): Promise<ProfessionalWithdrawOfferResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to withdraw your offer.");
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("offers")
    .select("id, job_id, status")
    .eq("id", offerId)
    .eq("professional_id", user.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error(fetchErr?.message || "Could not find offer to withdraw.");
  }

  if (existing.status !== "pending") {
    throw new Error(
      "Only pending offers on open jobs can be edited or withdrawn."
    );
  }

  const updatedAt = new Date().toISOString();

  const { error: updateErr } = await supabase
    .from("offers")
    .update({ status: "withdrawn" })
    .eq("id", offerId)
    .eq("professional_id", user.id)
    .eq("status", "pending");

  if (updateErr) {
    throw new Error(updateErr.message || "Could not withdraw offer.");
  }

  const { data: jobRow } = await supabase
    .from("jobs")
    .select("status")
    .eq("id", existing.job_id)
    .maybeSingle();

  return {
    id: String(existing.id),
    jobId: String(existing.job_id),
    previousStatus: String(existing.status) as OfferStatus,
    status: "withdrawn",
    jobStatus: (jobRow?.status ? String(jobRow.status) : "Open") as JobStatus,
    updatedAt,
  };
}

function mapProJobRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): Error {
  const msg = error.message ?? "";
  if (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    msg.includes("Could not find the function")
  ) {
    return new Error(
      "Database migration 025_pro_job_lifecycle_rpcs.sql has not been applied in Supabase yet. Run it in the Supabase SQL Editor (or start the ProLink API server)."
    );
  }
  if (msg.includes("unauthenticated")) {
    return new Error("Your session has expired. Please sign in again.");
  }
  if (msg.includes("not_approved")) {
    return new Error(
      "Only approved, non-suspended professionals can perform this action."
    );
  }
  if (msg.includes("gender_required")) {
    return new Error(
      "Please select your gender in your profile before starting work."
    );
  }
  if (msg.includes("already_marked_done")) {
    return new Error("You have already marked this job as done.");
  }
  if (msg.includes("invalid_transition:")) {
    return new Error(msg.split("invalid_transition:")[1].trim());
  }
  if (msg.includes("invalid_input:")) {
    return new Error(msg.split("invalid_input:")[1].trim());
  }
  if (msg.includes("not_found:")) {
    return new Error("This job could not be found or is not assigned to you.");
  }
  return new Error(msg || fallbackMessage);
}

export async function fallbackStartProfessionalJob(
  jobId: string
): Promise<ProfessionalStartJobResponse> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("pro_start_job", {
    p_job_id: jobId,
  });

  if (error) {
    throw mapProJobRpcError(error, "Could not start work on this job.");
  }

  const parsed = (data ?? {}) as {
    id?: string;
    previous_status?: string;
    status?: string;
    work_started_at?: string;
    updated_at?: string;
  };
  const now = new Date().toISOString();

  return {
    id: String(parsed.id ?? jobId),
    previousStatus: (parsed.previous_status ?? "Assigned") as JobStatus,
    status: (parsed.status ?? "In progress") as JobStatus,
    workStartedAt: String(parsed.work_started_at ?? now),
    updatedAt: String(parsed.updated_at ?? now),
  };
}

export async function fallbackMarkProfessionalJobDone(
  jobId: string,
  note?: string | null
): Promise<ProfessionalMarkDoneResponse> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("pro_mark_job_done", {
    p_job_id: jobId,
    p_note: note?.trim() || null,
  });

  if (error) {
    throw mapProJobRpcError(error, "Could not mark this job as done.");
  }

  const parsed = (data ?? {}) as {
    id?: string;
    status?: string;
    professional_marked_done_at?: string;
    updated_at?: string;
  };
  const now = new Date().toISOString();

  return {
    id: String(parsed.id ?? jobId),
    status: (parsed.status ?? "In progress") as JobStatus,
    professionalMarkedDoneAt: String(parsed.professional_marked_done_at ?? now),
    updatedAt: String(parsed.updated_at ?? now),
  };
}

export async function fallbackDisputeProfessionalJob(
  jobId: string,
  reason: string
): Promise<ProfessionalDisputeJobResponse> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("pro_dispute_job", {
    p_job_id: jobId,
    p_reason: reason.trim(),
  });

  if (error) {
    throw mapProJobRpcError(error, "Could not report a problem on this job.");
  }

  const parsed = (data ?? {}) as {
    id?: string;
    previous_status?: string;
    status?: string;
    updated_at?: string;
  };
  const now = new Date().toISOString();

  return {
    id: String(parsed.id ?? jobId),
    previousStatus: (parsed.previous_status ?? "In progress") as JobStatus,
    status: (parsed.status ?? "Disputed") as JobStatus,
    updatedAt: String(parsed.updated_at ?? now),
  };
}

export async function fallbackUpdateUserGender(
  gender: GenderValue
): Promise<{ gender: GenderValue }> {
  const normalized = normalizeGender(gender);
  if (!normalized) {
    throw new Error("Please select a valid gender option.");
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to update your gender.");
  }

  const { error: rpcError } = await supabase.rpc("update_my_gender", {
    p_gender: normalized,
  });

  if (rpcError) {
    const isMissingRpc =
      rpcError.code === "PGRST202" ||
      rpcError.code === "42883" ||
      rpcError.message.includes("update_my_gender");
    if (!isMissingRpc) {
      throw new Error(rpcError.message || "Could not save your gender.");
    }

    const { error: colErr } = await supabase
      .from("profiles")
      .update({ gender: normalized })
      .eq("id", user.id);

    if (colErr && colErr.code !== "42703" && colErr.code !== "PGRST204") {
      throw new Error(colErr.message || "Could not save your gender.");
    }
  }

  const { error: metaErr } = await supabase.auth.updateUser({
    data: { gender: normalized },
  });

  if (metaErr) {
    throw new Error(metaErr.message || "Could not save your gender.");
  }

  return { gender: normalized };
}
