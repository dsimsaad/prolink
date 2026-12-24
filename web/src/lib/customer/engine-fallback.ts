import { createClient } from "@/utils/supabase/client";
import { fetchClientCategories } from "@/lib/reference/reference-client";
import { getMissingCustomerProfileFields } from "@/utils/customer-profile";
import { normalizeGender } from "@/utils/gender";
import type {
  AcceptOfferResponse,
  CategorySuggestionResponse,
  CreateOrUpdateJobInput,
  CustomerJobMutationResponse,
  CreateReviewResponse,
  JobStatusChangeResponse,
  PublishJobResponse,
} from "@/lib/api/customer";
import type { JobStatus } from "@/lib/customer/types";

async function assertCustomerProfileCompleteInFallback(
  supabase: ReturnType<typeof createClient>,
  user: { id: string; user_metadata?: Record<string, unknown> }
): Promise<void> {
  const [profileRes, contactRes, proAddrRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("gender, address")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("contact_details")
      .select("phone")
      .eq("profile_id", user.id)
      .maybeSingle(),
    supabase
      .from("professional_profiles")
      .select("residential_address")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);

  let rawGender: unknown = profileRes.data?.gender;
  let rawAddress: unknown = profileRes.data?.address;
  if (profileRes.error) {
    const [genderFallback, addressFallback] = await Promise.all([
      supabase.from("profiles").select("gender").eq("id", user.id).maybeSingle(),
      supabase.from("profiles").select("address").eq("id", user.id).maybeSingle(),
    ]);
    rawGender = !genderFallback.error ? genderFallback.data?.gender : null;
    rawAddress = !addressFallback.error ? addressFallback.data?.address : null;
  }

  const meta = user.user_metadata ?? {};
  const gender = normalizeGender(rawGender) ?? normalizeGender(meta.gender);
  const phoneNumber =
    typeof contactRes.data?.phone === "string" ? contactRes.data.phone : null;
  const profileAddress = typeof rawAddress === "string" ? rawAddress : null;
  const proAddress =
    !proAddrRes.error &&
    typeof proAddrRes.data?.residential_address === "string"
      ? proAddrRes.data.residential_address
      : null;
  const metaAddress = typeof meta.address === "string" ? meta.address : null;
  const address =
    (profileAddress && profileAddress.trim()) ||
    (proAddress && proAddress.trim()) ||
    (metaAddress && metaAddress.trim()) ||
    null;

  const missing = getMissingCustomerProfileFields({
    gender,
    phoneNumber,
    address,
  });

  if (missing.length > 0) {
    throw new Error(
      `Please complete your profile before posting a job or hiring. Missing: ${missing.join(", ")}.`
    );
  }
}

function roundToGrid(value: number, step = 0.01): number {
  return Math.round((Math.floor(value / step) + 0.5) * step * 100000) / 100000;
}

function handleSupabaseError(error: { code?: string; message: string } | null, actionDescription: string): never {
  if (error?.code === "42501") {
    throw new Error(
      `Permission denied by database security policy while trying to ${actionDescription}. ` +
      `Please ensure the ProLink API is running (run 'dotnet run --project api/ProLink.Api'), ` +
      `or execute '011_customer_job_mutations.sql' in the Supabase SQL Editor to allow direct portal mutations.`
    );
  }
  throw new Error(error?.message || `Failed to ${actionDescription}.`);
}

