"use client";

import { ShieldAlert } from "lucide-react";
import {
  getMissingCustomerFieldTranslationKey,
  type MissingCustomerProfileField,
} from "@/utils/customer-profile";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export function CustomerProfileGateCard({
  missingFields,
}: {
  missingFields: MissingCustomerProfileField[];
}) {
  const { t } = useLanguage();
  const formattedFields = missingFields
    .map((f) => t(getMissingCustomerFieldTranslationKey(f)))
    .join(", ");

  return (
    <Card>
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6 text-[var(--warning)]" />}
        title={t("profileGate.blockedTitle")}
        description={t("profileGate.blockedDesc", {
          fields: formattedFields,
        })}
        action={
          <ButtonLink href="/dashboard/profile?complete=1">
            {t("profileGate.cta")}
          </ButtonLink>
        }
      />
    </Card>
  );
}
