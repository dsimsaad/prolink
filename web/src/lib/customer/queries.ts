import { getServerSupabase } from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import { parseJobImagesColumn, signJobImages } from "@/lib/jobs/images";
import { fetchUserNotifications } from "@/lib/notifications/queries";
import type {
  AreaOption,
  AssignedProfessionalCardData,
  CategoryOption,
  CustomerJobRow,
  CustomerNotificationItem,
  JobEventItem,
  JobLocationInfo,
  JobReviewItem,
  JobStatus,
  JobUrgency,
  OfferStatus,
  OfferWithProfessional,
} from "@/lib/customer/types";

let customerOverviewRpcAvailable: boolean | null = null;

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

export async function fetchActiveCategoriesAndAreas(): Promise<{
  categories: CategoryOption[];
  areas: AreaOption[];
}> {
  const { categories, areas } = await getCachedReferenceMaps();
  return { categories, areas };
}

export async function fetchCustomerJobs(
  customerId: string
): Promise<CustomerJobRow[]> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  let jobsRes = await supabase
    .from("jobs")
    .select(
      "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, target_professional_id, preferred_date, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
    )
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (isMissingColumnError(jobsRes.error)) {
    jobsRes = await supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(100) as unknown as typeof jobsRes;
  }

  const rawJobs = (jobsRes.data ?? []) as Array<Record<string, unknown>>;
  if (rawJobs.length === 0) {
    return [];
  }

  const jobIds = rawJobs.map((j) => String(j.id));
  const targetIds = Array.from(
    new Set(
      rawJobs
        .map((j) =>
          j.target_professional_id ? String(j.target_professional_id) : null
        )
        .filter((v): v is string => Boolean(v))
    )
  );

  const [offersRes, reviewsRes, convsRes, targetProfilesRes] = await Promise.all([
    supabase
      .from("offers")
      .select("job_id, status")
      .in("job_id", jobIds),
    supabase
      .from("reviews")
      .select("job_id")
      .in("job_id", jobIds),
    supabase
      .from("conversations")
      .select("id, job_id")
      .in("job_id", jobIds),
    targetIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", targetIds)
      : Promise.resolve({ data: [] }),
  ]);

  const conversationMap = new Map<string, string>();
  if (!convsRes.error && Array.isArray(convsRes.data)) {
    for (const c of convsRes.data) {
      if (c.job_id && c.id) {
        conversationMap.set(String(c.job_id), String(c.id));
      }
    }
  }

  const targetNameMap = new Map<string, string>();
  for (const p of targetProfilesRes.data ?? []) {
    targetNameMap.set(String(p.id), String(p.full_name || "Professional"));
  }

  const offerCounts = new Map<string, { total: number; pending: number }>();
  for (const o of offersRes.data ?? []) {
    const jId = String(o.job_id);
    const current = offerCounts.get(jId) ?? { total: 0, pending: 0 };
    if (o.status === "pending" || o.status === "accepted") {
      current.total += 1;
    }
    if (o.status === "pending") {
      current.pending += 1;
    }
    offerCounts.set(jId, current);
  }

  const reviewedJobSet = new Set<string>(
    (reviewsRes.data ?? []).map((r) => String(r.job_id))
  );

  return rawJobs.map((job) => {
    const id = String(job.id);
    const counts = offerCounts.get(id) ?? { total: 0, pending: 0 };
    const targetId = job.target_professional_id
      ? String(job.target_professional_id)
      : null;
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
      assigned_professional_id: job.assigned_professional_id
        ? String(job.assigned_professional_id)
        : null,
      target_professional_id: targetId,
      target_professional_name: targetId
        ? targetNameMap.get(targetId) ?? "Professional"
        : null,
      preferred_date: job.preferred_date ? String(job.preferred_date) : null,
      expires_at: job.expires_at ? String(job.expires_at) : null,
      work_started_at: job.work_started_at ? String(job.work_started_at) : null,
      professional_marked_done_at: job.professional_marked_done_at
        ? String(job.professional_marked_done_at)
        : null,
      created_at: String(job.created_at),
      updated_at: String(job.updated_at),
      category_name: categoryMap.get(Number(job.category_id)) ?? "General",
      area_name: areaMap.get(Number(job.area_id)) ?? "Lahore",
      offer_count: counts.total,
      pending_offer_count: counts.pending,
      has_review: reviewedJobSet.has(id),
      conversation_id: conversationMap.get(id) ?? null,
    };
  });
}

