import {
  getCachedContactPhone,
  getCachedProfileRow,
  getCachedProProfileRow,
  getCachedUser,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import { normalizeGender } from "@/utils/gender";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import {
  parseJobImagesColumn,
  signJobImages,
  type JobImageMetadata,
  type JobImageWithUrl,
} from "@/lib/jobs/images";
import { fetchProfessionalLevelOverview } from "@/lib/levels/queries";
import {
  type ProfessionalXpEvent,
  type XpEventType,
} from "@/lib/levels/xp";
import {
  isMissingTargetRoleColumnError,
  matchesNotificationRole,
} from "@/lib/notifications/role-filter";
import type { ProAnalyticsData } from "@/lib/analytics/types";
import { computeProfessionalAnalyticsFromData } from "@/lib/pro/analytics";
import type {
  AreaOption,
  CategoryOption,
  CustomerNotificationItem,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  JobStatus,
  JobUrgency,
  OfferStatus,
  OpportunityJobRow,
  ProfessionalAssignedJobRow,
  ProfessionalAvailability,
  ProfessionalBaseLocation,
  ProfessionalOfferRow,
  ProfessionalProfileFullData,
  ProfessionalReviewRow,
  ProfessionalStatsData,
} from "@/lib/pro/types";
import { sortOpportunities } from "@/lib/pro/opportunity-sort";

let professionalOverviewRpcAvailable: boolean | null = null;

function isMissingRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42883" || err.code === "PGRST202") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("schema cache");
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "42703" || (err.message ?? "").toLowerCase().includes("column");
}

function getFirstName(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return "Customer";
  return trimmed.split(/\s+/)[0] || "Customer";
}

/**
 * Lightweight lookup for Opportunities pages — fetches only skills/areas plus cached reference data
 * instead of the full 20-query professional profile bundle.
 */