export async function fallbackCreateCustomerJob(
  input: CreateOrUpdateJobInput
): Promise<CustomerJobMutationResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to post a job.");
  }

  await assertCustomerProfileCompleteInFallback(supabase, user);

  const isPublish = Boolean(input.publish);
  const targetStatus: JobStatus = isPublish ? "Open" : "Draft";
  const now = new Date();
  const expiresAt = isPublish
    ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
    : null;
  const targetProfessionalId = input.targetProfessionalId?.trim() || null;
  const preferredDate = input.preferredDate?.trim() || null;

  if (targetProfessionalId && targetProfessionalId === user.id) {
    throw new Error("You cannot send a direct job request to yourself.");
  }

  const insertPayload: Record<string, unknown> = {
    customer_id: user.id,
    title: input.title.trim(),
    description: input.description.trim(),
    category_id: input.categoryId,
    area_id: input.areaId,
    budget_min: input.budgetMin,
    budget_max: input.budgetMax,
    urgency: input.urgency,
    status: targetStatus,
    expires_at: expiresAt,
  };

  if (targetProfessionalId) {
    insertPayload.target_professional_id = targetProfessionalId;
  }
  if (preferredDate) {
    insertPayload.preferred_date = preferredDate;
  }
  if (input.images && input.images.length > 0) {
    insertPayload.images = input.images;
  }
  if (
    input.location &&
    typeof input.location.lat === "number" &&
    typeof input.location.lng === "number"
  ) {
    insertPayload.approx_lat = roundToGrid(input.location.lat);
    insertPayload.approx_lng = roundToGrid(input.location.lng);
  }

  let { data: job, error: insertError } = await supabase
    .from("jobs")
    .insert(insertPayload)
    .select()
    .single();

  if (
    (insertError?.code === "42703" || insertError?.code === "PGRST204") &&
    "images" in insertPayload
  ) {
    throw new Error(
      "Job photo uploads require migration 035_job_images.sql to be applied in Supabase."
    );
  }

  if (
    (insertError?.code === "42703" || insertError?.code === "PGRST204") &&
    insertPayload.approx_lat !== undefined &&
    !targetProfessionalId
  ) {
    delete insertPayload.approx_lat;
    delete insertPayload.approx_lng;
    const retry = await supabase
      .from("jobs")
      .insert(insertPayload)
      .select()
      .single();
    job = retry.data;
    insertError = retry.error;
  }

  if (insertError || !job) {
    if (
      targetProfessionalId &&
      (insertError?.code === "42703" || insertError?.code === "PGRST204")
    ) {
      throw new Error(
        "Direct professional requests require migration 016_direct_professional_requests.sql to be applied in Supabase."
      );
    }
    handleSupabaseError(insertError, "create job");
  }

  // Audit event
  await supabase.from("job_events").insert({
    job_id: job.id,
    from_status: null,
    to_status: targetStatus,
    actor_id: user.id,
    note: targetProfessionalId
      ? "Direct job request sent by customer."
      : isPublish
        ? "Job published by customer."
        : "Job saved as draft.",
  });

  // Notify targeted professional for direct requests, or matching professionals for open jobs
  let matchedCount = 0;
  if (isPublish) {
    if (targetProfessionalId) {
      matchedCount = 1;
      try {
        await supabase.rpc("notify_direct_job_request", {
          p_job_id: String(job.id),
        });
      } catch {
        // Non-fatal if RPC is unavailable; targeted professional still sees it in Opportunities
      }
    } else {
      try {
        const { data: notifiedCount, error: notifyErr } = await supabase.rpc(
          "notify_job_opportunity_professionals",
          {
            p_job_id: String(job.id),
          }
        );
        if (!notifyErr && typeof notifiedCount === "number") {
          matchedCount = notifiedCount;
        } else {
          const { count } = await supabase
            .from("professional_skills")
            .select("professional_id", { count: "estimated", head: true })
            .eq("category_id", input.categoryId);
          matchedCount = count ?? 0;
        }
      } catch {
        matchedCount = 0;
      }
    }
  }

  return {
    id: String(job.id),
    customerId: String(job.customer_id),
    title: String(job.title),
    description: String(job.description),
    categoryId: Number(job.category_id),
    areaId: Number(job.area_id),
    budgetMin: job.budget_min !== null ? Number(job.budget_min) : null,
    budgetMax: job.budget_max !== null ? Number(job.budget_max) : null,
    urgency: job.urgency,
    status: job.status as JobStatus,
    assignedProfessionalId: job.assigned_professional_id ? String(job.assigned_professional_id) : null,
    targetProfessionalId: job.target_professional_id ? String(job.target_professional_id) : targetProfessionalId,
    preferredDate: job.preferred_date ? String(job.preferred_date) : preferredDate,
    expiresAt: job.expires_at ? String(job.expires_at) : null,
    createdAt: String(job.created_at),
    updatedAt: String(job.updated_at),
    matchedProfessionals: matchedCount,
    images: input.images ?? [],
  };
}

