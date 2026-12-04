"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { MapPin, Tag, X } from "lucide-react";
import {
  createCustomerJob,
  publishCustomerJob,
  suggestJobCategory,
  updateDraftJob,
} from "@/lib/api/customer";
import { formatBudgetRange } from "@/lib/customer/format";
import type {
  AreaOption,
  CategoryOption,
  JobStatus,
  JobUrgency,
} from "@/lib/customer/types";
import {
  findNearestAreaPreview,
  stripControlChars,
  type LatLngPoint,
} from "@/lib/geo/helpers";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import {
  COMPLETE_PROFILE_HREF,
  useCustomerProfileGate,
} from "@/components/customer/use-customer-profile-gate";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import {
  FormField,
  Input,
  RadioGroup,
  Select,
  StickyFormBar,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface JobFormProps {
  mode: "create" | "edit";
  jobId?: string;
  jobStatus?: JobStatus;
  categories: CategoryOption[];
  areas: AreaOption[];
  defaultAreaId: number | null;
  initialValues?: {
    title: string;
    description: string;
    categoryId: number;
    areaId: number;
    budgetMin: number | null;
    budgetMax: number | null;
    urgency: JobUrgency;
    location?: {
      lat: number;
      lng: number;
      addressNote: string;
    } | null;
  };
}

function getCategoryMatchRank(nameLower: string, queryLower: string): number {
  if (nameLower === queryLower) return 0;
  if (nameLower.startsWith(queryLower)) return 1;
  if (nameLower.split(/[\s/&,-]+/).some((part) => part.startsWith(queryLower))) {
    return 2;
  }
  return 3;
}

function filterCategories(
  categories: CategoryOption[],
  query: string
): CategoryOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return categories;

  return categories
    .map((cat, index) => ({
      cat,
      index,
      nameLower: cat.name.toLowerCase(),
    }))
    .filter(({ nameLower }) => nameLower.includes(q))
    .sort((a, b) => {
      const rankDiff =
        getCategoryMatchRank(a.nameLower, q) -
        getCategoryMatchRank(b.nameLower, q);
      return rankDiff !== 0 ? rankDiff : a.index - b.index;
    })
    .map(({ cat }) => cat);
}