export async function fetchProfessionalMatchingScope(
  professionalId: string
): Promise<{
  categories: CategoryOption[];
  areas: AreaOption[];
  myCategoryIds: number[];
  myAreaIds: number[];
}> {
  const [supabase, { categories, areas }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  const [skillsRes, proAreasRes] = await Promise.all([
    supabase
      .from("professional_skills")
      .select("category_id")
      .eq("professional_id", professionalId),
    supabase
      .from("professional_areas")
      .select("area_id")
      .eq("professional_id", professionalId),
  ]);

  return {
    categories,
    areas,
    myCategoryIds: (skillsRes.data ?? []).map((s) => Number(s.category_id)),
    myAreaIds: (proAreasRes.data ?? []).map((a) => Number(a.area_id)),
  };
}

export async function fetchProfessionalProfileData(
  professionalId: string,
  email: string
): Promise<{
  profile: ProfessionalProfileFullData;
  categories: CategoryOption[];
  areas: AreaOption[];
}> {
  const [
    supabase,
    cachedUser,
    profileRow,
    proRow,
    phoneNumber,
    levelOverview,
    { categories, areas },
  ] = await Promise.all([
    getServerSupabase(),
    getCachedUser(),
    getCachedProfileRow(professionalId),
    getCachedProProfileRow(professionalId),
    getCachedContactPhone(professionalId),
    fetchProfessionalLevelOverview(professionalId),
    getCachedReferenceMaps(),
  ]);

  const [skillsRes, proAreasRes, proLocRes, xpEventsRes] = await Promise.all([
    supabase
      .from("professional_skills")
      .select("category_id")
      .eq("professional_id", professionalId),
    supabase
      .from("professional_areas")
      .select("area_id")
      .eq("professional_id", professionalId),
    supabase
      .from("professional_locations")
      .select("lat, lng, base_area_id, travel_minutes")
      .eq("profile_id", professionalId)
      .maybeSingle(),
    supabase
      .from("professional_xp_events")
      .select(
        "id, professional_id, event_type, xp_delta, xp_after, level_before, level_after, job_id, review_id, rating, job_title, seen_at, created_at"
      )
      .eq("professional_id", professionalId)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const baseLocation: ProfessionalBaseLocation | null =
    !proLocRes.error && proLocRes.data
      ? {
          lat: Number(proLocRes.data.lat),
          lng: Number(proLocRes.data.lng),
          base_area_id: Number(proLocRes.data.base_area_id),
          travel_minutes: Number(proLocRes.data.travel_minutes ?? 30),
        }
      : null;

  const availability: ProfessionalAvailability =
    proRow?.availability ?? "available";

  const userMeta = cachedUser?.user_metadata ?? {};
  const resolvedGender =
    profileRow?.gender ?? normalizeGender(userMeta.gender);

  const profileAddr = profileRow?.address ?? "";
  const proAddr =
    typeof proRow?.residential_address === "string" &&
    proRow.residential_address.trim()
      ? proRow.residential_address.trim()
      : "";
  const metaAddr =
    typeof userMeta.address === "string" ? userMeta.address.trim() : "";
  const resolvedAddress = profileAddr || proAddr || metaAddr;

  const recentXpEvents: ProfessionalXpEvent[] =
    !xpEventsRes.error && Array.isArray(xpEventsRes.data)
      ? xpEventsRes.data.map((ev) => ({
          id: String(ev.id),
          professional_id: String(ev.professional_id),
          event_type: String(ev.event_type) as XpEventType,
          xp_delta: Number(ev.xp_delta ?? 0),
          xp_after: Number(ev.xp_after ?? 0),
          level_before: Number(ev.level_before ?? 1),
          level_after: Number(ev.level_after ?? 1),
          job_id: ev.job_id ? String(ev.job_id) : null,
          review_id: ev.review_id ? String(ev.review_id) : null,
          rating:
            ev.rating !== null && ev.rating !== undefined
              ? Number(ev.rating)
              : null,
          job_title: ev.job_title ? String(ev.job_title) : null,
          seen_at: ev.seen_at ? String(ev.seen_at) : null,
          created_at: String(ev.created_at),
        }))
      : [];

  const proRatingCount = Number(proRow?.rating_count ?? 0);
  const proRatingSum = Number(proRow?.rating_sum ?? 0);
  const computedAvgRating =
    proRatingCount > 0 && proRatingSum > 0
      ? Number((proRatingSum / proRatingCount).toFixed(2))
      : proRatingCount > 0
        ? Number(proRow?.avg_rating_bayes ?? 0)
        : null;

  const profile: ProfessionalProfileFullData = {
    profile_id: professionalId,
    full_name: String(profileRow?.full_name || "Professional"),
    gender: resolvedGender,
    address: resolvedAddress,
    email,
    avatar_url: proRow?.avatar_url ?? null,
    phone: phoneNumber ?? "",
    bio: String(proRow?.bio || ""),
    years_experience: Number(proRow?.years_experience ?? 0),
    availability,
    verified: Boolean(proRow?.verified),
    status: proRow?.status ?? "approved",
    applied_at: proRow?.applied_at ?? null,
    reviewed_at: proRow?.reviewed_at ?? null,
    rating_count: proRatingCount,
    avg_rating: computedAvgRating,
    avg_rating_bayes: Number(proRow?.avg_rating_bayes ?? 0),
    xp: levelOverview.xp,
    level: levelOverview.level,
    recent_xp_events: recentXpEvents,
    category_ids: (skillsRes.data ?? []).map((s) => Number(s.category_id)),
    area_ids: (proAreasRes.data ?? []).map((a) => Number(a.area_id)),
    default_area_id: profileRow?.area_id ?? null,
    base_location: baseLocation,
  };

  return { profile, categories, areas };
}

export async function fetchProfessionalOpportunities(
  professionalId: string
): Promise<OpportunityJobRow[]> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);
  const nowIso = new Date().toISOString();

  const jobsRes = await supabase
    .from("jobs")
    .select(
      "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, approx_lat, approx_lng, target_professional_id, preferred_date, images, expires_at, created_at, updated_at"
    )
    .in("status", ["Open", "Offers received"])
    .neq("customer_id", professionalId)
    .order("created_at", { ascending: false })
    .limit(80);

  const [fallbackJobsRes, myOffersRes] = await Promise.all([
    isMissingColumnError(jobsRes.error)
      ? supabase
          .from("jobs")
          .select(
            "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, expires_at, created_at, updated_at"
          )
          .in("status", ["Open", "Offers received"])
          .neq("customer_id", professionalId)
          .order("created_at", { ascending: false })
          .limit(80)
      : Promise.resolve(null),
    supabase
      .from("offers")
      .select(
        "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
      )
      .eq("professional_id", professionalId)
      .limit(200),
  ]);

  const rawJobsData = (
    fallbackJobsRes ? fallbackJobsRes.data : jobsRes.data
  ) as Array<Record<string, unknown>> | null;

  const rawJobs = (rawJobsData ?? []).filter((j) => {
    if (!j.expires_at) return true;
    return String(j.expires_at) > nowIso;
  });

  if (rawJobs.length === 0) {
    return [];
  }

  const jobIds = rawJobs.map((j) => String(j.id));
  const customerIds = Array.from(
    new Set(rawJobs.map((j) => String(j.customer_id)))
  );

  const parsedImagesByJob = new Map<string, JobImageMetadata[]>();
  const firstImagesToSign: JobImageMetadata[] = [];
  for (const row of rawJobs) {
    if (row.images === undefined) continue;
    const parsed = parseJobImagesColumn(row.images);
    if (parsed.length > 0) {
      parsedImagesByJob.set(String(row.id), parsed);
      firstImagesToSign.push(parsed[0]);
    }
  }

  const [countsRes, customerProfilesRes, signedFirstList] = await Promise.all([
    supabase.rpc("job_offer_counts", { p_job_ids: jobIds }),
    customerIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", customerIds)
      : Promise.resolve({ data: [] }),
    firstImagesToSign.length > 0
      ? signJobImages(supabase, firstImagesToSign)
      : Promise.resolve([]),
  ]);

  const signedByPath = new Map<string, JobImageWithUrl>();
  for (const s of signedFirstList) {
    signedByPath.set(s.path, s);
  }

  const customerNameMap = new Map<string, string>();
  for (const p of customerProfilesRes.data ?? []) {
    customerNameMap.set(String(p.id), getFirstName(String(p.full_name || "")));
  }

  const offerCountMap = new Map<string, number>();
  if (Array.isArray(countsRes.data)) {
    for (const row of countsRes.data as {
      job_id?: string;
      active_offer_count?: number;
    }[]) {
      if (row.job_id) {
        offerCountMap.set(String(row.job_id), Number(row.active_offer_count ?? 0));
      }
    }
  }

  const myOfferByJobId = new Map<string, ProfessionalOfferRow>();
  for (const o of myOffersRes.data ?? []) {
    const jId = String(o.job_id);
    myOfferByJobId.set(jId, {
      id: String(o.id),
      job_id: jId,
      professional_id: String(o.professional_id),
      price: Number(o.price),
      inspection_fee: Number(o.inspection_fee ?? 0),
      eta_minutes: Number(o.eta_minutes),
      message: o.message ? String(o.message) : null,
      status: String(o.status) as OfferStatus,
      created_at: String(o.created_at),
      job_title: "",
      job_status: "Open",
      job_urgency: "normal",
      category_name: "",
      area_name: "",
    });
  }

  const mapped: OpportunityJobRow[] = [];
  for (const job of rawJobs) {
    const id = String(job.id);
    const targetId = job.target_professional_id
      ? String(job.target_professional_id)
      : null;
    if (targetId && targetId !== professionalId) {
      continue;
    }

    const catName = categoryMap.get(Number(job.category_id)) ?? "General";
    const arName = areaMap.get(Number(job.area_id)) ?? "Lahore";
    const myOffer = myOfferByJobId.get(id) ?? null;
    if (myOffer) {
      myOffer.job_title = String(job.title);
      myOffer.job_status = String(job.status) as JobStatus;
      myOffer.job_urgency = (
        job.urgency === "urgent" ? "urgent" : "normal"
      ) as JobUrgency;
      myOffer.category_name = catName;
      myOffer.area_name = arName;
    }

    mapped.push({
      id,
      customer_id: String(job.customer_id),
      title: String(job.title),
      description: String(job.description),
      category_id: Number(job.category_id),
      area_id: Number(job.area_id),
      approx_lat:
        job.approx_lat !== null && job.approx_lat !== undefined
          ? Number(job.approx_lat)
          : null,
      approx_lng:
        job.approx_lng !== null && job.approx_lng !== undefined
          ? Number(job.approx_lng)
          : null,
      budget_min:
        job.budget_min !== null && job.budget_min !== undefined
          ? Number(job.budget_min)
          : null,
      budget_max:
        job.budget_max !== null && job.budget_max !== undefined
          ? Number(job.budget_max)
          : null,
      urgency: (job.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
      status: String(job.status) as JobStatus,
      target_professional_id: targetId,
      preferred_date: job.preferred_date ? String(job.preferred_date) : null,
      is_direct_request: targetId === professionalId,
      expires_at: job.expires_at ? String(job.expires_at) : null,
      created_at: String(job.created_at),
      updated_at: String(job.updated_at),
      category_name: catName,
      area_name: arName,
      customer_first_name:
        customerNameMap.get(String(job.customer_id)) ?? "Customer",
      active_offer_count: offerCountMap.get(id) ?? 0,
      my_offer: myOffer,
      images: (() => {
        const metas = parsedImagesByJob.get(id);
        if (!metas || metas.length === 0) return [];
        const firstSigned = signedByPath.get(metas[0].path);
        if (!firstSigned) return [];
        return metas.map((m, idx) =>
          idx === 0 ? firstSigned : { ...m, url: "" }
        );
      })(),
    });
  }

  return sortOpportunities(mapped);
}

export async function fetchOpportunityDetail(
  jobId: string,
  professionalId: string
): Promise<OpportunityJobRow | null> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  let rawJobRes = await supabase
    .from("jobs")
    .select(
      "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, approx_lat, approx_lng, target_professional_id, preferred_date, images, expires_at, created_at, updated_at"
    )
    .eq("id", jobId)
    .maybeSingle();

  if (isMissingColumnError(rawJobRes.error)) {
    rawJobRes = await supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, expires_at, created_at, updated_at"
      )
      .eq("id", jobId)
      .maybeSingle() as unknown as typeof rawJobRes;
  }

  const rawJob = rawJobRes.data as Record<string, unknown> | null;
  if (!rawJob) {
    return null;
  }

  const targetProfessionalId = rawJob.target_professional_id
    ? String(rawJob.target_professional_id)
    : null;
  if (targetProfessionalId && targetProfessionalId !== professionalId) {
    return null;
  }

  const parsedDetailImages = parseJobImagesColumn(rawJob.images);

  const [customerProfileRes, myOfferResInitial, countsRes, signedDetailImages] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("full_name")
        .eq("id", String(rawJob.customer_id))
        .maybeSingle(),
      supabase
        .from("offers")
        .select(
          "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at, counter_price, counter_inspection_fee, counter_message, counter_at, counter_status"
        )
        .eq("job_id", jobId)
        .eq("professional_id", professionalId)
        .maybeSingle(),
      supabase.rpc("job_offer_counts", { p_job_ids: [jobId] }),
      parsedDetailImages.length > 0
        ? signJobImages(supabase, parsedDetailImages)
        : Promise.resolve([]),
    ]);

  let myOfferRow = myOfferResInitial.data as Record<string, unknown> | null;
  if (isMissingColumnError(myOfferResInitial.error)) {
    const fallbackOfferRes = await supabase
      .from("offers")
      .select(
        "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
      )
      .eq("job_id", jobId)
      .eq("professional_id", professionalId)
      .maybeSingle();
    myOfferRow = fallbackOfferRes.data as Record<string, unknown> | null;
  }

  const preferredDate = rawJob.preferred_date ? String(rawJob.preferred_date) : null;

  let activeCount = 0;
  if (Array.isArray(countsRes.data) && countsRes.data.length > 0) {
    const first = countsRes.data[0] as { active_offer_count?: number };
    activeCount = Number(first.active_offer_count ?? 0);
  }

  const categoryName = categoryMap.get(Number(rawJob.category_id)) ?? "General";
  const areaName = areaMap.get(Number(rawJob.area_id)) ?? "Lahore";

  const myOffer: ProfessionalOfferRow | null = myOfferRow
    ? {
        id: String(myOfferRow.id),
        job_id: String(myOfferRow.job_id),
        professional_id: String(myOfferRow.professional_id),
        price: Number(myOfferRow.price),
        inspection_fee: Number(myOfferRow.inspection_fee ?? 0),
        eta_minutes: Number(myOfferRow.eta_minutes),
        message: myOfferRow.message ? String(myOfferRow.message) : null,
        status: String(myOfferRow.status) as OfferStatus,
        created_at: String(myOfferRow.created_at),
        counter_price:
          myOfferRow.counter_price !== null &&
          myOfferRow.counter_price !== undefined
            ? Number(myOfferRow.counter_price)
            : null,
        counter_inspection_fee:
          myOfferRow.counter_inspection_fee !== null &&
          myOfferRow.counter_inspection_fee !== undefined
            ? Number(myOfferRow.counter_inspection_fee)
            : null,
        counter_message: myOfferRow.counter_message
          ? String(myOfferRow.counter_message)
          : null,
        counter_at: myOfferRow.counter_at ? String(myOfferRow.counter_at) : null,
        counter_status: myOfferRow.counter_status
          ? (String(myOfferRow.counter_status) as
              | "pending"
              | "accepted"
              | "declined")
          : null,
        job_title: String(rawJob.title),
        job_status: String(rawJob.status) as JobStatus,
        job_urgency: (
          rawJob.urgency === "urgent" ? "urgent" : "normal"
        ) as JobUrgency,
        category_name: categoryName,
        area_name: areaName,
      }
    : null;

  return {
    id: String(rawJob.id),
    customer_id: String(rawJob.customer_id),
    title: String(rawJob.title),
    description: String(rawJob.description),
    category_id: Number(rawJob.category_id),
    area_id: Number(rawJob.area_id),
    approx_lat:
      rawJob.approx_lat !== null && rawJob.approx_lat !== undefined
        ? Number(rawJob.approx_lat)
        : null,
    approx_lng:
      rawJob.approx_lng !== null && rawJob.approx_lng !== undefined
        ? Number(rawJob.approx_lng)
        : null,
    budget_min:
      rawJob.budget_min !== null && rawJob.budget_min !== undefined
        ? Number(rawJob.budget_min)
        : null,
    budget_max:
      rawJob.budget_max !== null && rawJob.budget_max !== undefined
        ? Number(rawJob.budget_max)
        : null,
    urgency: (rawJob.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
    status: String(rawJob.status) as JobStatus,
    target_professional_id: targetProfessionalId,
    preferred_date: preferredDate,
    is_direct_request: targetProfessionalId === professionalId,
    expires_at: rawJob.expires_at ? String(rawJob.expires_at) : null,
    created_at: String(rawJob.created_at),
    updated_at: String(rawJob.updated_at),
    category_name: categoryName,
    area_name: areaName,
    customer_first_name: getFirstName(
      customerProfileRes.data?.full_name
        ? String(customerProfileRes.data.full_name)
        : null
    ),
    active_offer_count: activeCount,
    my_offer: myOffer,
    images: signedDetailImages,
  };
}

