"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CheckCircle2,
  Heart,
  MapPin,
  MessageSquareText,
  Send,
  ShieldCheck,
} from "lucide-react";
import { createCustomerJob } from "@/lib/api/customer";
import {
  resolveInitialFavorites,
  toggleFavoriteProfessional,
} from "@/lib/customer/favorites-client";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { formatKarachiDate, formatPkr } from "@/lib/customer/format";
import { getDefaultProfessionalImage } from "@/lib/customer/marketplace-images";
import type {
  AreaOption,
  CategoryOption,
  JobUrgency,
  MarketplaceProfessionalDetail,
} from "@/lib/customer/types";
import { findNearestAreaPreview, type LatLngPoint } from "@/lib/geo/helpers";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import {
  removeJobImagesBestEffort,
  uploadJobImages,
  type JobImageMetadata,
  type PendingJobImage,
} from "@/lib/jobs/images";
import { createClient } from "@/utils/supabase/client";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { JobImagesUploader } from "@/components/customer/job-images-uploader";
import { useCustomerProfileGate } from "@/components/customer/use-customer-profile-gate";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  FormField,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { LevelBadge } from "@/components/ui/level-badge";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ProfessionalDetailClient({
  userId,
  professional,
  categories,
  areas,
  openRequestInitially = false,
  initialIsFavorite = false,
  favoritesDbReady = false,
  fromJobId = null,
}: {
  userId: string;
  professional: MarketplaceProfessionalDetail;
  categories: CategoryOption[];
  areas: AreaOption[];
  openRequestInitially?: boolean;
  initialIsFavorite?: boolean;
  favoritesDbReady?: boolean;
  fromJobId?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const { isComplete, requireCompleteProfile } = useCustomerProfileGate();

  const [isFavorite, setIsFavorite] = useState(initialIsFavorite);
  const [favoriteBusy, setFavoriteBusy] = useState(false);

  useEffect(() => {
    if (professional.is_self) return;
    const initialMap = initialIsFavorite
      ? { [professional.profile_id]: new Date().toISOString() }
      : {};
    const resolved = resolveInitialFavorites(
      userId,
      initialMap,
      favoritesDbReady
    );
    const timer = setTimeout(() => {
      setIsFavorite(Boolean(resolved[professional.profile_id]));
    }, 0);
    return () => clearTimeout(timer);
  }, [userId, professional.profile_id, professional.is_self, initialIsFavorite, favoritesDbReady]);

  async function handleToggleFavorite() {
    if (favoriteBusy || professional.is_self) return;
    const prev = isFavorite;
    setFavoriteBusy(true);
    setIsFavorite(!prev);
    try {
      const result = await toggleFavoriteProfessional({
        userId,
        professionalId: professional.profile_id,
        isCurrentlyFavorite: prev,
      });
      toast({
        tone: result.isFavorite ? "success" : "info",
        title: result.isFavorite
          ? t("favorites.toast.savedTitle")
          : t("favorites.toast.removedTitle"),
        description: result.isFavorite
          ? t("favorites.toast.savedDesc", { name: professional.full_name })
          : t("favorites.toast.removedDesc", { name: professional.full_name }),
      });
    } catch (err) {
      setIsFavorite(prev);
      toast({
        tone: "error",
        title: t("favorites.toast.errorTitle"),
        description:
          err instanceof Error ? err.message : t("favorites.toast.errorDesc"),
      });
    } finally {
      setFavoriteBusy(false);
    }
  }

  const defaultCategoryId =
    professional.category_ids[0] ?? categories[0]?.id ?? "";
  const defaultAreaId = professional.area_ids[0] ?? areas[0]?.id ?? "";
  const defaultSeedArea =
    areas.find((a) => a.id === Number(defaultAreaId)) ?? null;
  const defaultPin: LatLngPoint | null =
    defaultSeedArea &&
    typeof defaultSeedArea.lat === "number" &&
    typeof defaultSeedArea.lng === "number"
      ? { lat: defaultSeedArea.lat, lng: defaultSeedArea.lng }
      : null;

  const [requestOpen, setRequestOpen] = useState(
    openRequestInitially && !professional.is_self && isComplete
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string>(
    defaultCategoryId ? String(defaultCategoryId) : ""
  );
  const [areaId, setAreaId] = useState<string>(
    defaultAreaId ? String(defaultAreaId) : ""
  );
  const [pin, setPin] = useState<LatLngPoint | null>(defaultPin);
  const [locationLabel, setLocationLabel] = useState<string | null>(
    defaultSeedArea
      ? formatAreaDisplayName(
          defaultSeedArea.name,
          defaultSeedArea.lat,
          defaultSeedArea.lng
        )
      : null
  );
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [urgency, setUrgency] = useState<JobUrgency>("normal");
  const [preferredDate, setPreferredDate] = useState("");
  const [pendingImages, setPendingImages] = useState<PendingJobImage[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handlePinChange(nextPin: LatLngPoint | null) {
    setPin(nextPin);
    if (nextPin) {
      const snapped = findNearestAreaPreview(nextPin.lat, nextPin.lng, areas);
      if (snapped) {
        setAreaId(String(snapped.id));
      }
    } else {
      setLocationLabel(null);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!requireCompleteProfile()) {
      setRequestOpen(false);
      return;
    }

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (cleanTitle.length < 5 || cleanTitle.length > 120) {
      setErrorMessage("Job title must be between 5 and 120 characters.");
      return;
    }
    if (cleanDescription.length < 20 || cleanDescription.length > 2000) {
      setErrorMessage("Description must be between 20 and 2000 characters.");
      return;
    }

    const catNum = Number(categoryId);
    const areaNum = Number(areaId);
    if (!Number.isFinite(catNum) || catNum <= 0) {
      setErrorMessage("Please select a category.");
      return;
    }
    if (!pin || !Number.isFinite(areaNum) || areaNum <= 0) {
      setErrorMessage("Please search or pick your location on the Lahore map.");
      return;
    }

    const minVal = budgetMin.trim() ? Number(budgetMin) : null;
    const maxVal = budgetMax.trim() ? Number(budgetMax) : null;
    if (minVal !== null && (!Number.isFinite(minVal) || minVal < 0)) {
      setErrorMessage("Minimum budget must be zero or greater.");
      return;
    }
    if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0)) {
      setErrorMessage("Maximum budget must be zero or greater.");
      return;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setErrorMessage("Minimum budget cannot exceed maximum budget.");
      return;
    }

    setSubmitting(true);
    const supabase = createClient();
    let uploadedImages: JobImageMetadata[] = [];
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (pendingImages.length > 0) {
        if (!user) {
          throw new Error("Please sign in to upload photos.");
        }
        uploadedImages = await uploadJobImages(supabase, user.id, pendingImages);
      }

      const created = await createCustomerJob(
        {
          title: cleanTitle,
          description: cleanDescription,
          categoryId: catNum,
          areaId: areaNum,
          budgetMin: minVal,
          budgetMax: maxVal,
          urgency,
          publish: true,
          location: pin
            ? {
                lat: pin.lat,
                lng: pin.lng,
                addressNote: null,
              }
            : undefined,
          targetProfessionalId: professional.profile_id,
          preferredDate: preferredDate.trim() ? preferredDate.trim() : null,
          images: uploadedImages.length > 0 ? uploadedImages : undefined,
        },
        { onWakingUp: setWakingUp }
      );

      if (
        uploadedImages.length > 0 &&
        (!created.images || created.images.length === 0) &&
        user
      ) {
        await supabase
          .from("jobs")
          .update({ images: uploadedImages })
          .eq("id", created.id)
          .eq("customer_id", user.id);
      }

      for (const item of pendingImages) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setPendingImages([]);
      setRequestOpen(false);
      toast({
        title: `Job request sent to ${professional.full_name}`,
        description:
          "You will be notified once they review your request and submit an offer.",
        tone: "success",
      });
      router.push(`/dashboard/jobs/${created.id}`);
      router.refresh();
    } catch (err) {
      if (uploadedImages.length > 0) {
        await removeJobImagesBestEffort(
          supabase,
          uploadedImages.map((img) => img.path)
        );
      }
      setErrorMessage(
        err instanceof Error ? err.message : "Could not send job request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={professional.full_name}
        breadcrumbs={
          fromJobId
            ? [
                { label: "My jobs", href: "/dashboard/jobs" },
                { label: "Back to job", href: `/dashboard/jobs/${fromJobId}` },
                { label: professional.full_name },
              ]
            : [
                { label: "Find professionals", href: "/dashboard/professionals" },
                { label: professional.full_name },
              ]
        }
        description={
          professional.category_names.length > 0
            ? professional.category_names.join(" · ")
            : "Verified service professional"
        }
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={professional.availability} />
            {professional.verified && (
              <StatusChip status="approved" label="Verified" />
            )}
            <LevelBadge
              xp={professional.xp}
              level={professional.level}
              showTier
              size="md"
            />
          </div>
        }
        secondaryAction={
          professional.is_self
            ? undefined
            : {
                label: isFavorite
                  ? t("favorites.action.saved")
                  : t("favorites.action.save"),
                onClick: () => void handleToggleFavorite(),
                loading: favoriteBusy,
                icon: (
                  <Heart
                    className={`h-4 w-4 ${
                      isFavorite ? "fill-[var(--danger)] text-[var(--danger)]" : ""
                    }`}
                    aria-hidden="true"
                  />
                ),
              }
        }
        primaryAction={
          professional.is_self
            ? undefined
            : {
                label: "Send job request",
                onClick: () => {
                  if (!requireCompleteProfile()) return;
                  setErrorMessage(null);
                  setRequestOpen(true);
                },
                icon: <Send className="h-4 w-4" aria-hidden="true" />,
              }
        }
      />

      {professional.is_self && (
        <InlineAlert tone="info">
          This is your own professional profile. Switch to Work mode to manage
          your skills, areas, and incoming requests.
        </InlineAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {/* Sidebar Facts (first on mobile) */}
        <aside className="order-1 space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="space-y-4">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-muted)]">
              {(() => {
                const coverSrc =
                  professional.avatar_url ||
                  getDefaultProfessionalImage(
                    professional.category_names,
                    professional.profile_id
                  );
                return (
                  <Image
                    src={coverSrc}
                    alt={`${professional.full_name} profile photo`}
                    fill
                    unoptimized={coverSrc.startsWith("http")}
                    quality={72}
                    sizes="340px"
                    className="object-cover"
                  />
                );
              })()}
            </div>

            <div className="flex items-center gap-3">
              <Avatar name={professional.full_name} size="lg" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-base font-semibold text-[var(--text)]">
                    {professional.full_name}
                  </p>
                  <LevelBadge
                    xp={professional.xp}
                    level={professional.level}
                    size="xs"
                  />
                </div>
                <div className="mt-1">
                  <RatingDisplay
                    ratingCount={professional.rating_count}
                    avgRating={professional.avg_rating}
                  />
                </div>
              </div>
            </div>

            <CardDivider />

            <KeyValueList
              items={[
                {
                  label: t("levels.proLevel"),
                  value: (
                    <LevelBadge
                      xp={professional.xp}
                      level={professional.level}
                      showTier
                      size="sm"
                    />
                  ),
                },
                {
                  label: "Availability",
                  value: <StatusChip status={professional.availability} />,
                },
                {
                  label: "Experience",
                  value: (
                    <span className="tabular-nums">
                      {professional.years_experience}{" "}
                      {professional.years_experience === 1 ? "year" : "years"}
                    </span>
                  ),
                },
                {
                  label: "Completed jobs",
                  value: (
                    <span className="tabular-nums">
                      {professional.completed_jobs_count}
                    </span>
                  ),
                },
                ...(professional.starting_price !== null &&
                professional.starting_price > 0
                  ? [
                      {
                        label: "Typical starting quote",
                        value: (
                          <span className="tabular-nums font-medium">
                            {formatPkr(professional.starting_price)}
                          </span>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Verification",
                  value: professional.verified ? (
                    <span className="inline-flex items-center gap-1 text-[var(--success)]">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Identity checked</span>
                    </span>
                  ) : (
                    "Approved account"
                  ),
                },
              ]}
            />

            {!professional.is_self && (
              <>
                <CardDivider />
                <Button
                  className="w-full"
                  onClick={() => {
                    if (!requireCompleteProfile()) return;
                    setErrorMessage(null);
                    setRequestOpen(true);
                  }}
                  icon={<Send className="h-4 w-4" aria-hidden="true" />}
                >
                  Request a service
                </Button>
              </>
            )}
          </Card>

          <Card className="space-y-3">
            <CardHeader title="How direct requests work" />
            <ol className="space-y-2 text-[13px] text-[var(--text-muted)]">
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>
                  Describe your task, budget, and preferred date for{" "}
                  {professional.full_name}.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>
                  They review your request and reply with a price and arrival
                  estimate.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>
                  Accept or decline their offer from your job page; phone
                  numbers unlock only when you accept.
                </span>
              </li>
            </ol>
          </Card>
        </aside>

        {/* Main column */}
        <div className="order-2 space-y-6 lg:order-1">
          <Card className="space-y-4">
            <CardHeader title="About & skills" />
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
              {professional.bio || "No bio provided yet."}
            </p>

            <CardDivider />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-muted)]">
                  <Briefcase className="h-4 w-4" aria-hidden="true" />
                  <span>Trades & skills</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {professional.category_names.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex h-7 items-center rounded-full border border-[var(--primary)]/25 bg-[var(--primary-soft)] px-3 text-xs font-medium text-[var(--primary)]"
                    >
                      {cat}
                    </span>
                  ))}
                  {professional.skill_tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex h-7 items-center rounded-full bg-[var(--surface-muted)] px-3 text-xs font-medium text-[var(--text-muted)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-muted)]">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  <span>Service areas covered</span>
                </p>
                {professional.area_names.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {professional.area_names.map((area) => (
                      <span
                        key={area}
                        className="inline-flex h-7 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)]"
                      >
                        {area}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Lahore areas
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card className="space-y-4">
            <CardHeader
              title={`Customer reviews (${professional.rating_count})`}
              description={
                professional.rating_count > 0 && professional.avg_rating !== null
                  ? `Average ${professional.avg_rating.toFixed(1)} out of 5 across ${professional.rating_count} ${professional.rating_count === 1 ? "review" : "reviews"}`
                  : "Verified ratings appear after completed ProLink jobs"
              }
            />

            {professional.reviews.length === 0 ? (
              <EmptyState
                icon={<MessageSquareText className="h-5 w-5" aria-hidden="true" />}
                title="No customer reviews yet"
                description="Reviews are verified from completed jobs on ProLink."
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {professional.reviews.map((rev) => (
                  <div key={rev.id} className="space-y-1.5 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <RatingDisplay singleRating={rev.rating} />
                      <span className="text-xs tabular-nums text-[var(--text-muted)]">
                        {rev.reviewer_first_name} ·{" "}
                        {formatKarachiDate(rev.created_at)}
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="text-sm leading-relaxed text-[var(--text)]">
                        {rev.comment}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Direct Job Request Dialog */}
          <Dialog
        open={requestOpen}
        onClose={() => {
          if (!submitting) {
            for (const item of pendingImages) {
              URL.revokeObjectURL(item.previewUrl);
            }
            setPendingImages([]);
            setRequestOpen(false);
          }
        }}
        title={`Send job request to ${professional.full_name}`}
        maxWidth="lg"
      >
        <form onSubmit={(e) => void handleSubmitRequest(e)} className="space-y-4">
          <WakingServerAlert visible={wakingUp} />
          {errorMessage && <InlineAlert tone="danger">{errorMessage}</InlineAlert>}

          <FormField
            label="Job title"
            required
          >
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                required
                minLength={5}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fix leaking kitchen sink pipe"
              />
            )}
          </FormField>

          <FormField label="Service category" required>
            {({ id }) => (
              <Select
                id={id}
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={String(cat.id)}>
                    {professional.category_ids.includes(cat.id)
                      ? `${cat.name} (Offered by pro)`
                      : cat.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--text)]">
              Job location on map{" "}
              <span className="text-[var(--danger)]" aria-hidden="true">
                *
              </span>
            </p>
            {requestOpen && (
              <DynamicMapPicker
                mode="pick"
                areas={areas}
                value={pin}
                onChange={handlePinChange}
                onLocationLabelChange={setLocationLabel}
                selectedLabel={locationLabel}
                heightClassName="h-48"
              />
            )}
          </div>

          <FormField
            label="Job details"
            required
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                required
                minLength={20}
                maxLength={2000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue, access details, materials needed, or preferred timing..."
              />
            )}
          </FormField>

          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--text)]">
              Problem photos
            </p>
            <JobImagesUploader
              existingImages={[]}
              pendingImages={pendingImages}
              onChangeExisting={() => {}}
              onChangePending={setPendingImages}
              disabled={submitting}
              compact
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Minimum budget">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="number"
                  min={0}
                  step="1"
                  value={budgetMin}
                  onChange={(e) => setBudgetMin(e.target.value)}
                  placeholder="e.g. 2000"
                />
              )}
            </FormField>

            <FormField label="Maximum budget">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="number"
                  min={0}
                  step="1"
                  value={budgetMax}
                  onChange={(e) => setBudgetMax(e.target.value)}
                  placeholder="e.g. 5000"
                />
              )}
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Urgency" required>
              {({ id }) => (
                <Select
                  id={id}
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as JobUrgency)}
                >
                  <option value="normal">Standard timing</option>
                  <option value="urgent">Urgent</option>
                </Select>
              )}
            </FormField>

            <FormField label="Preferred date" helperText="Optional">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="date"
                  min={todayIsoDate()}
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                />
              )}
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => setRequestOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              loading={submitting}
              icon={<Send className="h-4 w-4" aria-hidden="true" />}
            >
              {submitting ? "Sending request..." : "Send request"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