export async function fallbackUpdateDraftJob(
  jobId: string,
  input: Omit<CreateOrUpdateJobInput, "publish">
): Promise<CustomerJobMutationResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to update this draft job.");
  }

  const updatePayload: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    category_id: input.categoryId,
    area_id: input.areaId,
    budget_min: input.budgetMin,
    budget_max: input.budgetMax,
    urgency: input.urgency,
    updated_at: new Date().toISOString(),
  };

  if (input.images !== undefined) {
    updatePayload.images = input.images;
  }

  if (
    input.location &&
    typeof input.location.lat === "number" &&
    typeof input.location.lng === "number"
  ) {
    updatePayload.approx_lat = roundToGrid(input.location.lat);
    updatePayload.approx_lng = roundToGrid(input.location.lng);
  } else if (input.location === null) {
    updatePayload.approx_lat = null;
    updatePayload.approx_lng = null;
  }

  let { data: job, error: updateError } = await supabase
    .from("jobs")
    .update(updatePayload)
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .in("status", ["Draft", "Open", "Offers received"])
    .select()
    .single();

  if (
    (updateError?.code === "42703" || updateError?.code === "PGRST204") &&
    "images" in updatePayload
  ) {
    if (Array.isArray(input.images) && input.images.length > 0) {
      throw new Error(
        "Job photo uploads require migration 035_job_images.sql to be applied in Supabase."
      );
    }
    delete updatePayload.images;
    const retry = await supabase
      .from("jobs")
      .update(updatePayload)
      .eq("id", jobId)
      .eq("customer_id", user.id)
      .in("status", ["Draft", "Open", "Offers received"])
      .select()
      .single();
    job = retry.data;
    updateError = retry.error;
  }

  if (
    (updateError?.code === "42703" || updateError?.code === "PGRST204") &&
    "approx_lat" in updatePayload
  ) {
    delete updatePayload.approx_lat;
    delete updatePayload.approx_lng;
    const retry = await supabase
      .from("jobs")
      .update(updatePayload)
      .eq("id", jobId)
      .eq("customer_id", user.id)
      .in("status", ["Draft", "Open", "Offers received"])
      .select()
      .single();
    job = retry.data;
    updateError = retry.error;
  }

  if (updateError || !job) {
    handleSupabaseError(updateError, "update draft job");
  }

  return {
    id: String(job.id),
    customerId: String(job.customer_id),
    title: String(job.title),
    description: String(job.description),
    categoryId: Number(job.category_id),
    areaId: Number(job.area_id),
    budgetMin: job.budget_min !== null ? Number(job.budget_min) : null,
    budgetMax: job.budget_max !== null ? Number(job.budget_max) : null,
    urgency: job.urgency,
    status: job.status as JobStatus,
    assignedProfessionalId: job.assigned_professional_id ? String(job.assigned_professional_id) : null,
    expiresAt: job.expires_at ? String(job.expires_at) : null,
    createdAt: String(job.created_at),
    updatedAt: String(job.updated_at),
    matchedProfessionals: 0,
    images: input.images,
  };
}

export async function fallbackPublishCustomerJob(
  jobId: string
): Promise<PublishJobResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to publish this job.");
  }

  await assertCustomerProfileCompleteInFallback(supabase, user);

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const updatedAt = new Date().toISOString();

  const { data: job, error: updateError } = await supabase
    .from("jobs")
    .update({
      status: "Open",
      expires_at: expiresAt,
      updated_at: updatedAt,
    })
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .eq("status", "Draft")
    .select()
    .single();

  if (updateError || !job) {
    handleSupabaseError(updateError, "publish job");
  }

  await supabase.from("job_events").insert({
    job_id: jobId,
    from_status: "Draft",
    to_status: "Open",
    actor_id: user.id,
    note: "Job published by customer.",
  });

  let matchedCount = 0;
  const jobTargetProId =
    typeof (job as { target_professional_id?: unknown }).target_professional_id === "string"
      ? String((job as { target_professional_id?: unknown }).target_professional_id)
      : null;

  if (jobTargetProId) {
    matchedCount = 1;
    try {
      await supabase.rpc("notify_direct_job_request", {
        p_job_id: jobId,
      });
    } catch {
      // Non-fatal if RPC is unavailable
    }
  } else {
    try {
      const { data: notifiedCount, error: notifyErr } = await supabase.rpc(
        "notify_job_opportunity_professionals",
        {
          p_job_id: jobId,
        }
      );
      if (!notifyErr && typeof notifiedCount === "number") {
        matchedCount = notifiedCount;
      }
    } catch {
      matchedCount = 0;
    }
  }

  return {
    id: String(job.id),
    previousStatus: "Draft",
    status: "Open",
    expiresAt,
    matchedProfessionals: matchedCount,
    updatedAt,
  };
}

