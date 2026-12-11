"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Camera,
  CheckCircle2,
  KeyRound,
  LogOut,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  Tag,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { siteConfig } from "@/config/site";
import { formatKarachiDate } from "@/lib/customer/format";
import {
  getDefaultProfessionalImage,
  getTradeTheme,
} from "@/lib/customer/marketplace-images";
import {
  formatAreaDisplayName,
  resolveNearestLahorePlace,
} from "@/lib/geo/lahore-places";
import {
  previewProfessionalLocation,
  saveProfessionalLocation,
  updateUserGender,
  type ProLocationCoverageResponse,
} from "@/lib/api/professional";
import {
  GENDER_VALUES,
  getGenderTranslationKey,
  normalizeGender,
  type GenderValue,
} from "@/utils/gender";
import { isValidCustomerAddress } from "@/utils/customer-profile";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  findNearestAreaPreview,
  type LatLngPoint,
  type MapCoverageCircle,
} from "@/lib/geo/helpers";
import {
  formatPakistaniMobilePhone,
  normalizePakistaniMobilePhone,
  sanitizePakistaniPhoneInput,
} from "@/utils/phone";
import type {
  AreaOption,
  CategoryOption,
  ProfessionalAvailability,
  ProfessionalProfileFullData,
} from "@/lib/pro/types";
import { useProViewer } from "@/components/shell/shell-context";
import { ChangePasswordModal } from "@/components/prolink/change-password-modal";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDivider, CardHeader } from "@/components/ui/card";
import {
  FormField,
  Input,
  Select,
  StickyFormBar,
  Textarea,
} from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import { KeyValueList } from "@/components/ui/key-value-list";
import { LevelBadge } from "@/components/ui/level-badge";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { clearClientAuthStorage } from "@/lib/preferences/cookies";
import { clearOAuthDestination } from "@/utils/oauth-navigation";

interface ProProfileClientProps {
  initialProfile: ProfessionalProfileFullData;
  categories: CategoryOption[];
  areas: AreaOption[];
}

interface SavedProfileSnapshot {
  bio: string;
  avatarUrl: string;
  yearsExperience: string;
  availability: ProfessionalAvailability;
  categoryIds: number[];
  areaIds: number[];
  phone: string;
  gender: GenderValue | null;
  address: string;
}

function availabilityPill(avail: ProfessionalAvailability) {
  if (avail === "available") {
    return {
      label: "Available",
      classes: "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success-border)]",
      dot: "bg-[var(--success)]",
    };
  }
  if (avail === "busy") {
    return {
      label: "Busy",
      classes: "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--accent-border)]",
      dot: "bg-[var(--accent-ink)]",
    };
  }
  return {
    label: "Offline",
    classes: "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border)]",
    dot: "bg-[var(--muted)]",
  };
}

