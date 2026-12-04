"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useCustomerViewer } from "@/components/shell/shell-context";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  getMissingCustomerFieldTranslationKey,
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
} from "@/utils/customer-profile";

export const COMPLETE_PROFILE_HREF = "/dashboard/profile?complete=1";

export function useCustomerProfileGate() {
  const router = useRouter();
  const { customerProfile } = useCustomerViewer();
  const { toast } = useToast();
  const { t } = useLanguage();

  const isComplete = isCustomerProfileComplete(customerProfile);
  const missingFields = getMissingCustomerProfileFields(customerProfile);
  const missingFieldsText = missingFields
    .map((field) => t(getMissingCustomerFieldTranslationKey(field)))
    .join(", ");

  const requireCompleteProfile = useCallback((): boolean => {
    if (isCustomerProfileComplete(customerProfile)) {
      return true;
    }

    const fields = getMissingCustomerProfileFields(customerProfile)
      .map((field) => t(getMissingCustomerFieldTranslationKey(field)))
      .join(", ");

    toast({
      title: t("profileGate.toastTitle"),
      description: t("profileGate.toastDesc").replace("{fields}", fields),
      tone: "error",
    });
    router.push(COMPLETE_PROFILE_HREF);
    return false;
  }, [customerProfile, router, t, toast]);

  const navigateToPostJob = useCallback(() => {
    if (!requireCompleteProfile()) return;
    router.push("/dashboard/jobs/new");
  }, [requireCompleteProfile, router]);

  return {
    isComplete,
    missingFields,
    missingFieldsText,
    requireCompleteProfile,
    navigateToPostJob,
  };
}