export async function fallbackCancelCustomerJob(
  jobId: string,
  reason?: string
): Promise<JobStatusChangeResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to cancel this job.");
  }

  const { data: currentJob, error: fetchErr } = await supabase
    .from("jobs")
    .select("status")
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .single();

  if (fetchErr || !currentJob) {
    handleSupabaseError(fetchErr, "find job to cancel");
  }

  const previousStatus = currentJob.status as JobStatus;
  const updatedAt = new Date().toISOString();

  const { error: updateError } = await supabase
    .from("jobs")
    .update({
      status: "Cancelled",
      updated_at: updatedAt,
    })
    .eq("id", jobId)
    .eq("customer_id", user.id);

  if (updateError) {
    handleSupabaseError(updateError, "cancel job");
  }

  // Reject any pending offers
  await supabase
    .from("offers")
    .update({ status: "rejected" })
    .eq("job_id", jobId)
    .eq("status", "pending");

  await supabase.from("job_events").insert({
    job_id: jobId,
    from_status: previousStatus,
    to_status: "Cancelled",
    actor_id: user.id,
    note: reason?.trim() || "Cancelled by customer.",
  });

  return {
    id: jobId,
    previousStatus,
    status: "Cancelled",
    updatedAt,
  };
}

export async function fallbackDeleteCustomerJob(
  jobId: string
): Promise<{ id: string; deleted: boolean }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to delete this job.");
  }

  const { error } = await supabase
    .from("jobs")
    .delete()
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .in("status", ["Draft", "Open", "Offers received", "Cancelled", "Expired"]);

  if (error) {
    handleSupabaseError(error, "delete job");
  }

  return { id: jobId, deleted: true };
}

export async function fallbackAcceptJobOffer(
  jobId: string,
  offerId: string
): Promise<AcceptOfferResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to accept this offer.");
  }

  await assertCustomerProfileCompleteInFallback(supabase, user);

  const { data: offer, error: offerErr } = await supabase
    .from("offers")
    .select("id, professional_id, status")
    .eq("id", offerId)
    .eq("job_id", jobId)
    .single();

  if (offerErr || !offer) {
    handleSupabaseError(offerErr, "retrieve offer");
  }

  const updatedAt = new Date().toISOString();

  // Accept selected offer
  await supabase
    .from("offers")
    .update({ status: "accepted" })
    .eq("id", offerId);

  // Reject other offers on this job
  await supabase
    .from("offers")
    .update({ status: "rejected" })
    .eq("job_id", jobId)
    .neq("id", offerId);

  // Assign professional and set status to Assigned
  const { error: jobUpdateErr } = await supabase
    .from("jobs")
    .update({
      status: "Assigned",
      assigned_professional_id: offer.professional_id,
      updated_at: updatedAt,
    })
    .eq("id", jobId)
    .eq("customer_id", user.id);

  if (jobUpdateErr) {
    handleSupabaseError(jobUpdateErr, "assign job");
  }

  // Log job event
  await supabase.from("job_events").insert({
    job_id: jobId,
    from_status: "Open",
    to_status: "Assigned",
    actor_id: user.id,
    note: "Offer accepted.",
  });

  // Ensure conversation exists via SECURITY DEFINER RPC (safe under locked-down RLS)
  let conversationId = "";
  try {
    const { data: ensuredConvId, error: convRpcErr } = await supabase.rpc(
      "ensure_job_conversation",
      { p_job_id: jobId }
    );
    if (!convRpcErr && typeof ensuredConvId === "string" && ensuredConvId) {
      conversationId = ensuredConvId;
    }
  } catch {
    // Fall back to direct SELECT below
  }

  if (!conversationId) {
    const { data: existingConv } = await supabase
      .from("conversations")
      .select("id")
      .eq("job_id", jobId)
      .maybeSingle();

    if (existingConv?.id) {
      conversationId = String(existingConv.id);
    }
  }

  return {
    jobId,
    previousStatus: "Open",
    status: "Assigned",
    acceptedOfferId: offerId,
    assignedProfessionalId: offer.professional_id,
    conversationId,
    updatedAt,
  };
}

export async function fallbackCompleteCustomerJob(
  jobId: string
): Promise<JobStatusChangeResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to confirm completion.");
  }

  const updatedAt = new Date().toISOString();

  const { error: updateErr } = await supabase
    .from("jobs")
    .update({
      status: "Completed",
      updated_at: updatedAt,
    })
    .eq("id", jobId)
    .eq("customer_id", user.id);

  if (updateErr) {
    handleSupabaseError(updateErr, "complete job");
  }

  await supabase.from("job_events").insert({
    job_id: jobId,
    from_status: "In progress",
    to_status: "Completed",
    actor_id: user.id,
    note: "Customer confirmed job completed.",
  });

  return {
    id: jobId,
    previousStatus: "In progress",
    status: "Completed",
    updatedAt,
  };
}