export function ProProfileClient({
  initialProfile,
  categories,
  areas,
}: ProProfileClientProps) {
  const router = useRouter();
  const {
    setAvailabilityState,
    setGenderState,
    setCustomerProfileState,
    refreshHeaderCounts,
  } = useProViewer();
  const { toast } = useToast();
  const { t } = useLanguage();

  const initialDigits = initialProfile.phone.replace(/\D/g, "").slice(0, 11);
  const initialAddress = (initialProfile.address ?? "").trim();

  const [savedSnapshot, setSavedSnapshot] = useState<SavedProfileSnapshot>({
    bio: initialProfile.bio,
    avatarUrl: initialProfile.avatar_url ?? "",
    yearsExperience: String(initialProfile.years_experience),
    availability: initialProfile.availability,
    categoryIds: initialProfile.category_ids,
    areaIds: initialProfile.area_ids,
    phone: initialDigits,
    gender: initialProfile.gender ?? null,
    address: initialAddress,
  });

  const [isEditing, setIsEditing] = useState(false);

  const [bio, setBio] = useState(initialProfile.bio);
  const [avatarUrl, setAvatarUrl] = useState(initialProfile.avatar_url ?? "");
  const [yearsExperience, setYearsExperience] = useState<string>(
    String(initialProfile.years_experience)
  );
  const [availability, setAvailability] = useState<ProfessionalAvailability>(
    initialProfile.availability
  );
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>(
    initialProfile.category_ids
  );
  const [selectedAreaIds, setSelectedAreaIds] = useState<number[]>(
    initialProfile.area_ids
  );
  const [phone, setPhone] = useState(initialDigits);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [gender, setGender] = useState<GenderValue | "">(
    initialProfile.gender ?? ""
  );
  const [genderError, setGenderError] = useState<string | null>(null);
  const [address, setAddress] = useState(initialAddress);
  const [addressError, setAddressError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const initialBasePin: LatLngPoint | null = useMemo(() => {
    if (initialProfile.base_location) {
      return {
        lat: initialProfile.base_location.lat,
        lng: initialProfile.base_location.lng,
      };
    }
    if (
      initialProfile.default_area_id !== null &&
      initialProfile.default_area_id !== undefined
    ) {
      const matched = areas.find((a) => a.id === initialProfile.default_area_id);
      if (
        matched &&
        typeof matched.lat === "number" &&
        typeof matched.lng === "number"
      ) {
        return { lat: matched.lat, lng: matched.lng };
      }
    }
    return null;
  }, [initialProfile.base_location, initialProfile.default_area_id, areas]);

  const [mapOpen, setMapOpen] = useState(false);
  const [basePin, setBasePin] = useState<LatLngPoint | null>(initialBasePin);
  const [savedHomeAreaId, setSavedHomeAreaId] = useState<number | null>(
    initialProfile.base_location?.base_area_id ??
      initialProfile.default_area_id ??
      null
  );

  const homeLocationLabel = useMemo(() => {
    if (savedHomeAreaId !== null) {
      const area = areas.find((a) => a.id === savedHomeAreaId);
      if (area) {
        return formatAreaDisplayName(area.name, area.lat, area.lng);
      }
    }
    if (basePin) {
      return resolveNearestLahorePlace(basePin.lat, basePin.lng);
    }
    return "Not set";
  }, [areas, savedHomeAreaId, basePin]);
  const [travelMinutes, setTravelMinutes] = useState<number>(
    initialProfile.base_location?.travel_minutes ?? 30
  );
  const [coveragePreview, setCoveragePreview] =
    useState<ProLocationCoverageResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    if (!basePin) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      setPreviewLoading(true);
      setLocationError(null);
      void previewProfessionalLocation({
        lat: basePin.lat,
        lng: basePin.lng,
        travelMinutes,
      })
        .then((res) => {
          if (active) {
            setCoveragePreview(res);
          }
        })
        .catch((err) => {
          if (active) {
            setLocationError(
              err instanceof Error
                ? err.message
                : "Could not preview coverage for this base location."
            );
          }
        })
        .finally(() => {
          if (active) {
            setPreviewLoading(false);
          }
        });
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [basePin, travelMinutes]);

  const activeCoverage = basePin ? coveragePreview : null;

  const coverageCircles: MapCoverageCircle[] = useMemo(() => {
    if (!activeCoverage) return [];
    const areaCoordMap = new Map<number, { lat: number; lng: number }>();
    for (const a of areas) {
      if (typeof a.lat === "number" && typeof a.lng === "number") {
        areaCoordMap.set(a.id, { lat: a.lat, lng: a.lng });
      }
    }

    const out: MapCoverageCircle[] = [];
    for (const c of activeCoverage.covered) {
      const coords = areaCoordMap.get(c.areaId);
      if (coords) {
        out.push({
          areaId: c.areaId,
          name: c.name,
          lat: coords.lat,
          lng: coords.lng,
          minutes: c.minutes,
        });
      }
    }
    return out;
  }, [activeCoverage, areas]);

  function handleSignOut() {
    clearOAuthDestination();
    clearClientAuthStorage();
    window.location.replace("/auth/sign-out");
  }

  function enterEditMode() {
    setBio(savedSnapshot.bio);
    setAvatarUrl(savedSnapshot.avatarUrl);
    setYearsExperience(savedSnapshot.yearsExperience);
    setAvailability(savedSnapshot.availability);
    setSelectedCategoryIds(savedSnapshot.categoryIds);
    setSelectedAreaIds(savedSnapshot.areaIds);
    setPhone(savedSnapshot.phone);
    setPhoneError(null);
    setGender(savedSnapshot.gender ?? "");
    setGenderError(null);
    setAddress(savedSnapshot.address);
    setAddressError(null);
    setErrorMessage(null);
    setLocationError(null);
    setMapOpen(true);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setBio(savedSnapshot.bio);
    setAvatarUrl(savedSnapshot.avatarUrl);
    setYearsExperience(savedSnapshot.yearsExperience);
    setAvailability(savedSnapshot.availability);
    setSelectedCategoryIds(savedSnapshot.categoryIds);
    setSelectedAreaIds(savedSnapshot.areaIds);
    setPhone(savedSnapshot.phone);
    setPhoneError(null);
    setGender(savedSnapshot.gender ?? "");
    setGenderError(null);
    setAddress(savedSnapshot.address);
    setAddressError(null);
    setErrorMessage(null);
    setLocationError(null);
    setMapOpen(false);
    setIsEditing(false);
  }

  async function handleSaveBaseLocation() {
    if (!basePin) {
      setLocationError("Pick a base location on the map before saving.");
      return;
    }

    setLocationError(null);
    setSavingLocation(true);
    try {
      const saved = await saveProfessionalLocation({
        lat: basePin.lat,
        lng: basePin.lng,
        travelMinutes,
      });
      const coveredIds = saved.covered.map((c) => c.areaId);
      setCoveragePreview(saved);
      setSelectedAreaIds(coveredIds);
      setSavedHomeAreaId(saved.homeArea.id);
      setSavedSnapshot((prev) => ({
        ...prev,
        areaIds: coveredIds,
      }));
      const supabase = createClient();
      const { error: syncErr } = await supabase
        .from("profiles")
        .update({ area_id: saved.homeArea.id })
        .eq("id", initialProfile.profile_id);
      if (syncErr) {
        console.warn("Could not sync customer area_id:", syncErr.message);
      }
      refreshHeaderCounts();
      toast({
        title: "Base location saved",
        description: "Covered service areas have been updated.",
        tone: "success",
      });
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not save base location.";
      setLocationError(msg);
      toast({
        title: "Could not save base location",
        description: msg,
        tone: "error",
      });
    } finally {
      setSavingLocation(false);
    }
  }

  function toggleCategory(id: number) {
    setSelectedCategoryIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 5) {
        return prev;
      }
      return [...prev, id];
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setGenderError(null);
    setPhoneError(null);
    setAddressError(null);

    const validGender = normalizeGender(gender);
    if (!validGender) {
      setGenderError(t("gender.requiredError"));
      setErrorMessage(t("gender.requiredError"));
      return;
    }

    const cleanBio = bio.trim();
    if (cleanBio.length < 30 || cleanBio.length > 1000) {
      setErrorMessage("Bio must be between 30 and 1,000 characters.");
      return;
    }

    const years = Math.round(Number(yearsExperience));
    if (!Number.isFinite(years) || years < 0 || years > 60) {
      setErrorMessage("Years of experience must be between 0 and 60.");
      return;
    }

    if (selectedCategoryIds.length < 1 || selectedCategoryIds.length > 5) {
      setErrorMessage("Please select between 1 and 5 trade categories.");
      return;
    }

    let areaIdsToSave = selectedAreaIds;
    if (areaIdsToSave.length < 1 && basePin) {
      const snapped = findNearestAreaPreview(basePin.lat, basePin.lng, areas);
      if (snapped) {
        areaIdsToSave = [snapped.id];
        setSelectedAreaIds(areaIdsToSave);
      }
    }

    if (areaIdsToSave.length < 1 || areaIdsToSave.length > 12) {
      setErrorMessage(
        "Please pick your location on the map and save your service reach first."
      );
      return;
    }

    const cleanPhone = normalizePakistaniMobilePhone(phone.trim());
    if (!cleanPhone) {
      const msg = t("profileGate.phoneRequired");
      setPhoneError(msg);
      setErrorMessage(msg);
      return;
    }

    const cleanAddress = address.trim();
    if (!isValidCustomerAddress(cleanAddress)) {
      const msg = t("profileGate.addressRequired");
      setAddressError(msg);
      setErrorMessage(msg);
      return;
    }

    setSaving(true);
    const supabase = createClient();

    try {
      let { error } = await supabase.rpc("update_my_professional_profile", {
        p_bio: cleanBio,
        p_years: years,
        p_availability: availability,
        p_category_ids: selectedCategoryIds,
        p_area_ids: areaIdsToSave,
        p_phone: cleanPhone,
        p_gender: validGender,
      });

      if (
        error &&
        (error.code === "PGRST202" ||
          error.code === "42883" ||
          error.message.includes("update_my_professional_profile"))
      ) {
        const retry = await supabase.rpc("update_my_professional_profile", {
          p_bio: cleanBio,
          p_years: years,
          p_availability: availability,
          p_category_ids: selectedCategoryIds,
          p_area_ids: areaIdsToSave,
          p_phone: cleanPhone,
        });
        error = retry.error;
      }

      if (error) {
        throw new Error(error.message);
      }

      await updateUserGender(validGender);

      const { error: addrColErr } = await supabase
        .from("profiles")
        .update({ address: cleanAddress })
        .eq("id", initialProfile.profile_id);
      if (
        addrColErr &&
        addrColErr.code !== "42703" &&
        addrColErr.code !== "PGRST204" &&
        !addrColErr.message.includes("address")
      ) {
        throw new Error(addrColErr.message);
      }

      await supabase
        .from("professional_profiles")
        .update({ residential_address: cleanAddress })
        .eq("profile_id", initialProfile.profile_id);

      await supabase.auth.updateUser({
        data: {
          gender: validGender,
          phone: cleanPhone,
          address: cleanAddress,
        },
      });

      const trimmedAvatar = avatarUrl.trim();
      const savedAvatarTrimmed = savedSnapshot.avatarUrl.trim();
      if (trimmedAvatar !== savedAvatarTrimmed) {
        const nextAvatar = trimmedAvatar.length > 0 ? trimmedAvatar : null;
        const { error: avatarRpcError } = await supabase.rpc(
          "update_my_professional_avatar",
          { p_avatar_url: nextAvatar }
        );
        if (avatarRpcError) {
          const { error: avatarColError } = await supabase
            .from("professional_profiles")
            .update({ avatar_url: nextAvatar })
            .eq("profile_id", initialProfile.profile_id);
          if (avatarColError) {
            throw new Error(
              "Profile details saved, but saving a custom photo requires applying migration 016_direct_professional_requests.sql in Supabase."
            );
          }
        }
      }

      setPhone(cleanPhone);
      setAddress(cleanAddress);

      const syncAreaId =
        activeCoverage?.homeArea?.id ??
        (basePin
          ? findNearestAreaPreview(basePin.lat, basePin.lng, areas)?.id
          : null) ??
        savedHomeAreaId ??
        areaIdsToSave[0] ??
        null;

      if (syncAreaId !== null && syncAreaId !== undefined) {
        const { error: syncErr } = await supabase
          .from("profiles")
          .update({ area_id: syncAreaId })
          .eq("id", initialProfile.profile_id);
        if (syncErr) {
          console.warn("Could not sync customer area_id:", syncErr.message);
        } else {
          setSavedHomeAreaId(syncAreaId);
        }
      }

      setSavedSnapshot({
        bio: cleanBio,
        avatarUrl: trimmedAvatar,
        yearsExperience: String(years),
        availability,
        categoryIds: [...selectedCategoryIds],
        areaIds: [...areaIdsToSave],
        phone: cleanPhone,
        gender: validGender,
        address: cleanAddress,
      });

      setAvailabilityState(availability);
      setGenderState(validGender);
      setCustomerProfileState({
        gender: validGender,
        phoneNumber: cleanPhone,
        address: cleanAddress,
      });
      refreshHeaderCounts();
      toast({ title: "Profile saved", tone: "success" });
      router.refresh();
      setMapOpen(false);
      setIsEditing(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not save your professional profile.";
      setErrorMessage(msg);
      toast({
        title: "Could not save profile",
        description: msg,
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  const displayCategoryIds = isEditing
    ? selectedCategoryIds
    : savedSnapshot.categoryIds;
  const displayAreaIds = isEditing ? selectedAreaIds : savedSnapshot.areaIds;

  const selectedCategoryNames = categories
    .filter((c) => displayCategoryIds.includes(c.id))
    .map((c) => c.name);

  const selectedAreaNames = areas
    .filter((a) => displayAreaIds.includes(a.id))
    .map((a) => formatAreaDisplayName(a.name, a.lat, a.lng));

  const activeAvatar = isEditing ? avatarUrl.trim() : savedSnapshot.avatarUrl.trim();
  const previewCoverSrc =
    activeAvatar ||
    getDefaultProfessionalImage(selectedCategoryNames, initialProfile.profile_id);

  const primaryTradeTheme = getTradeTheme(
    selectedCategoryNames[0] ?? "Home Service"
  );
  const availInfo = availabilityPill(
    isEditing ? availability : savedSnapshot.availability
  );
  const displayYears = Number(
    isEditing ? yearsExperience : savedSnapshot.yearsExperience
  ) || 0;
  const displayBio = (isEditing ? bio : savedSnapshot.bio).trim();

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);

    if (!file.type.startsWith("image/")) {
      setErrorMessage("Please select a JPEG, PNG, or WebP image file.");
      return;
    }

    try {
      const objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not read the selected image."));
        el.src = objectUrl;
      });
      URL.revokeObjectURL(objectUrl);

      const targetW = 640;
      const targetH = 400;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Browser canvas is unavailable.");
      }

      // Cover-crop center to crisp 16:10 marketplace card aspect ratio
      const scale = Math.max(targetW / img.width, targetH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const offsetX = (targetW - drawW) / 2;
      const offsetY = (targetH - drawH) / 2;
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not process selected photo."
      );
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div className="w-full space-y-6">
      {!isEditing ? (
        <div className="space-y-6">
          {/* Full-width 2-Column Display-Only Professional Showcase */}
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            {/* Left Column (5/12): Public Marketplace Card + Verification & Contact */}
            <aside className="space-y-6 lg:col-span-5">
              <Card padding="none" className="overflow-hidden">
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-muted)]">
                  <Image
                    src={previewCoverSrc}
                    alt={`${initialProfile.full_name} marketplace cover`}
                    fill
                    unoptimized
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                  />
                  <div
                    className={`absolute inset-x-0 top-0 h-1.5 ${primaryTradeTheme.accentBar}`}
                  />
                  <span
                    className={`absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${availInfo.classes}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${availInfo.dot}`}
                      aria-hidden="true"
                    />
                    <span>{availInfo.label}</span>
                  </span>
                </div>

                <div className="space-y-4 p-5">
                  <div className="flex items-center gap-3.5">
                    <div className="shrink-0 rounded-full ring-4 ring-[var(--brand-soft)]">
                      <Avatar name={initialProfile.full_name} size="lg" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold text-[var(--text)]">
                        {initialProfile.full_name}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <StatusChip
                          status="approved"
                          label="Approved professional"
                        />
                        <RatingDisplay
                          ratingCount={initialProfile.rating_count}
                          avgRating={initialProfile.avg_rating_bayes}
                        />
                      </div>
                    </div>
                  </div>

                  <Link
                    href="/pro/level"
                    className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 px-3.5 py-2.5 text-sm transition-colors hover:border-[var(--primary)]/40 hover:bg-[var(--surface-tint)]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        {t("levels.proLevel")}
                      </span>
                      <LevelBadge
                        xp={initialProfile.xp}
                        level={initialProfile.level}
                        showTier
                        size="sm"
                      />
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                      <span>{t("levels.seeLevel")}</span>
                      <ArrowRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                </div>
              </Card>

              <Card className="space-y-4">
                <CardHeader
                  title="Verification and contact"
                  description="Account details visible for verification and accepted jobs."
                />

                <KeyValueList
                  items={[
                    {
                      label: "Account role",
                      value: "Customer and Professional",
                    },
                    {
                      label: "Team review",
                      value: initialProfile.reviewed_at
                        ? `Approved on ${formatKarachiDate(initialProfile.reviewed_at)}`
                        : "Approved",
                    },
                    {
                      label: "Account email",
                      value: initialProfile.email || "—",
                    },
                    {
                      label: t("gender.label"),
                      value: savedSnapshot.gender
                        ? t(getGenderTranslationKey(savedSnapshot.gender))
                        : t("gender.notSet"),
                    },
                    {
                      label: "Contact phone",
                      value: (
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Phone
                            className="h-3.5 w-3.5 text-[var(--primary)]"
                            aria-hidden="true"
                          />
                          <span>
                            {formatPakistaniMobilePhone(savedSnapshot.phone) ||
                              "Not added yet"}
                          </span>
                        </span>
                      ),
                    },
                    {
                      label: t("profileGate.addressLabel"),
                      value: savedSnapshot.address || "Not set",
                    },
                    {
                      label: "Home location",
                      value: homeLocationLabel,
                    },
                    {
                      label: "Service reach",
                      value: basePin
                        ? `${travelMinutes} min travel radius`
                        : "Base pin not set yet",
                    },
                  ]}
                />

                <CardDivider />

                <p className="text-xs text-[var(--text-muted)]">
                  Need to update your registered name, email address, or
                  deactivate your account? Email{" "}
                  <a
                    href={`mailto:${siteConfig.supportEmail}`}
                    className="font-medium text-[var(--primary)] hover:underline"
                  >
                    {siteConfig.supportEmail}
                  </a>
                  .
                </p>
              </Card>
            </aside>

            {/* Right Column (7/12): Bio, Summary Metrics, Specialties & Coverage Areas */}
            <div className="space-y-6 lg:col-span-7">
              <Card className="space-y-5">
                <CardHeader
                  title="About and experience"
                  description="How customers see your background in Find professionals."
                />

                <p className="text-sm leading-relaxed text-[var(--text)]">
                  {displayBio || "Your professional bio has not been added yet."}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-3.5">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]"
                      aria-hidden="true"
                    >
                      <Briefcase className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Experience
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-[var(--text)]">
                        {displayYears}{" "}
                        {displayYears === 1 ? "year" : "years"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-3.5">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-deep)]"
                      aria-hidden="true"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Availability
                      </p>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {availInfo.label}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-3.5">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]"
                      aria-hidden="true"
                    >
                      <Tag className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Active trades
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-[var(--text)]">
                        {selectedCategoryNames.length} selected
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)]/60 p-3.5">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      aria-hidden="true"
                    >
                      <MapPin className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Lahore service areas
                      </p>
                      <p className="text-sm font-semibold tabular-nums text-[var(--text)]">
                        {selectedAreaNames.length} covered
                      </p>
                    </div>
                  </div>
                </div>
              </Card>

              <Card className="space-y-4">
                <CardHeader title="Trade specialties" />
                {selectedCategoryNames.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedCategoryNames.map((catName) => {
                      const theme = getTradeTheme(catName);
                      return (
                        <span
                          key={catName}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${theme.badgeBg} ${theme.badgeText} ${theme.pillBorder}`}
                        >
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{catName}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No trade categories selected yet.
                  </p>
                )}
              </Card>

              <Card className="space-y-4">
                <CardHeader title="Lahore service areas" />
                {selectedAreaNames.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedAreaNames.map((areaName) => (
                      <span
                        key={areaName}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium text-[var(--text)]"
                      >
                        <MapPin
                          className="h-3.5 w-3.5 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <span>{areaName}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No service areas configured yet.
                  </p>
                )}

                {basePin && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Base location and coverage on map ({travelMinutes} min reach)
                    </p>
                    <DynamicMapPicker
                      mode="view"
                      areas={areas}
                      approximateCircle={{
                        lat: basePin.lat,
                        lng: basePin.lng,
                        label: "Your base location",
                      }}
                      coverageCircles={coverageCircles}
                      heightClassName="h-44"
                    />
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Bottom Edit Profile Action Bar */}
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-base font-semibold text-[var(--text)]">
                Manage your profile
              </h3>
              <p className="text-sm text-[var(--text-muted)]">
                Update your photo, bio, skills, Lahore location and service
                reach, contact phone, or password — synced across both Customer
                and Professional portals.
              </p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <Button
                variant="primary"
                onClick={enterEditMode}
                icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              >
                Edit profile
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleSignOut}
                icon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                className="sm:hidden"
              >
                {t("nav.signOut")}
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <div className="dash-page-enter space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <p className="text-sm font-semibold text-[var(--text)]">
              Editing profile
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || savingLocation}
              onClick={handleCancelEdit}
            >
              Cancel
            </Button>
          </div>

          <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
            {/* Left column (5/12): Live preview, base location map & security */}
            <aside className="space-y-6 xl:col-span-5">
              <Card className="space-y-4">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-muted)]">
                  <Image
                    src={previewCoverSrc}
                    alt={`${initialProfile.full_name} marketplace cover`}
                    fill
                    unoptimized
                    sizes="380px"
                    className="object-cover"
                  />
                </div>

                <div className="flex items-center gap-3.5">
                  <Avatar name={initialProfile.full_name} size="lg" />
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-[var(--text)]">
                      {initialProfile.full_name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <StatusChip
                        status="approved"
                        label="Approved professional"
                      />
                      <RatingDisplay
                        ratingCount={initialProfile.rating_count}
                        avgRating={initialProfile.avg_rating_bayes}
                      />
                    </div>
                  </div>
                </div>
              </Card>

              <Card className="space-y-4">
                <CardHeader
                  title="Base location and service reach"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setMapOpen((prev) => !prev)}
                      icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                    >
                      {mapOpen
                        ? "Hide map"
                        : basePin
                          ? "Show on map"
                          : "Pick on map"}
                    </Button>
                  }
                />

                {locationError && (
                  <InlineAlert tone="danger">{locationError}</InlineAlert>
                )}

                {mapOpen && (
                  <DynamicMapPicker
                    mode="pick"
                    areas={areas}
                    value={basePin}
                    onChange={(nextPin) => {
                      setBasePin(nextPin);
                      if (!nextPin) {
                        setCoveragePreview(null);
                      }
                    }}
                    coverageCircles={coverageCircles}
                  />
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <label
                      htmlFor="pro-travel-minutes"
                      className="font-medium text-[var(--text)]"
                    >
                      Travel time from base
                    </label>
                    <span className="font-semibold tabular-nums text-[var(--primary)]">
                      {travelMinutes} min
                    </span>
                  </div>
                  <input
                    id="pro-travel-minutes"
                    type="range"
                    min={5}
                    max={90}
                    step={5}
                    value={travelMinutes}
                    onChange={(e) => setTravelMinutes(Number(e.target.value))}
                    className="w-full accent-[var(--primary)]"
                  />
                  <div className="flex justify-between text-xs tabular-nums text-[var(--text-muted)]">
                    <span>5 min</span>
                    <span>30 min</span>
                    <span>60 min</span>
                    <span>90 min</span>
                  </div>
                </div>

                {previewLoading && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Updating covered areas...
                  </p>
                )}

                {activeCoverage && activeCoverage.covered.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[13px] font-medium text-[var(--text)]">
                      Covered areas ({activeCoverage.covered.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCoverage.covered.map((item) => (
                        <StatusChip
                          key={item.areaId}
                          status="Open"
                          label={`${formatAreaDisplayName(item.name)}, ${item.minutes} min`}
                        />
                      ))}
                    </div>
                    {activeCoverage.truncated && (
                      <p className="text-xs text-[var(--text-muted)]">
                        Limited to the 12 nearest areas.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[13px] text-[var(--text-muted)]">
                    {basePin
                      ? "Saving updates your base pin and replaces covered areas."
                      : "Open the map to place your base pin."}
                  </span>
                  <Button
                    size="sm"
                    loading={savingLocation}
                    disabled={!basePin || savingLocation}
                    onClick={() => void handleSaveBaseLocation()}
                  >
                    {savingLocation ? "Saving..." : "Save location"}
                  </Button>
                </div>
              </Card>

              <Card className="space-y-4">
                <CardHeader title="Security" />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-[var(--text)]">
                      Password
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Update your account password.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPasswordModalOpen(true)}
                    icon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Change password
                  </Button>
                </div>
              </Card>
            </aside>

            {/* Right column (7/12): Full professional details edit form */}
            <div className="space-y-6 xl:col-span-7">
              <Card className="space-y-4">
                <CardHeader title="Edit professional details" />

                {errorMessage && (
                  <InlineAlert tone="danger">{errorMessage}</InlineAlert>
                )}

                <form
                  onSubmit={(e) => void handleSave(e)}
                  className="space-y-5"
                >
                  <div className="space-y-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--bg)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[var(--text)]">
                          Marketplace profile photo
                        </p>
                      </div>
                      {avatarUrl.trim() && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setAvatarUrl("")}
                          icon={
                            <RotateCcw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          }
                        >
                          Use default photo
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]">
                        <Camera
                          className="h-4 w-4 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <span>Upload photo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handlePhotoUpload(e)}
                          className="sr-only"
                        />
                      </label>

                      <div className="min-w-0 flex-1">
                        <label htmlFor="pro-avatar-url" className="sr-only">
                          Or paste photo URL
                        </label>
                        <Input
                          id="pro-avatar-url"
                          type="url"
                          value={avatarUrl.startsWith("data:") ? "" : avatarUrl}
                          onChange={(e) => setAvatarUrl(e.target.value)}
                          placeholder={
                            avatarUrl.startsWith("data:")
                              ? "Custom uploaded photo active"
                              : "Or paste an https:// image URL"
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <FormField
                    label="Professional bio"
                    required
                    rightSlot={
                      <span
                        className={`text-xs tabular-nums ${
                          bio.trim().length < 30
                            ? "font-medium text-[var(--warning)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {bio.trim().length} / 1000
                      </span>
                    }
                  >
                    {({ id, describedBy }) => (
                      <Textarea
                        id={id}
                        aria-describedby={describedBy}
                        rows={4}
                        required
                        minLength={30}
                        maxLength={1000}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Describe your trade skills, tools, and experience serving customers in Lahore"
                      />
                    )}
                  </FormField>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Years of experience" required>
                      {({ id, describedBy }) => (
                        <Input
                          id={id}
                          aria-describedby={describedBy}
                          type="number"
                          required
                          min={0}
                          max={60}
                          value={yearsExperience}
                          onChange={(e) => setYearsExperience(e.target.value)}
                        />
                      )}
                    </FormField>

                    <FormField label="Availability" required>
                      {({ id, describedBy }) => (
                        <Select
                          id={id}
                          aria-describedby={describedBy}
                          value={availability}
                          onChange={(e) =>
                            setAvailability(
                              e.target.value as ProfessionalAvailability
                            )
                          }
                        >
                          <option value="available">Available</option>
                          <option value="busy">Busy</option>
                          <option value="offline">Offline</option>
                        </Select>
                      )}
                    </FormField>
                  </div>

                  <FormField
                    label={t("gender.label")}
                    required
                    error={genderError ?? undefined}
                  >
                    {({ id, describedBy }) => (
                      <Select
                        id={id}
                        aria-describedby={describedBy}
                        required
                        value={gender}
                        onChange={(e) => {
                          setGender(e.target.value as GenderValue | "");
                          if (genderError) setGenderError(null);
                        }}
                      >
                        <option value="">{t("gender.placeholder")}</option>
                        {GENDER_VALUES.map((val) => (
                          <option key={val} value={val}>
                            {t(getGenderTranslationKey(val))}
                          </option>
                        ))}
                      </Select>
                    )}
                  </FormField>

                  <FormField
                    label="Mobile phone"
                    required
                    error={phoneError ?? undefined}
                  >
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={11}
                        value={phone}
                        onChange={(e) => {
                          setPhone(sanitizePakistaniPhoneInput(e.target.value));
                          if (phoneError) setPhoneError(null);
                        }}
                        placeholder="03001234567"
                      />
                    )}
                  </FormField>

                  <FormField
                    label={t("profileGate.addressLabel")}
                    required
                    error={addressError ?? undefined}
                  >
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        type="text"
                        autoComplete="street-address"
                        required
                        maxLength={500}
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          if (addressError) setAddressError(null);
                        }}
                        placeholder={t("profileGate.addressPlaceholder")}
                      />
                    )}
                  </FormField>

                  <fieldset className="space-y-2">
                    <div className="flex items-center justify-between">
                      <legend className="text-sm font-medium text-[var(--text)]">
                        Trade categories{" "}
                        <span
                          className="text-[var(--danger)]"
                          aria-hidden="true"
                        >
                          *
                        </span>
                      </legend>
                      <span className="text-xs font-medium tabular-nums text-[var(--primary)]">
                        {selectedCategoryIds.length} / 5 selected
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat) => {
                        const selected = selectedCategoryIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleCategory(cat.id)}
                            aria-pressed={selected}
                            className={`inline-flex min-h-[40px] sm:min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                              selected
                                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
                            }`}
                          >
                            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{cat.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <StickyFormBar>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving}
                      onClick={handleCancelEdit}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" loading={saving}>
                      {saving ? "Saving..." : "Save profile"}
                    </Button>
                  </StickyFormBar>
                </form>
              </Card>
            </div>
          </div>
        </div>
      )}

      <ChangePasswordModal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        userEmail={initialProfile.email}
      />
    </div>
  );
}
