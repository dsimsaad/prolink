import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import type {
  ActivityActorRole,
  ActivityCategory,
  ActivityHistoryItem,
  ActivityKind,
  ActivityPortal,
} from "@/lib/activity/types";

interface JobLookup {
  id: string;
  title: string;
  status: string;
  customerId: string;
  assignedProfessionalId: string | null;
  categoryName: string | null;
  areaName: string | null;
  createdAt: string;
}

interface ProfileLookup {
  id: string;
  fullName: string;
  role: string;
}

interface OfferRowRaw {
  id: string;
  job_id: string;
  professional_id: string;
  price: number | string;
  inspection_fee: number | string | null;
  status: string;
  message: string | null;
  created_at: string;
  updated_at: string;
}

interface CounterOfferMeta {
  counter_price: number | null;
  counter_inspection_fee: number | null;
  counter_message: string | null;
  counter_at: string | null;
  counter_status: string | null;
}

function resolveJobHref(
  portal: ActivityPortal,
  userId: string,
  job: JobLookup | undefined,
  jobId: string
): string {
  if (portal === "customer") {
    return `/dashboard/jobs/${jobId}`;
  }
  if (job?.assignedProfessionalId === userId) {
    return `/pro/jobs/${jobId}`;
  }
  if (job && (job.status === "Open" || job.status === "Offers received")) {
    return `/pro/opportunities/${jobId}`;
  }
  return "/pro/offers";
}

function classifyJobEvent(
  fromStatus: string | null,
  toStatus: string
): { category: ActivityCategory; kind: ActivityKind } {
  if (toStatus === "Disputed") {
    return { category: "disputes", kind: "job_disputed" };
  }
  if (fromStatus === "Disputed") {
    return { category: "disputes", kind: "dispute_resolved" };
  }
  if (toStatus === "Cancelled") {
    return { category: "cancellations", kind: "job_cancelled" };
  }
  if (toStatus === "Completed") {
    return { category: "jobs", kind: "job_completed" };
  }
  if (!fromStatus && (toStatus === "Draft" || toStatus === "Open")) {
    return { category: "jobs", kind: "job_created" };
  }
  return { category: "jobs", kind: "job_status_changed" };
}

function resolveActorRole(
  actorId: string | null,
  viewerId: string,
  job: JobLookup | undefined,
  profilesMap: Map<string, ProfileLookup>
): { role: ActivityActorRole; name: string | null } {
  if (!actorId) {
    return { role: "system", name: null };
  }
  if (actorId === viewerId) {
    return { role: "you", name: null };
  }
  const profile = profilesMap.get(actorId);
  if (profile?.role === "admin") {
    return { role: "admin", name: profile.fullName || null };
  }
  if (job && actorId === job.customerId) {
    return { role: "customer", name: profile?.fullName || null };
  }
  if (job && job.assignedProfessionalId && actorId === job.assignedProfessionalId) {
    return { role: "professional", name: profile?.fullName || null };
  }
  if (profile) {
    return {
      role: profile.role === "professional" ? "professional" : "customer",
      name: profile.fullName || null,
    };
  }
  return { role: "system", name: null };
}

function getFirstName(fullName: string | null | undefined): string | null {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0] || null;
}