export async function fetchCustomerJobDetail(
  jobId: string,
  customerId: string
): Promise<{
  job: CustomerJobRow | null;
  offers: OfferWithProfessional[];
  events: JobEventItem[];
  assignedProfessional: AssignedProfessionalCardData | null;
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
      "id, customer_id, title, description, category_id, area_id, approx_lat, approx_lng, budget_min, budget_max, urgency, status, assigned_professional_id, target_professional_id, preferred_date, images, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
    )
    .eq("id", jobId)
    .eq("customer_id", customerId)
    .maybeSingle();

  if (isMissingColumnError(rawJobRes.error)) {
    rawJobRes = await supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("id", jobId)
      .eq("customer_id", customerId)
      .maybeSingle() as unknown as typeof rawJobRes;
  }

  const rawJob = rawJobRes.data as Record<string, unknown> | null;
  if (!rawJob) {
    return {
      job: null,
      offers: [],
      events: [],
      assignedProfessional: null,
      review: null,
      jobLocation: null,
      areas: [],
      conversationId: null,
    };
  }

  const assignedId = rawJob.assigned_professional_id
    ? String(rawJob.assigned_professional_id)
    : null;
  const parsedImages = parseJobImagesColumn(rawJob.images);

  const rawOffersPromise = supabase
    .from("offers")
    .select(
      "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at, counter_price, counter_inspection_fee, counter_message, counter_at, counter_status"
    )
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });

  const [
    rawOffersResInitial,
    rawEventsRes,
    reviewRes,
    jobLocRes,
    convRes,
    contactRowRes,
    signedImages,
  ] = await Promise.all([
    rawOffersPromise,
    supabase
      .from("job_events")
      .select("id, job_id, from_status, to_status, actor_id, note, at")
      .eq("job_id", jobId)
      .order("at", { ascending: true })
      .limit(100),
    supabase
      .from("reviews")
      .select("id, job_id, reviewer_id, professional_id, rating, comment, created_at")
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
    assignedId
      ? supabase
          .from("contact_details")
          .select("phone")
          .eq("profile_id", assignedId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    parsedImages.length > 0
      ? signJobImages(supabase, parsedImages)
      : Promise.resolve([]),
  ]);

  let rawOffersData = (rawOffersResInitial.data ?? []) as Array<Record<string, unknown>>;
  if (isMissingColumnError(rawOffersResInitial.error)) {
    const fallbackOffersRes = await supabase
      .from("offers")
      .select(
        "id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at"
      )
      .eq("job_id", jobId)
      .order("created_at", { ascending: true });
    rawOffersData = (fallbackOffersRes.data ?? []) as Array<Record<string, unknown>>;
  }

  const targetProfessionalId = rawJob.target_professional_id
    ? String(rawJob.target_professional_id)
    : null;
  const preferredDate = rawJob.preferred_date ? String(rawJob.preferred_date) : null;

  const rawEvents = rawEventsRes.data ?? [];

  const profileIds = new Set<string>();
  for (const o of rawOffersData) {
    profileIds.add(String(o.professional_id));
  }
  for (const ev of rawEvents) {
    if (ev.actor_id) {
      profileIds.add(String(ev.actor_id));
    }
  }
  if (assignedId) {
    profileIds.add(assignedId);
  }
  if (targetProfessionalId) {
    profileIds.add(targetProfessionalId);
  }

  const profileIdsList = Array.from(profileIds);

  const [profilesRes, proProfilesRes] = await Promise.all([
    profileIdsList.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", profileIdsList)
      : Promise.resolve({ data: [] }),
    profileIdsList.length > 0
      ? supabase
          .from("professional_profiles")
          .select("profile_id, bio, years_experience, rating_count, rating_sum, avg_rating_bayes, verified")
          .in("profile_id", profileIdsList)
      : Promise.resolve({ data: [] }),
  ]);

  const nameMap = new Map<string, string>();
  for (const p of profilesRes.data ?? []) {
    nameMap.set(String(p.id), String(p.full_name || "Professional"));
  }

  const proProfileMap = new Map<
    string,
    {
      bio: string | null;
      years_experience: number;
      rating_count: number;
      avg_rating: number | null;
      avg_rating_bayes: number;
      verified: boolean;
    }
  >();

  for (const pp of proProfilesRes.data ?? []) {
    const rc = Number(pp.rating_count ?? 0);
    const rs = Number((pp as { rating_sum?: number | null }).rating_sum ?? 0);
    const trueAvg =
      rc > 0 && rs > 0
        ? Number((rs / rc).toFixed(2))
        : rc > 0
          ? Number(pp.avg_rating_bayes ?? 0)
          : null;
    proProfileMap.set(String(pp.profile_id), {
      bio: pp.bio ? String(pp.bio) : null,
      years_experience: Number(pp.years_experience ?? 0),
      rating_count: rc,
      avg_rating: trueAvg,
      avg_rating_bayes: Number(pp.avg_rating_bayes ?? 0),
      verified: Boolean(pp.verified),
    });
  }

  const offers: OfferWithProfessional[] = rawOffersData
    .filter((o) => o.status === "pending" || o.status === "accepted")
    .map((o) => {
      const proId = String(o.professional_id);
      const proMeta = proProfileMap.get(proId);
      return {
        id: String(o.id),
        job_id: String(o.job_id),
        professional_id: proId,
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
        professional_name: nameMap.get(proId) ?? "Professional",
        years_experience: proMeta?.years_experience ?? 0,
        rating_count: proMeta?.rating_count ?? 0,
        avg_rating: proMeta?.avg_rating ?? null,
        avg_rating_bayes: proMeta?.avg_rating_bayes ?? 0,
        verified: proMeta?.verified ?? false,
      };
    });

  const events: JobEventItem[] = rawEvents.map((ev) => ({
    id: String(ev.id),
    job_id: String(ev.job_id),
    from_status: ev.from_status ? String(ev.from_status) : null,
    to_status: String(ev.to_status),
    actor_id: ev.actor_id ? String(ev.actor_id) : null,
    actor_name: ev.actor_id
      ? ev.actor_id === customerId
        ? "You"
        : nameMap.get(String(ev.actor_id)) ?? "Participant"
      : "System",
    note: ev.note ? String(ev.note) : null,
    at: String(ev.at),
  }));

  let assignedProfessional: AssignedProfessionalCardData | null = null;
  if (assignedId) {
    const proMeta = proProfileMap.get(assignedId);
    assignedProfessional = {
      profile_id: assignedId,
      full_name: nameMap.get(assignedId) ?? "Assigned Professional",
      bio: proMeta?.bio ?? null,
      years_experience: proMeta?.years_experience ?? 0,
      rating_count: proMeta?.rating_count ?? 0,
      avg_rating: proMeta?.avg_rating ?? null,
      avg_rating_bayes: proMeta?.avg_rating_bayes ?? 0,
      phone: contactRowRes.data?.phone ? String(contactRowRes.data.phone) : null,
    };
  }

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
  const job: CustomerJobRow = {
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
    assigned_professional_id: assignedId,
    target_professional_id: targetProfessionalId,
    target_professional_name: targetProfessionalId
      ? nameMap.get(targetProfessionalId) ?? "Professional"
      : null,
    preferred_date: preferredDate,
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
    offer_count: offers.length,
    pending_offer_count: offers.filter((o) => o.status === "pending").length,
    has_review: review !== null,
    conversation_id: convRes.data?.id ? String(convRes.data.id) : null,
    images: signedImages,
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
    offers,
    events,
    assignedProfessional,
    review,
    jobLocation,
    areas,
    conversationId: convRes.data?.id ? String(convRes.data.id) : null,
  };
}