export async function fetchProfessionalOffers(
  professionalId: string
): Promise<ProfessionalOfferRow[]> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  let offersRes = await supabase
    .from("offers")
    .select(
      "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at, counter_price, counter_inspection_fee, counter_message, counter_at, counter_status"
    )
    .eq("professional_id", professionalId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (isMissingColumnError(offersRes.error)) {
    offersRes = await supabase
      .from("offers")
      .select(
        "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
      )
      .eq("professional_id", professionalId)
      .order("created_at", { ascending: false })
      .limit(100) as unknown as typeof offersRes;
  }

  const rawOffers = (offersRes.data ?? []) as Array<Record<string, unknown>>;
  if (rawOffers.length === 0) {
    return [];
  }

  const jobIds = Array.from(new Set(rawOffers.map((o) => String(o.job_id))));
  const { data: jobsData } = await supabase
    .from("jobs")
    .select("id, title, status, urgency, category_id, area_id")
    .in("id", jobIds);

  const jobMap = new Map<
    string,
    {
      title: string;
      status: JobStatus;
      urgency: JobUrgency;
      category_name: string;
      area_name: string;
    }
  >();

  for (const j of jobsData ?? []) {
    jobMap.set(String(j.id), {
      title: String(j.title),
      status: String(j.status) as JobStatus,
      urgency: (j.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
      category_name: categoryMap.get(Number(j.category_id)) ?? "General",
      area_name: areaMap.get(Number(j.area_id)) ?? "Lahore",
    });
  }

  return rawOffers.map((o) => {
    const jId = String(o.job_id);
    const jMeta = jobMap.get(jId);
    return {
      id: String(o.id),
      job_id: jId,
      professional_id: String(o.professional_id),
      price: Number(o.price),
      inspection_fee: Number(o.inspection_fee ?? 0),
      eta_minutes: Number(o.eta_minutes),
      message: o.message ? String(o.message) : null,
      status: String(o.status) as OfferStatus,
      created_at: String(o.created_at),
      counter_price:
        o.counter_price !== null && o.counter_price !== undefined
          ? Number(o.counter_price)
          : null,
      counter_inspection_fee:
        o.counter_inspection_fee !== null &&
        o.counter_inspection_fee !== undefined
          ? Number(o.counter_inspection_fee)
          : null,
      counter_message: o.counter_message ? String(o.counter_message) : null,
      counter_at: o.counter_at ? String(o.counter_at) : null,
      counter_status: o.counter_status
        ? (String(o.counter_status) as "pending" | "accepted" | "declined")
        : null,
      job_title: jMeta?.title ?? "Customer job",
      job_status: jMeta?.status ?? ("Closed" as JobStatus),
      job_urgency: jMeta?.urgency ?? "normal",
      category_name: jMeta?.category_name ?? "General",
      area_name: jMeta?.area_name ?? "Lahore",
    };
  });
}

export async function fetchProfessionalAssignedJobs(
  professionalId: string
): Promise<ProfessionalAssignedJobRow[]> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  const [jobsRes, offersRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("assigned_professional_id", professionalId)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("offers")
      .select("job_id, price, inspection_fee, eta_minutes, status")
      .eq("professional_id", professionalId)
      .eq("status", "accepted")
      .limit(100),
  ]);

  const rawJobs = jobsRes.data ?? [];
  if (rawJobs.length === 0) {
    return [];
  }

  const jobIds = rawJobs.map((j) => String(j.id));
  const customerIds = Array.from(
    new Set(rawJobs.map((j) => String(j.customer_id)))
  );

  const [profilesRes, reviewsRes, convsRes] = await Promise.all([
    customerIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", customerIds)
      : Promise.resolve({ data: [] }),
    supabase.from("reviews").select("job_id").in("job_id", jobIds),
    supabase.from("conversations").select("id, job_id").in("job_id", jobIds),
  ]);

  const conversationMap = new Map<string, string>();
  if (!convsRes.error && Array.isArray(convsRes.data)) {
    for (const c of convsRes.data) {
      if (c.job_id && c.id) {
        conversationMap.set(String(c.job_id), String(c.id));
      }
    }
  }

  const customerNameMap = new Map<string, string>();
  for (const p of profilesRes.data ?? []) {
    customerNameMap.set(String(p.id), String(p.full_name || "Customer"));
  }

  const acceptedOfferMap = new Map<
    string,
    { price: number; inspection_fee: number; eta_minutes: number }
  >();
  for (const o of offersRes.data ?? []) {
    acceptedOfferMap.set(String(o.job_id), {
      price: Number(o.price),
      inspection_fee: Number(o.inspection_fee ?? 0),
      eta_minutes: Number(o.eta_minutes),
    });
  }

  const reviewedSet = new Set<string>(
    (reviewsRes.data ?? []).map((r) => String(r.job_id))
  );

  return rawJobs.map((job) => {
    const id = String(job.id);
    const offer = acceptedOfferMap.get(id);
    return {
      id,
      customer_id: String(job.customer_id),
      title: String(job.title),
      description: String(job.description),
      category_id: Number(job.category_id),
      area_id: Number(job.area_id),
      budget_min:
        job.budget_min !== null && job.budget_min !== undefined
          ? Number(job.budget_min)
          : null,
      budget_max:
        job.budget_max !== null && job.budget_max !== undefined
          ? Number(job.budget_max)
          : null,
      urgency: (job.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
      status: String(job.status) as JobStatus,
      assigned_professional_id: String(job.assigned_professional_id),
      expires_at: job.expires_at ? String(job.expires_at) : null,
      work_started_at: job.work_started_at ? String(job.work_started_at) : null,
      professional_marked_done_at: job.professional_marked_done_at
        ? String(job.professional_marked_done_at)
        : null,
      created_at: String(job.created_at),
      updated_at: String(job.updated_at),
      category_name: categoryMap.get(Number(job.category_id)) ?? "General",
      area_name: areaMap.get(Number(job.area_id)) ?? "Lahore",
      customer_name:
        customerNameMap.get(String(job.customer_id)) ?? "Customer",
      agreed_price: offer?.price ?? null,
      agreed_inspection_fee: offer?.inspection_fee ?? null,
      agreed_eta_minutes: offer?.eta_minutes ?? null,
      has_review: reviewedSet.has(id),
      conversation_id: conversationMap.get(id) ?? null,
    };
  });
}