export function JobForm({
  mode,
  jobId,
  jobStatus = "Draft",
  categories,
  areas,
  defaultAreaId,
  initialValues,
}: JobFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { t, pick, translateCategory } = useLanguage();
  const { isComplete, missingFieldsText, requireCompleteProfile } =
    useCustomerProfileGate();

  const initialSeedAreaId =
    initialValues?.areaId ?? defaultAreaId ?? (areas[0]?.id ?? 0);
  const initialSeedArea = areas.find((a) => a.id === initialSeedAreaId) ?? null;
  const initialPin: LatLngPoint | null = initialValues?.location
    ? { lat: initialValues.location.lat, lng: initialValues.location.lng }
    : initialSeedArea &&
        typeof initialSeedArea.lat === "number" &&
        typeof initialSeedArea.lng === "number"
      ? { lat: initialSeedArea.lat, lng: initialSeedArea.lng }
      : null;

  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [description, setDescription] = useState(initialValues?.description ?? "");
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryId, setCategoryId] = useState<number>(
    initialValues?.categoryId ?? (categories[0]?.id ?? 0)
  );
  const [areaId, setAreaId] = useState<number>(initialSeedAreaId);
  const [budgetMinRaw, setBudgetMinRaw] = useState(
    initialValues?.budgetMin !== null && initialValues?.budgetMin !== undefined
      ? String(initialValues.budgetMin)
      : ""
  );
  const [budgetMaxRaw, setBudgetMaxRaw] = useState(
    initialValues?.budgetMax !== null && initialValues?.budgetMax !== undefined
      ? String(initialValues.budgetMax)
      : ""
  );
  const [urgency, setUrgency] = useState<JobUrgency>(
    initialValues?.urgency ?? "normal"
  );
  const [pin, setPin] = useState<LatLngPoint | null>(initialPin);
  const [addressNote, setAddressNote] = useState<string>(
    initialValues?.location?.addressNote ?? ""
  );
  const [resolvedAreaName, setResolvedAreaName] = useState<string | null>(
    initialSeedArea
      ? formatAreaDisplayName(
          initialSeedArea.name,
          initialSeedArea.lat,
          initialSeedArea.lng
        )
      : null
  );
  const hadInitialPin = Boolean(initialValues?.location);

  const [suggestedCat, setSuggestedCat] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);

  const [submittingAction, setSubmittingAction] = useState<"draft" | "publish" | null>(
    null
  );
  const [wakingUp, setWakingUp] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const categorySelectRef = useRef<HTMLSelectElement | null>(null);

  const filteredCategories = useMemo(
    () => filterCategories(categories, categorySearch),
    [categories, categorySearch]
  );

  function handleCategorySearchChange(nextQuery: string) {
    setCategorySearch(nextQuery);
    const nextFiltered = filterCategories(categories, nextQuery);
    if (
      nextQuery.trim().length > 0 &&
      nextFiltered.length > 0 &&
      !nextFiltered.some((cat) => cat.id === categoryId)
    ) {
      setCategoryId(nextFiltered[0].id);
    }
  }

  function handleCategorySearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;

    if (e.key === "Enter") {
      e.preventDefault();
      if (filteredCategories.length > 0) {
        const matched = filteredCategories[0];
        setCategoryId(matched.id);
        if (suggestedCat?.id === matched.id) {
          setSuggestedCat(null);
        }
        categorySelectRef.current?.focus();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      if (filteredCategories.length > 0) {
        e.preventDefault();
        categorySelectRef.current?.focus();
      }
      return;
    }

    if (e.key === "Escape" && categorySearch.length > 0) {
      e.preventDefault();
      setCategorySearch("");
    }
  }

  const selectedCategoryName = useMemo(
    () => categories.find((c) => c.id === categoryId)?.name ?? "Not selected",
    [categories, categoryId]
  );

  const selectedAreaName = useMemo(() => {
    if (resolvedAreaName) return resolvedAreaName;
    const area = areas.find((a) => a.id === areaId);
    if (area) return formatAreaDisplayName(area.name, area.lat, area.lng);
    return "Not selected";
  }, [areas, areaId, resolvedAreaName]);

  function handlePinChange(nextPin: LatLngPoint | null) {
    setPin(nextPin);
    if (nextPin) {
      const snapped = findNearestAreaPreview(nextPin.lat, nextPin.lng, areas);
      if (snapped) {
        setAreaId(snapped.id);
      }
    } else {
      setResolvedAreaName(null);
      setAddressNote("");
    }
  }

  const combinedText = `${title.trim()} ${description.trim()}`.trim();

  useEffect(() => {
    if (dismissedSuggestion || combinedText.length < 25) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      void suggestJobCategory(combinedText).then((res) => {
        if (!active) return;
        if (
          res.suggestedCategoryId &&
          res.suggestedCategoryName &&
          res.suggestedCategoryId !== categoryId
        ) {
          setSuggestedCat({
            id: res.suggestedCategoryId,
            name: res.suggestedCategoryName,
          });
        } else {
          setSuggestedCat(null);
        }
      });
    }, 650);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [combinedText, categoryId, dismissedSuggestion]);

  const activeSuggestion =
    !dismissedSuggestion &&
    combinedText.length >= 25 &&
    suggestedCat &&
    suggestedCat.id !== categoryId
      ? suggestedCat
      : null;

  function parseBudgetValues(): {
    min: number | null;
    max: number | null;
    error: string | null;
  } {
    const minTrimmed = budgetMinRaw.trim();
    const maxTrimmed = budgetMaxRaw.trim();

    const min = minTrimmed === "" ? null : Number(minTrimmed);
    const max = maxTrimmed === "" ? null : Number(maxTrimmed);

    if (min !== null && (!Number.isFinite(min) || min < 0)) {
      return { min: null, max: null, error: "Minimum budget must be 0 or greater." };
    }
    if (max !== null && (!Number.isFinite(max) || max < 0)) {
      return { min: null, max: null, error: "Maximum budget must be 0 or greater." };
    }
    if (min !== null && max !== null && min > max) {
      return {
        min: null,
        max: null,
        error: "Minimum budget cannot be greater than maximum budget.",
      };
    }

    return { min, max, error: null };
  }

  function validateClientSide(): string | null {
    const cleanTitle = title.trim();
    if (cleanTitle.length < 5 || cleanTitle.length > 120) {
      return "Job title must be between 5 and 120 characters.";
    }

    const cleanDesc = description.trim();
    if (cleanDesc.length < 20 || cleanDesc.length > 2000) {
      return "Job description must be between 20 and 2000 characters.";
    }

    if (!categoryId || !categories.some((c) => c.id === categoryId)) {
      return "Please select an active service category.";
    }

    if (!pin || !areaId || !areas.some((a) => a.id === areaId)) {
      return "Please search or select your job location on the Lahore map.";
    }

    return parseBudgetValues().error;
  }

  async function handleSubmit(publish: boolean) {
    setErrorMsg(null);
    if (!requireCompleteProfile()) {
      setErrorMsg(
        t("profileGate.blockedDesc").replace("{fields}", missingFieldsText)
      );
      return;
    }

    const validationErr = validateClientSide();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    const { min, max } = parseBudgetValues();
    const cleanedNote = stripControlChars(addressNote).trim();
    if (pin && cleanedNote.length > 200) {
      setErrorMsg("Address note cannot exceed 200 characters.");
      return;
    }

    const locationPayload = pin
      ? {
          lat: pin.lat,
          lng: pin.lng,
          addressNote: cleanedNote.length > 0 ? cleanedNote : null,
        }
      : mode === "edit" && hadInitialPin
        ? null
        : undefined;

    setSubmittingAction(publish ? "publish" : "draft");

    try {
      if (mode === "create") {
        const created = await createCustomerJob(
          {
            title: title.trim(),
            description: description.trim(),
            categoryId,
            areaId,
            budgetMin: min,
            budgetMax: max,
            urgency,
            publish,
            location: locationPayload,
          },
          { onWakingUp: setWakingUp }
        );
        if (created.areaName) {
          setAreaId(created.areaId);
          setResolvedAreaName(
            formatAreaDisplayName(created.areaName, pin?.lat, pin?.lng)
          );
        }
        toast({
          title: publish ? "Job published" : "Draft saved",
          tone: "success",
        });
        router.push(`/dashboard/jobs/${created.id}`);
        router.refresh();
      } else if (jobId) {
        const updated = await updateDraftJob(
          jobId,
          {
            title: title.trim(),
            description: description.trim(),
            categoryId,
            areaId,
            budgetMin: min,
            budgetMax: max,
            urgency,
            location: locationPayload,
          },
          { onWakingUp: setWakingUp }
        );
        if (updated.areaName) {
          setAreaId(updated.areaId);
          setResolvedAreaName(
            formatAreaDisplayName(updated.areaName, pin?.lat, pin?.lng)
          );
        }

        if (publish && jobStatus === "Draft") {
          await publishCustomerJob(jobId, { onWakingUp: setWakingUp });
        }

        toast({
          title:
            publish && jobStatus === "Draft"
              ? "Job published"
              : jobStatus === "Draft"
                ? "Draft changes saved"
                : "Job updated",
          tone: "success",
        });
        router.push(`/dashboard/jobs/${jobId}`);
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save your job. Please try again."
      );
      setSubmittingAction(null);
    }
  }

  const parsedBudget = parseBudgetValues();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit(true);
      }}
      className="space-y-6"
      noValidate
    >
      <WakingServerAlert visible={wakingUp} />

      {!isComplete && (
        <InlineAlert
          tone="warning"
          title={t("profileGate.blockedTitle")}
          action={
            <ButtonLink href={COMPLETE_PROFILE_HREF} size="sm" variant="primary">
              {t("profileGate.cta")}
            </ButtonLink>
          }
        >
          {t("profileGate.blockedDesc").replace("{fields}", missingFieldsText)}
        </InlineAlert>
      )}

      {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Form column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Section 1: Job details */}
          <Card className="space-y-4">
            <CardHeader title={pick("Job details", "کام کی تفصیلات")} />

            <FormField label={pick("Filter categories", "کیٹیگری تلاش کریں")}>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="search"
                  value={categorySearch}
                  onChange={(e) => handleCategorySearchChange(e.target.value)}
                  onKeyDown={handleCategorySearchKeyDown}
                  placeholder={pick(
                    "Search e.g. Plumbing, Electrical, AC",
                    "تلاش کریں مثلاً پلمبنگ، الیکٹریکل، اے سی"
                  )}
                />
              )}
            </FormField>

            <FormField label={t("customer.jobs.form.category")} required>
              {({ id, describedBy }) => (
                <Select
                  ref={categorySelectRef}
                  id={id}
                  aria-describedby={describedBy}
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  required
                >
                  {filteredCategories.length === 0 ? (
                    <option value={categoryId}>
                      {translateCategory(selectedCategoryName)}
                    </option>
                  ) : (
                    filteredCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {translateCategory(cat.name)}
                      </option>
                    ))
                  )}
                </Select>
              )}
            </FormField>

            {activeSuggestion && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--primary-soft)] px-3.5 py-2.5 text-sm text-[var(--text)]">
                <span className="inline-flex items-center gap-2">
                  <Tag className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <span>
                    {pick("Suggested category:", "تجویز کردہ کیٹیگری:")}{" "}
                    <strong>{translateCategory(activeSuggestion.name)}</strong>
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => {
                      setCategoryId(activeSuggestion.id);
                      setCategorySearch("");
                      setSuggestedCat(null);
                    }}
                  >
                    {t("common.apply")}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setDismissedSuggestion(true)}
                    aria-label={t("common.dismiss")}
                    className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <FormField
              label={t("customer.jobs.form.title")}
              required
              helperText={pick("Between 5 and 120 characters.", "5 سے 120 حروف کے درمیان۔")}
              rightSlot={
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                  {title.trim().length} / 120
                </span>
              }
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("customer.jobs.form.titlePlaceholder")}
                  required
                />
              )}
            </FormField>

            <FormField
              label={t("customer.jobs.form.description")}
              required
              helperText={pick("Between 20 and 2000 characters.", "20 سے 2000 حروف کے درمیان۔")}
              rightSlot={
                <span
                  className={`text-xs tabular-nums ${
                    description.trim().length > 0 && description.trim().length < 20
                      ? "font-medium text-[var(--warning)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {description.trim().length} / 2000
                </span>
              }
            >
              {({ id, describedBy }) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={4}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("customer.jobs.form.descriptionPlaceholder")}
                  required
                />
              )}
            </FormField>
          </Card>

          {/* Section 2: Map Location and urgency */}
          <Card className="space-y-4">
            <CardHeader
              title={pick("Location on map and urgency", "نقشے پر مقام اور فوریت")}
            />

            <DynamicMapPicker
              mode="pick"
              areas={areas}
              value={pin}
              onChange={handlePinChange}
              onLocationLabelChange={setResolvedAreaName}
              selectedLabel={resolvedAreaName}
              heightClassName="h-72"
              instructionsText={pick(
                "Type your neighborhood in Lahore to verify coverage, click the map, or use GPS. Only you and your hired professional see the exact pin.",
                "لاہور میں اپنا علاقہ تلاش کریں، نقشے پر کلک کریں یا جی پی ایس استعمال کریں۔ درست مقام صرف آپ اور منتخب ماہر کو نظر آئے گا۔"
              )}
            />

            {pin && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2">
                  <MapPin
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <StatusChip
                    status="Open"
                    label={`${pick("Location:", "مقام:")} ${selectedAreaName}`}
                  />
                </div>

                <FormField
                  label={pick("Address note (optional)", "پتے کی اضافی تفصیل (اختیاری)")}
                  helperText={pick(
                    "Only visible to you and your hired professional.",
                    "صرف آپ اور آپ کے منتخب کردہ ماہر کو نظر آئے گا۔"
                  )}
                  rightSlot={
                    <span className="text-xs tabular-nums text-[var(--text-muted)]">
                      {stripControlChars(addressNote).trim().length} / 200
                    </span>
                  }
                >
                  {({ id, describedBy }) => (
                    <Textarea
                      id={id}
                      aria-describedby={describedBy}
                      rows={2}
                      maxLength={200}
                      value={addressNote}
                      onChange={(e) => setAddressNote(e.target.value)}
                      placeholder={pick(
                        "House number, floor, gate, or nearby landmark",
                        "مکان نمبر، منزل، گیٹ یا قریبی مشہور جگہ"
                      )}
                    />
                  )}
                </FormField>
              </div>
            )}

            <CardDivider />

            <RadioGroup
              legend={t("customer.jobs.form.urgency")}
              name="urgency"
              required
              value={urgency}
              onChange={setUrgency}
              options={[
                {
                  value: "normal",
                  label: t("customer.jobs.form.normal"),
                  description: pick("Standard scheduling", "معمول کا وقت"),
                },
                {
                  value: "urgent",
                  label: t("customer.jobs.form.urgent"),
                  description: pick(
                    "Prioritized in matching alerts",
                    "ماہرین کو ترجیحی بنیاد پر اطلاع"
                  ),
                },
              ]}
            />
          </Card>

          {/* Section 3: Budget */}
          <Card className="space-y-4">
            <CardHeader
              title={pick(
                "Estimated budget in PKR (optional)",
                "اندازاً بجٹ روپے میں (اختیاری)"
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("customer.jobs.form.budgetMin")}>
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="number"
                    min={0}
                    step={100}
                    value={budgetMinRaw}
                    onChange={(e) => setBudgetMinRaw(e.target.value)}
                    placeholder="1500"
                  />
                )}
              </FormField>

              <FormField label={t("customer.jobs.form.budgetMax")}>
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="number"
                    min={0}
                    step={100}
                    value={budgetMaxRaw}
                    onChange={(e) => setBudgetMaxRaw(e.target.value)}
                    placeholder="3500"
                  />
                )}
              </FormField>
            </div>

            <InlineAlert tone="info">
              {pick(
                "Prices are agreed directly with the professional. ProLink does not process payments.",
                "قیمتیں براہِ راست پروفیشنل کے ساتھ طے کی جاتی ہیں۔ ProLink آن لائن ادائیگی وصول نہیں کرتا۔"
              )}
            </InlineAlert>
          </Card>

          {/* Sticky bottom action bar on phones */}
          <StickyFormBar>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <ButtonLink
                href={
                  mode === "edit" && jobId
                    ? `/dashboard/jobs/${jobId}`
                    : "/dashboard/jobs"
                }
                variant="ghost"
              >
                {t("common.cancel")}
              </ButtonLink>

              <div className="flex flex-wrap items-center gap-2">
                {mode === "edit" && jobStatus !== "Draft" ? (
                  <Button
                    type="button"
                    loading={submittingAction === "draft"}
                    disabled={submittingAction !== null && submittingAction !== "draft"}
                    onClick={() => void handleSubmit(false)}
                  >
                    {submittingAction === "draft"
                      ? t("common.saving")
                      : t("common.saveChanges")}
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      loading={submittingAction === "draft"}
                      disabled={submittingAction !== null && submittingAction !== "draft"}
                      onClick={() => void handleSubmit(false)}
                    >
                      {submittingAction === "draft"
                        ? t("common.saving")
                        : t("customer.jobs.form.saveDraft")}
                    </Button>

                    <Button
                      type="submit"
                      loading={submittingAction === "publish"}
                      disabled={submittingAction !== null && submittingAction !== "publish"}
                    >
                      {submittingAction === "publish"
                        ? pick("Publishing...", "شائع ہو رہا ہے...")
                        : mode === "edit"
                          ? t("customer.jobs.form.publishJob")
                          : t("customer.overview.postJob")}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </StickyFormBar>
        </div>

        {/* Summary card beside form on desktop */}
        <aside className="lg:sticky lg:top-6 lg:col-span-4">
          <Card className="space-y-4">
            <CardHeader title={pick("Summary", "خلاصہ")} />
            <KeyValueList
              items={[
                {
                  label: pick("Category", "کیٹیگری"),
                  value: translateCategory(selectedCategoryName),
                },
                { label: pick("Location", "مقام"), value: selectedAreaName },
                {
                  label: t("customer.jobs.form.urgency"),
                  value:
                    urgency === "urgent"
                      ? t("customer.jobs.form.urgent")
                      : t("customer.jobs.form.normal"),
                },
                {
                  label: pick("Budget", "بجٹ"),
                  value: (
                    <span className="tabular-nums">
                      {formatBudgetRange(parsedBudget.min, parsedBudget.max)}
                    </span>
                  ),
                },
                {
                  label: pick("Map pin", "نقشے کا مقام"),
                  value: pin
                    ? pick("Placed on map", "نقشے پر منتخب شدہ")
                    : pick("Not selected yet", "ابھی منتخب نہیں ہوا"),
                },
              ]}
            />
          </Card>
        </aside>
      </div>
    </form>
  );
}