export async function fallbackDisputeCustomerJob(
  jobId: string,
  reason: string
): Promise<JobStatusChangeResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to dispute this job.");
  }

  const updatedAt = new Date().toISOString();

  const { data: currentJob } = await supabase
    .from("jobs")
    .select("status")
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .single();

  const previousStatus = (currentJob?.status ?? "In progress") as JobStatus;

  const { error: updateErr } = await supabase
    .from("jobs")
    .update({
      status: "Disputed",
      updated_at: updatedAt,
    })
    .eq("id", jobId)
    .eq("customer_id", user.id);

  if (updateErr) {
    handleSupabaseError(updateErr, "dispute job");
  }

  await supabase.from("job_events").insert({
    job_id: jobId,
    from_status: previousStatus,
    to_status: "Disputed",
    actor_id: user.id,
    note: reason.trim(),
  });

  return {
    id: jobId,
    previousStatus,
    status: "Disputed",
    updatedAt,
  };
}

export async function fallbackCreateJobReview(
  jobId: string,
  rating: number,
  comment?: string
): Promise<CreateReviewResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Please sign in to submit a review.");
  }

  const { data: job, error: jobErr } = await supabase
    .from("jobs")
    .select("assigned_professional_id")
    .eq("id", jobId)
    .eq("customer_id", user.id)
    .single();

  if (jobErr || !job || !job.assigned_professional_id) {
    handleSupabaseError(jobErr, "find completed job for review");
  }

  const { data: review, error: reviewErr } = await supabase
    .from("reviews")
    .insert({
      job_id: jobId,
      reviewer_id: user.id,
      professional_id: job.assigned_professional_id,
      rating,
      comment: comment?.trim() || null,
    })
    .select()
    .single();

  if (reviewErr || !review) {
    handleSupabaseError(reviewErr, "submit review");
  }

  return {
    id: String(review.id),
    jobId: String(review.job_id),
    reviewerId: String(review.reviewer_id),
    professionalId: String(review.professional_id),
    rating: Number(review.rating),
    comment: review.comment ? String(review.comment) : null,
    createdAt: String(review.created_at),
  };
}

const FALLBACK_CATEGORY_KEYWORDS: Record<string, readonly string[]> = {
  plumbing: ["plumb", "pipe", "faucet", "tap", "sink", "drain", "toilet", "geyser", "leak", "water tank", "pani", "nal"],
  electrical: ["electric", "wiring", "wire", "breaker", "socket", "switch", "ups", "inverter", "fan", "voltage", "bijli"],
  painting: ["paint", "primer", "emulsion", "putty", "enamel", "whitewash", "distemper", "varnish", "rang"],
  carpentry: ["carpent", "wood", "timber", "wardrobe", "cabinet", "cupboard", "hinge", "furniture", "door", "shelf"],
  "ac repair and installation": ["ac ", " ac", "air condition", "hvac", "split ac", "inverter ac", "compressor", "cooling", "refrigerant"],
  "appliance repair": ["appliance", "fridge", "refrigerator", "freezer", "washing machine", "microwave", "oven", "dryer"],
  masonry: ["mason", "cement", "concrete", "brick", "plaster", "tile", "marble", "grout", "screed", "crack"],
  "home cleaning": ["clean", "deep clean", "sofa", "carpet", "sanitiz", "dust", "vacuum", "scrub", "safai"],
};

export async function fallbackSuggestJobCategory(
  text: string
): Promise<CategorySuggestionResponse> {
  const supabase = createClient();
  const lower = text.toLowerCase();

  const allCategories = await fetchClientCategories(supabase);
  const categories = allCategories.filter((c) => c.is_active);

  if (categories.length === 0) {
    return { suggestedCategoryId: null, suggestedCategoryName: null, confidence: 0 };
  }

  let bestCat: (typeof categories)[number] | null = null;
  let bestHits = 0;

  for (const cat of categories) {
    const nameLower = cat.name.toLowerCase();
    const tokens = nameLower.split(/\s+/);
    const keywords = FALLBACK_CATEGORY_KEYWORDS[nameLower] ?? [];
    let hits = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) hits += 1;
    }
    if (tokens.some((token: string) => token.length > 3 && lower.includes(token))) {
      hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestCat = cat;
    }
  }

  if (bestCat) {
    return {
      suggestedCategoryId: Number(bestCat.id),
      suggestedCategoryName: String(bestCat.name),
      confidence: 0.75,
    };
  }

  return { suggestedCategoryId: null, suggestedCategoryName: null, confidence: 0 };
}