export async function fetchCustomerJobForEdit(
  jobId: string,
  customerId: string
): Promise<{
  job: CustomerJobRow | null;
  jobLocation: JobLocationInfo | null;
}> {
  const [supabase, { categoryMap, areaMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  const [initialJobRes, jobLocRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, approx_lat, approx_lng, budget_min, budget_max, urgency, status, assigned_professional_id, target_professional_id, preferred_date, images, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("id", jobId)
      .eq("customer_id", customerId)
      .maybeSingle(),
    supabase
      .from("job_locations")
      .select("lat, lng, address_note")
      .eq("job_id", jobId)
      .maybeSingle(),
  ]);

  let rawJobRes = initialJobRes;
  if (isMissingColumnError(rawJobRes.error)) {
    rawJobRes = (await supabase
      .from("jobs")
      .select(
        "id, customer_id, title, description, category_id, area_id, budget_min, budget_max, urgency, status, assigned_professional_id, expires_at, work_started_at, professional_marked_done_at, created_at, updated_at"
      )
      .eq("id", jobId)
      .eq("customer_id", customerId)
      .maybeSingle()) as unknown as typeof rawJobRes;
  }

  const rawJob = rawJobRes.data as Record<string, unknown> | null;
  if (!rawJob) {
    return { job: null, jobLocation: null };
  }

  const parsedImages = parseJobImagesColumn(rawJob.images);
  const signedImages =
    parsedImages.length > 0 ? await signJobImages(supabase, parsedImages) : [];

  const baseAreaName = areaMap.get(Number(rawJob.area_id)) ?? "Lahore";
  const job: CustomerJobRow = {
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
    assigned_professional_id: rawJob.assigned_professional_id
      ? String(rawJob.assigned_professional_id)
      : null,
    target_professional_id: rawJob.target_professional_id
      ? String(rawJob.target_professional_id)
      : null,
    target_professional_name: null,
    preferred_date: rawJob.preferred_date ? String(rawJob.preferred_date) : null,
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
    offer_count: 0,
    pending_offer_count: 0,
    has_review: false,
    conversation_id: null,
    images: signedImages,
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

  return { job, jobLocation };
}

export async function fetchCustomerRecentEvents(
  jobIds: string[],
  limit = 8,
  knownTitleMap?: Map<string, string>
): Promise<(JobEventItem & { job_title: string })[]> {
  if (jobIds.length === 0) {
    return [];
  }

  const supabase = await getServerSupabase();

  const [eventsRes, jobsRes] = await Promise.all([
    supabase
      .from("job_events")
      .select("id, job_id, from_status, to_status, actor_id, note, at")
      .in("job_id", jobIds)
      .order("at", { ascending: false })
      .limit(limit),
    knownTitleMap
      ? Promise.resolve({ data: null })
      : supabase.from("jobs").select("id, title").in("id", jobIds),
  ]);

  const titleMap = knownTitleMap ?? new Map<string, string>();
  if (!knownTitleMap) {
    for (const j of jobsRes.data ?? []) {
      titleMap.set(String(j.id), String(j.title));
    }
  }

  return (eventsRes.data ?? []).map((ev) => ({
    id: String(ev.id),
    job_id: String(ev.job_id),
    from_status: ev.from_status ? String(ev.from_status) : null,
    to_status: String(ev.to_status),
    actor_id: ev.actor_id ? String(ev.actor_id) : null,
    actor_name: "System",
    note: ev.note ? String(ev.note) : null,
    at: String(ev.at),
    job_title: titleMap.get(String(ev.job_id)) ?? "Job",
  }));
}

/**
 * Fetches Customer Overview payload, preferring the single-round-trip `customer_overview` RPC
 * once deployed (migration 038) and falling back cleanly when unavailable.
 */
export async function fetchCustomerOverviewData(customerId: string): Promise<{
  jobs: CustomerJobRow[];
  recentEvents: (JobEventItem & { job_title: string })[];
}> {
  if (customerOverviewRpcAvailable !== false) {
    try {
      const supabase = await getServerSupabase();
      const { data, error } = await supabase.rpc("customer_overview");
      if (!error && data && typeof data === "object") {
        const payload = data as {
          jobs?: CustomerJobRow[];
          recent_events?: (JobEventItem & { job_title: string })[];
        };
        if (Array.isArray(payload.jobs) && Array.isArray(payload.recent_events)) {
          customerOverviewRpcAvailable = true;
          return {
            jobs: payload.jobs,
            recentEvents: payload.recent_events,
          };
        }
      } else if (isMissingRpcError(error)) {
        customerOverviewRpcAvailable = false;
      }
    } catch {
      customerOverviewRpcAvailable = false;
    }
  }

  const jobs = await fetchCustomerJobs(customerId);
  const titleMap = new Map<string, string>();
  for (const j of jobs) {
    titleMap.set(j.id, j.title);
  }
  const recentEvents = await fetchCustomerRecentEvents(
    jobs.map((j) => j.id),
    8,
    titleMap
  );
  return { jobs, recentEvents };
}

export async function fetchCustomerNotifications(
  customerId: string
): Promise<CustomerNotificationItem[]> {
  return fetchUserNotifications(customerId);
}