export async function fetchProfessionalJobDetail(
  jobId: string,
  professionalId: string
): Promise<{
  job: ProfessionalAssignedJobRow | null;
  customerPhone: string | null;
  events: JobEventItem[];
  review: JobReviewItem | null;
  jobLocation: JobLocationInfo | null;
  areas: AreaOption[];
  conversationId: string | null;
}> {
  const [supabase, { categoryMap, areas, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  let rawJobRes = await supabase
    .from("jobs")
    .select(
      "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, images, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
    )
    .eq("id", jobId)
    .eq("assigned_professional_id", professionalId)
    .maybeSingle();

  if (isMissingColumnError(rawJobRes.error)) {
    rawJobRes = await supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("id", jobId)
      .eq("assigned_professional_id", professionalId)
      .maybeSingle() as unknown as typeof rawJobRes;
  }

  const rawJob = rawJobRes.data as Record<string, unknown> | null;
  if (!rawJob) {
    return {
      job: null,
      customerPhone: null,
      events: [],
      review: null,
      jobLocation: null,
      areas: [],
      conversationId: null,
    };
  }

  const customerId = String(rawJob.customer_id);
  const parsedJobImages = parseJobImagesColumn(rawJob.images);

  const [
    customerProfileRes,
    contactRes,
    offerRes,
    eventsRes,
    reviewRes,
    jobLocRes,
    convRes,
    signedJobImages,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", customerId)
      .maybeSingle(),
    supabase
      .from("contact_details")
      .select("phone")
      .eq("profile_id", customerId)
      .maybeSingle(),
    supabase
      .from("offers")
      .select("price, inspection_fee, eta_minutes")
      .eq("job_id", jobId)
      .eq("professional_id", professionalId)
      .eq("status", "accepted")
      .maybeSingle(),
    supabase
      .from("job_events")
      .select("id, job_id, from_status, to_status, actor_id, note, at")
      .eq("job_id", jobId)
      .order("at", { ascending: true })
      .limit(100),
    supabase
      .from("reviews")
      .select(
        "id, job_id, reviewer_id, professional_id, rating, comment, created_at"
      )
      .eq("job_id", jobId)
      .maybeSingle(),
    supabase
      .from("job_locations")
      .select("lat, lng, address_note")
      .eq("job_id", jobId)
      .maybeSingle(),
    supabase
      .from("conversations")
      .select("id")
      .eq("job_id", jobId)
      .maybeSingle(),
    parsedJobImages.length > 0
      ? signJobImages(supabase, parsedJobImages)
      : Promise.resolve([]),
  ]);

  const customerName = customerProfileRes.data?.full_name
    ? String(customerProfileRes.data.full_name)
    : "Customer";

  const events: JobEventItem[] = (eventsRes.data ?? []).map((ev) => ({
    id: String(ev.id),
    job_id: String(ev.job_id),
    from_status: ev.from_status ? String(ev.from_status) : null,
    to_status: String(ev.to_status),
    actor_id: ev.actor_id ? String(ev.actor_id) : null,
    actor_name: ev.actor_id
      ? ev.actor_id === professionalId
        ? "You"
        : ev.actor_id === customerId
          ? customerName
          : "Participant"
      : "System",
    note: ev.note ? String(ev.note) : null,
    at: String(ev.at),
  }));

  const review: JobReviewItem | null = reviewRes.data
    ? {
        id: String(reviewRes.data.id),
        job_id: String(reviewRes.data.job_id),
        reviewer_id: String(reviewRes.data.reviewer_id),
        professional_id: String(reviewRes.data.professional_id),
        rating: Number(reviewRes.data.rating),
        comment: reviewRes.data.comment ? String(reviewRes.data.comment) : null,
        created_at: String(reviewRes.data.created_at),
      }
    : null;

  const baseAreaName = areaMap.get(Number(rawJob.area_id)) ?? "Lahore";

  const job: ProfessionalAssignedJobRow = {
    id: String(rawJob.id),
    customer_id: customerId,
    title: String(rawJob.title),
    description: String(rawJob.description),
    category_id: Number(rawJob.category_id),
    area_id: Number(rawJob.area_id),
    budget_min:
      rawJob.budget_min !== null && rawJob.budget_min !== undefined
        ? Number(rawJob.budget_min)
        : null,
    budget_max:
      rawJob.budget_max !== null && rawJob.budget_max !== undefined
        ? Number(rawJob.budget_max)
        : null,
    urgency: (rawJob.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
    status: String(rawJob.status) as JobStatus,
    assigned_professional_id: String(rawJob.assigned_professional_id),
    expires_at: rawJob.expires_at ? String(rawJob.expires_at) : null,
    work_started_at: rawJob.work_started_at
      ? String(rawJob.work_started_at)
      : null,
    professional_marked_done_at: rawJob.professional_marked_done_at
      ? String(rawJob.professional_marked_done_at)
      : null,
    created_at: String(rawJob.created_at),
    updated_at: String(rawJob.updated_at),
    category_name: categoryMap.get(Number(rawJob.category_id)) ?? "General",
    area_name: jobLocRes.data
      ? formatAreaDisplayName(
          baseAreaName,
          jobLocRes.data.lat !== undefined ? Number(jobLocRes.data.lat) : null,
          jobLocRes.data.lng !== undefined ? Number(jobLocRes.data.lng) : null
        )
      : baseAreaName,
    customer_name: customerName,
    agreed_price: offerRes.data ? Number(offerRes.data.price) : null,
    agreed_inspection_fee: offerRes.data
      ? Number(offerRes.data.inspection_fee ?? 0)
      : null,
    agreed_eta_minutes: offerRes.data
      ? Number(offerRes.data.eta_minutes)
      : null,
    has_review: review !== null,
    conversation_id: convRes.data?.id ? String(convRes.data.id) : null,
    images: signedJobImages,
  };

  const jobLocation: JobLocationInfo | null =
    !jobLocRes.error && jobLocRes.data
      ? {
          lat: Number(jobLocRes.data.lat),
          lng: Number(jobLocRes.data.lng),
          address_note: jobLocRes.data.address_note
            ? String(jobLocRes.data.address_note)
            : null,
        }
      : null;

  return {
    job,
    customerPhone: contactRes.data?.phone
      ? String(contactRes.data.phone)
      : null,
    events,
    review,
    jobLocation,
    areas,
    conversationId: convRes.data?.id ? String(convRes.data.id) : null,
  };
}

export async function fetchProfessionalReviews(
  professionalId: string
): Promise<{
  reviews: ProfessionalReviewRow[];
  ratingCount: number;
  avgRating: number | null;
}> {
  const [supabase, proRow] = await Promise.all([
    getServerSupabase(),
    getCachedProProfileRow(professionalId),
  ]);

  const reviewsRes = await supabase
    .from("reviews")
    .select(
      "id, job_id, reviewer_id, professional_id, rating, comment, created_at"
    )
    .eq("professional_id", professionalId)
    .order("created_at", { ascending: false })
    .limit(100);

  const rawReviews = (reviewsRes.data ?? []) as Array<{
    id: string;
    job_id: string;
    reviewer_id: string;
    professional_id: string;
    rating: number;
    comment: string | null;
    created_at: string;
    is_anonymous?: boolean | null;
  }>;
  if (rawReviews.length === 0) {
    return {
      reviews: [],
      ratingCount: 0,
      avgRating: null,
    };
  }

  // Only look up job/customer metadata for explicitly non-anonymous reviews.
  const nonAnonymousReviews = rawReviews.filter(
    (r) => r.is_anonymous === false
  );
  const jobIds = Array.from(
    new Set(nonAnonymousReviews.map((r) => String(r.job_id)))
  );
  const reviewerIds = Array.from(
    new Set(nonAnonymousReviews.map((r) => String(r.reviewer_id)))
  );

  const [jobsRes, profilesRes] = await Promise.all([
    jobIds.length > 0
      ? supabase.from("jobs").select("id, title").in("id", jobIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    reviewerIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", reviewerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);

  const jobTitleMap = new Map<string, string>();
  for (const j of jobsRes.data ?? []) {
    jobTitleMap.set(String(j.id), String(j.title));
  }

  const reviewerNameMap = new Map<string, string>();
  for (const p of profilesRes.data ?? []) {
    reviewerNameMap.set(String(p.id), getFirstName(String(p.full_name || "")));
  }

  const reviews: ProfessionalReviewRow[] = rawReviews.map((r) => {
    const isAnonymous = r.is_anonymous !== false;
    if (isAnonymous) {
      return {
        id: String(r.id),
        is_anonymous: true,
        job_id: null,
        job_title: null,
        reviewer_id: null,
        reviewer_name: "Anonymous customer",
        professional_id: String(r.professional_id),
        rating: Number(r.rating),
        comment: r.comment ? String(r.comment) : null,
        created_at: String(r.created_at),
      };
    }

    return {
      id: String(r.id),
      is_anonymous: false,
      job_id: String(r.job_id),
      job_title: jobTitleMap.get(String(r.job_id)) ?? "Completed job",
      reviewer_id: String(r.reviewer_id),
      reviewer_name:
        reviewerNameMap.get(String(r.reviewer_id)) ?? "Customer",
      professional_id: String(r.professional_id),
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : null,
      created_at: String(r.created_at),
    };
  });

  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  const computedAvg = Number((sum / reviews.length).toFixed(2));
  const ratingCount =
    Number(proRow?.rating_count ?? reviews.length) || reviews.length;

  return {
    reviews,
    ratingCount,
    avgRating: computedAvg,
  };
}

export async function fetchProfessionalStats(): Promise<ProfessionalStatsData> {
  const supabase = await getServerSupabase();

  const { data } = await supabase.rpc("my_professional_stats");
  const raw =
    data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : {};

  const rawWeekly = Array.isArray(raw.weekly_offers)
    ? (raw.weekly_offers as { week_start?: string; count?: number }[])
    : [];

  return {
    offers_sent: Number(raw.offers_sent ?? 0),
    offers_accepted: Number(raw.offers_accepted ?? 0),
    offers_pending: Number(raw.offers_pending ?? 0),
    offers_rejected: Number(raw.offers_rejected ?? 0),
    offers_withdrawn: Number(raw.offers_withdrawn ?? 0),
    jobs_active: Number(raw.jobs_active ?? 0),
    jobs_completed: Number(raw.jobs_completed ?? 0),
    reviews_count: Number(raw.reviews_count ?? 0),
    avg_rating:
      raw.avg_rating !== null && raw.avg_rating !== undefined
        ? Number(raw.avg_rating)
        : null,
    completed_agreed_value: Number(raw.completed_agreed_value ?? 0),
    weekly_offers: rawWeekly.map((w) => ({
      week_start: String(w.week_start ?? ""),
      count: Number(w.count ?? 0),
    })),
  };
}

/**
 * Fetches Professional Overview payload, preferring `professional_overview()` RPC once deployed
 * (migration 038) and otherwise reusing fetched offers/assignedJobs to compute analytics in-memory.
 */
export async function fetchProfessionalOverviewData(
  professionalId: string,
  email: string
): Promise<{
  profile: ProfessionalProfileFullData;
  opportunities: OpportunityJobRow[];
  offers: ProfessionalOfferRow[];
  assignedJobs: ProfessionalAssignedJobRow[];
  analytics: ProAnalyticsData;
}> {
  if (professionalOverviewRpcAvailable !== false) {
    try {
      const [supabase, { categoryMap }] = await Promise.all([
        getServerSupabase(),
        getCachedReferenceMaps(),
      ]);
      const { data, error } = await supabase.rpc("professional_overview");
      if (!error && data && typeof data === "object") {
        const payload = data as {
          profile?: ProfessionalProfileFullData;
          opportunities?: OpportunityJobRow[];
          offers?: ProfessionalOfferRow[];
          assigned_jobs?: ProfessionalAssignedJobRow[];
          analytics?: ProAnalyticsData;
          review_ratings?: { rating: number | string }[];
        };
        if (
          payload.profile &&
          Array.isArray(payload.opportunities) &&
          Array.isArray(payload.offers) &&
          Array.isArray(payload.assigned_jobs)
        ) {
          const offers = payload.offers;
          const assignedJobs = payload.assigned_jobs;
          const analytics =
            payload.analytics ??
            computeProfessionalAnalyticsFromData({
              offers: offers.map((o) => ({
                id: o.id,
                job_id: o.job_id,
                price: o.price,
                status: o.status,
                created_at: o.created_at,
              })),
              jobs: assignedJobs.map((j) => ({
                id: j.id,
                category_id: j.category_id,
                status: j.status,
                professional_marked_done_at: j.professional_marked_done_at,
                updated_at: j.updated_at,
                created_at: j.created_at,
              })),
              reviews: Array.isArray(payload.review_ratings)
                ? payload.review_ratings
                : [],
              categoryMap,
            });
          const hydratedProfile: ProfessionalProfileFullData = {
            ...payload.profile,
            email: payload.profile.email || email,
          };
          professionalOverviewRpcAvailable = true;
          return {
            profile: hydratedProfile,
            opportunities: sortOpportunities(payload.opportunities),
            offers,
            assignedJobs,
            analytics,
          };
        }
      } else if (isMissingRpcError(error)) {
        professionalOverviewRpcAvailable = false;
      }
    } catch {
      professionalOverviewRpcAvailable = false;
    }
  }

  const [
    supabase,
    { categoryMap },
    profileBundle,
    opportunities,
    offers,
    assignedJobs,
  ] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
    fetchProfessionalProfileData(professionalId, email),
    fetchProfessionalOpportunities(professionalId),
    fetchProfessionalOffers(professionalId),
    fetchProfessionalAssignedJobs(professionalId),
  ]);

  const { data: reviewRows } = await supabase
    .from("reviews")
    .select("rating")
    .eq("professional_id", professionalId)
    .limit(500);

  const analytics = computeProfessionalAnalyticsFromData({
    offers: offers.map((o) => ({
      id: o.id,
      job_id: o.job_id,
      price: o.price,
      status: o.status,
      created_at: o.created_at,
    })),
    jobs: assignedJobs.map((j) => ({
      id: j.id,
      category_id: j.category_id,
      status: j.status,
      professional_marked_done_at: j.professional_marked_done_at,
      updated_at: j.updated_at,
      created_at: j.created_at,
    })),
    reviews: (reviewRows ?? []) as { rating: number | string }[],
    categoryMap,
  });

  return {
    profile: profileBundle.profile,
    opportunities,
    offers,
    assignedJobs,
    analytics,
  };
}

export async function fetchProfessionalNotifications(
  professionalId: string
): Promise<CustomerNotificationItem[]> {
  const supabase = await getServerSupabase();

  const { data, error } = await supabase
    .from("notifications")
    .select("id, user_id, type, target_role, payload, read_at, created_at")
    .eq("user_id", professionalId)
    .eq("target_role", "professional")
    .neq("type", "review_received")
    .neq("type", "review")
    .order("created_at", { ascending: false })
    .limit(100);

  if (!error) {
    return (data ?? []).map((n) => ({
      id: String(n.id),
      user_id: String(n.user_id),
      type: String(n.type),
      target_role:
        n.target_role === "customer" || n.target_role === "professional"
          ? n.target_role
          : "professional",
      payload:
        n.payload && typeof n.payload === "object"
          ? (n.payload as Record<string, unknown>)
          : {},
      read_at: n.read_at ? String(n.read_at) : null,
      created_at: String(n.created_at),
    }));
  }

  if (isMissingTargetRoleColumnError(error)) {
    const fallback = await supabase
      .from("notifications")
      .select("id, user_id, type, payload, read_at, created_at")
      .eq("user_id", professionalId)
      .neq("type", "review_received")
      .neq("type", "review")
      .order("created_at", { ascending: false })
      .limit(150);

    return (fallback.data ?? [])
      .map((n) => ({
        id: String(n.id),
        user_id: String(n.user_id),
        type: String(n.type),
        payload:
          n.payload && typeof n.payload === "object"
            ? (n.payload as Record<string, unknown>)
            : {},
        read_at: n.read_at ? String(n.read_at) : null,
        created_at: String(n.created_at),
      }))
      .filter((n) => matchesNotificationRole(n, "professional"))
      .slice(0, 100);
  }

  return [];
}