export async function fetchPortalActivityHistory(
  portal: ActivityPortal,
  userId: string
): Promise<ActivityHistoryItem[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const [catsRes, areasRes] = await Promise.all([
    supabase.from("categories").select("id, name"),
    supabase.from("areas").select("id, name, lat, lng"),
  ]);

  const categoryMap = new Map<number, string>();
  for (const row of catsRes.data ?? []) {
    categoryMap.set(Number(row.id), String(row.name));
  }

  const areaMap = new Map<number, string>();
  for (const row of areasRes.data ?? []) {
    const lat =
      row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
    const lng =
      row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
    areaMap.set(
      Number(row.id),
      formatAreaDisplayName(String(row.name), lat, lng)
    );
  }

  const jobsMap = new Map<string, JobLookup>();
  let offersList: OfferRowRaw[] = [];
  let reviewsList: Array<{
    id: string;
    job_id: string;
    reviewer_id: string;
    professional_id: string;
    rating: number;
    comment: string | null;
    created_at: string;
  }> = [];
  let eventsList: Array<{
    id: string;
    job_id: string;
    from_status: string | null;
    to_status: string;
    actor_id: string | null;
    note: string | null;
    at: string;
  }> = [];

  if (portal === "customer") {
    const jobsRes = await supabase
      .from("jobs")
      .select(
        "id, title, status, customer_id, assigned_professional_id, category_id, area_id, created_at"
      )
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(200);

    for (const row of jobsRes.data ?? []) {
      const id = String(row.id);
      jobsMap.set(id, {
        id,
        title: String(row.title),
        status: String(row.status),
        customerId: String(row.customer_id),
        assignedProfessionalId: row.assigned_professional_id
          ? String(row.assigned_professional_id)
          : null,
        categoryName: categoryMap.get(Number(row.category_id)) ?? null,
        areaName: areaMap.get(Number(row.area_id)) ?? null,
        createdAt: String(row.created_at),
      });
    }

    const jobIds = Array.from(jobsMap.keys());
    if (jobIds.length > 0) {
      const [eventsRes, reviewsRes] = await Promise.all([
        supabase
          .from("job_events")
          .select("id, job_id, from_status, to_status, actor_id, note, at")
          .in("job_id", jobIds)
          .order("at", { ascending: false })
          .limit(400),
        supabase
          .from("reviews")
          .select(
            "id, job_id, reviewer_id, professional_id, rating, comment, created_at"
          )
          .in("job_id", jobIds)
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

      eventsList = (eventsRes.data ?? []).map((ev) => ({
        id: String(ev.id),
        job_id: String(ev.job_id),
        from_status: ev.from_status ? String(ev.from_status) : null,
        to_status: String(ev.to_status),
        actor_id: ev.actor_id ? String(ev.actor_id) : null,
        note: ev.note ? String(ev.note) : null,
        at: String(ev.at),
      }));

      reviewsList = (reviewsRes.data ?? []).map((r) => ({
        id: String(r.id),
        job_id: String(r.job_id),
        reviewer_id: String(r.reviewer_id),
        professional_id: String(r.professional_id),
        rating: Number(r.rating),
        comment: r.comment ? String(r.comment) : null,
        created_at: String(r.created_at),
      }));
    }
  } else {
    // Professional portal: assigned jobs + offers submitted + reviews received
    const [assignedJobsRes, proOffersRes, proReviewsRes] = await Promise.all([
      supabase
        .from("jobs")
        .select(
          "id, title, status, customer_id, assigned_professional_id, category_id, area_id, created_at"
        )
        .eq("assigned_professional_id", userId)
        .order("updated_at", { ascending: false })
        .limit(200),
      supabase
        .from("offers")
        .select(
          "id, job_id, professional_id, price, inspection_fee, status, message, created_at, updated_at"
        )
        .eq("professional_id", userId)
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("reviews")
        .select(
          "id, job_id, reviewer_id, professional_id, rating, comment, created_at"
        )
        .eq("professional_id", userId)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    for (const row of assignedJobsRes.data ?? []) {
      const id = String(row.id);
      jobsMap.set(id, {
        id,
        title: String(row.title),
        status: String(row.status),
        customerId: String(row.customer_id),
        assignedProfessionalId: row.assigned_professional_id
          ? String(row.assigned_professional_id)
          : null,
        categoryName: categoryMap.get(Number(row.category_id)) ?? null,
        areaName: areaMap.get(Number(row.area_id)) ?? null,
        createdAt: String(row.created_at),
      });
    }

    offersList = (proOffersRes.data ?? []) as OfferRowRaw[];
    reviewsList = (proReviewsRes.data ?? []).map((r) => ({
      id: String(r.id),
      job_id: String(r.job_id),
      reviewer_id: String(r.reviewer_id),
      professional_id: String(r.professional_id),
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : null,
      created_at: String(r.created_at),
    }));

    const missingJobIds = Array.from(
      new Set([
        ...offersList.map((o) => String(o.job_id)),
        ...reviewsList.map((r) => String(r.job_id)),
      ])
    ).filter((id) => !jobsMap.has(id));

    const assignedJobIds = Array.from(jobsMap.keys());

    const [extraJobsRes, eventsRes] = await Promise.all([
      missingJobIds.length > 0
        ? supabase
            .from("jobs")
            .select(
              "id, title, status, customer_id, assigned_professional_id, category_id, area_id, created_at"
            )
            .in("id", missingJobIds)
        : Promise.resolve({ data: [] }),
      assignedJobIds.length > 0
        ? supabase
            .from("job_events")
            .select("id, job_id, from_status, to_status, actor_id, note, at")
            .in("job_id", assignedJobIds)
            .order("at", { ascending: false })
            .limit(400)
        : Promise.resolve({ data: [] }),
    ]);

    for (const row of extraJobsRes.data ?? []) {
      const id = String(row.id);
      jobsMap.set(id, {
        id,
        title: String(row.title),
        status: String(row.status),
        customerId: String(row.customer_id),
        assignedProfessionalId: row.assigned_professional_id
          ? String(row.assigned_professional_id)
          : null,
        categoryName: categoryMap.get(Number(row.category_id)) ?? null,
        areaName: areaMap.get(Number(row.area_id)) ?? null,
        createdAt: String(row.created_at),
      });
    }

    eventsList = (eventsRes.data ?? []).map((ev) => ({
      id: String(ev.id),
      job_id: String(ev.job_id),
      from_status: ev.from_status ? String(ev.from_status) : null,
      to_status: String(ev.to_status),
      actor_id: ev.actor_id ? String(ev.actor_id) : null,
      note: ev.note ? String(ev.note) : null,
      at: String(ev.at),
    }));
  }

  // Optional counter-offer metadata (safe even if migration 023 isn't applied)
  const counterMap = new Map<string, CounterOfferMeta>();
  const offerIds = offersList.map((o) => String(o.id));
  if (offerIds.length > 0) {
    const counterRes = await supabase
      .from("offers")
      .select(
        "id, counter_price, counter_inspection_fee, counter_message, counter_at, counter_status"
      )
      .in("id", offerIds);

    if (!counterRes.error && Array.isArray(counterRes.data)) {
      for (const row of counterRes.data) {
        if (row.counter_at) {
          counterMap.set(String(row.id), {
            counter_price:
              row.counter_price !== null && row.counter_price !== undefined
                ? Number(row.counter_price)
                : null,
            counter_inspection_fee:
              row.counter_inspection_fee !== null &&
              row.counter_inspection_fee !== undefined
                ? Number(row.counter_inspection_fee)
                : null,
            counter_message: row.counter_message
              ? String(row.counter_message)
              : null,
            counter_at: String(row.counter_at),
            counter_status: row.counter_status
              ? String(row.counter_status)
              : null,
          });
        }
      }
    }
  }

  // Batch fetch profiles for actors and counterparts
  const profileIds = new Set<string>();
  for (const job of jobsMap.values()) {
    profileIds.add(job.customerId);
    if (job.assignedProfessionalId) {
      profileIds.add(job.assignedProfessionalId);
    }
  }
  for (const ev of eventsList) {
    if (ev.actor_id) profileIds.add(ev.actor_id);
  }
  for (const offer of offersList) {
    profileIds.add(String(offer.professional_id));
  }
  for (const review of reviewsList) {
    profileIds.add(review.reviewer_id);
    profileIds.add(review.professional_id);
  }

  const profilesMap = new Map<string, ProfileLookup>();
  if (profileIds.size > 0) {
    const profilesRes = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .in("id", Array.from(profileIds));

    for (const p of profilesRes.data ?? []) {
      profilesMap.set(String(p.id), {
        id: String(p.id),
        fullName: String(p.full_name ?? "").trim(),
        role: String(p.role ?? "customer"),
      });
    }
  }

  const items: ActivityHistoryItem[] = [];
  const jobsWithInitialEvent = new Set<string>();

  // 1. Job lifecycle events
  for (const ev of eventsList) {
    const job = jobsMap.get(ev.job_id);
    if (!ev.from_status) {
      jobsWithInitialEvent.add(ev.job_id);
    }
    const { category, kind } = classifyJobEvent(ev.from_status, ev.to_status);
    const actor = resolveActorRole(ev.actor_id, userId, job, profilesMap);

    let counterpartName: string | null = null;
    if (portal === "customer" && job?.assignedProfessionalId) {
      counterpartName =
        profilesMap.get(job.assignedProfessionalId)?.fullName || null;
    } else if (portal === "professional" && job?.customerId) {
      counterpartName = getFirstName(profilesMap.get(job.customerId)?.fullName);
    }

    items.push({
      id: `event-${ev.id}`,
      occurredAt: ev.at,
      category,
      kind,
      jobId: ev.job_id,
      jobTitle: job?.title ?? "Service request",
      jobHref: resolveJobHref(portal, userId, job, ev.job_id),
      categoryName: job?.categoryName ?? null,
      areaName: job?.areaName ?? null,
      fromStatus: ev.from_status,
      toStatus: ev.to_status,
      note: ev.note,
      actorRole: actor.role,
      actorName:
        portal === "professional" && actor.role === "customer"
          ? getFirstName(actor.name)
          : actor.name,
      counterpartName,
      amountPkr: null,
      inspectionFeePkr: null,
      rating: null,
    });
  }

  // Ensure every customer job has a "Job created/posted" entry even if no initial job_event row was logged
  if (portal === "customer") {
    for (const job of jobsMap.values()) {
      if (!jobsWithInitialEvent.has(job.id)) {
        items.push({
          id: `job-created-${job.id}`,
          occurredAt: job.createdAt,
          category: "jobs",
          kind: "job_created",
          jobId: job.id,
          jobTitle: job.title,
          jobHref: `/dashboard/jobs/${job.id}`,
          categoryName: job.categoryName,
          areaName: job.areaName,
          fromStatus: null,
          toStatus: job.status === "Draft" ? "Draft" : "Open",
          note: null,
          actorRole: "you",
          actorName: null,
          counterpartName: null,
          amountPkr: null,
          inspectionFeePkr: null,
          rating: null,
        });
      }
    }
  }

  // 2. Offers & Counter-offers
  for (const offer of offersList) {
    const offerId = String(offer.id);
    const jobId = String(offer.job_id);
    const job = jobsMap.get(jobId);
    const price = Number(offer.price);
    const inspectionFee =
      offer.inspection_fee !== null && offer.inspection_fee !== undefined
        ? Number(offer.inspection_fee)
        : 0;
    const proName = profilesMap.get(String(offer.professional_id))?.fullName || null;
    const customerName = job
      ? getFirstName(profilesMap.get(job.customerId)?.fullName)
      : null;
    const counterpartName = portal === "customer" ? proName : customerName;
    const jobHref = resolveJobHref(portal, userId, job, jobId);

    // Initial offer submission / receipt
    items.push({
      id: `offer-created-${offerId}`,
      occurredAt: String(offer.created_at),
      category: "offers",
      kind: portal === "customer" ? "offer_received" : "offer_submitted",
      jobId,
      jobTitle: job?.title ?? "Service request",
      jobHref,
      categoryName: job?.categoryName ?? null,
      areaName: job?.areaName ?? null,
      fromStatus: null,
      toStatus: "pending",
      note: offer.message ? String(offer.message) : null,
      actorRole: portal === "customer" ? "professional" : "you",
      actorName: portal === "customer" ? proName : null,
      counterpartName,
      amountPkr: Number.isFinite(price) ? price : null,
      inspectionFeePkr:
        Number.isFinite(inspectionFee) && inspectionFee > 0
          ? inspectionFee
          : null,
      rating: null,
    });

    // Counter-offer event (if customer sent one)
    const counter = counterMap.get(offerId);
    if (counter?.counter_at) {
      items.push({
        id: `offer-counter-${offerId}`,
        occurredAt: counter.counter_at,
        category: "offers",
        kind: "counter_offer",
        jobId,
        jobTitle: job?.title ?? "Service request",
        jobHref,
        categoryName: job?.categoryName ?? null,
        areaName: job?.areaName ?? null,
        fromStatus: "pending",
        toStatus: counter.counter_status ?? "pending",
        note: counter.counter_message,
        actorRole: portal === "customer" ? "you" : "customer",
        actorName: portal === "customer" ? null : customerName,
        counterpartName,
        amountPkr: counter.counter_price,
        inspectionFeePkr:
          counter.counter_inspection_fee && counter.counter_inspection_fee > 0
            ? counter.counter_inspection_fee
            : null,
        rating: null,
      });
    }

    // Final offer status outcome (accepted / rejected / withdrawn)
    const status = String(offer.status);
    if (
      status === "accepted" ||
      status === "rejected" ||
      status === "withdrawn"
    ) {
      const outcomeKind: ActivityKind =
        status === "accepted"
          ? "offer_accepted"
          : status === "rejected"
            ? "offer_rejected"
            : "offer_withdrawn";

      const actorRole: ActivityActorRole =
        status === "withdrawn"
          ? portal === "professional"
            ? "you"
            : "professional"
          : portal === "customer"
            ? "you"
            : "customer";

      items.push({
        id: `offer-status-${offerId}-${status}`,
        occurredAt: String(offer.updated_at || offer.created_at),
        category: "offers",
        kind: outcomeKind,
        jobId,
        jobTitle: job?.title ?? "Service request",
        jobHref,
        categoryName: job?.categoryName ?? null,
        areaName: job?.areaName ?? null,
        fromStatus: "pending",
        toStatus: status,
        note: null,
        actorRole,
        actorName:
          actorRole === "professional"
            ? proName
            : actorRole === "customer"
              ? customerName
              : null,
        counterpartName,
        amountPkr: Number.isFinite(price) ? price : null,
        inspectionFeePkr:
          Number.isFinite(inspectionFee) && inspectionFee > 0
            ? inspectionFee
            : null,
        rating: null,
      });
    }
  }

  // 3. Reviews
  for (const review of reviewsList) {
    const job = jobsMap.get(review.job_id);
    const proName = profilesMap.get(review.professional_id)?.fullName || null;
    const customerName = getFirstName(
      profilesMap.get(review.reviewer_id)?.fullName
    );

    items.push({
      id: `review-${review.id}`,
      occurredAt: review.created_at,
      category: "reviews",
      kind: portal === "customer" ? "review_submitted" : "review_received",
      jobId: review.job_id,
      jobTitle: job?.title ?? "Service request",
      jobHref:
        portal === "customer"
          ? `/dashboard/jobs/${review.job_id}`
          : `/pro/reviews`,
      categoryName: job?.categoryName ?? null,
      areaName: job?.areaName ?? null,
      fromStatus: null,
      toStatus: null,
      note: review.comment,
      actorRole: portal === "customer" ? "you" : "customer",
      actorName: portal === "customer" ? null : customerName,
      counterpartName: portal === "customer" ? proName : customerName,
      amountPkr: null,
      inspectionFeePkr: null,
      rating: review.rating,
    });
  }

  // Sort strictly newest-first
  items.sort((a, b) => {
    const ta = new Date(a.occurredAt).getTime();
    const tb = new Date(b.occurredAt).getTime();
    if (Number.isNaN(tb) && Number.isNaN(ta)) return 0;
    if (Number.isNaN(tb)) return -1;
    if (Number.isNaN(ta)) return 1;
    return tb - ta;
  });

  return items;
}
