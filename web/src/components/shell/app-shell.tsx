import type { ReactNode } from "react";
import type { ProfessionalState } from "@/utils/professional";
import type { GenderValue } from "@/utils/gender";
import type { CustomerCompletenessProfile } from "@/utils/customer-profile";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import { ToastProvider } from "@/components/ui/toast";
import { JobCelebrationProvider } from "@/components/ui/job-completed-popup";
import { XpStarProvider } from "@/components/ui/xp-star-popup";
import type { PortalId } from "@/components/shell/portal-config";
import { PortalViewerProvider } from "@/components/shell/shell-context";
import { AppShellFrame } from "@/components/shell/app-shell-frame";

export interface AppShellProps {
  portal: PortalId;
  userId: string;
  userName: string;
  userEmail: string;
  role: "user" | "admin";
  professionalState?: ProfessionalState;
  reviewNote?: string | null;
  initialGender?: GenderValue | null;
  initialCustomerProfile?: CustomerCompletenessProfile | null;
  initialAvailability?: ProfessionalAvailability;
  initialXp?: number;
  initialLevel?: number;
  initialUnreadNotifications?: number;
  initialOpenDisputes?: number;
  children: ReactNode;
}

export function AppShell({
  portal,
  userId,
  userName,
  userEmail,
  role,
  professionalState = "none",
  reviewNote = null,
  initialGender = null,
  initialCustomerProfile = null,
  initialAvailability = "available",
  initialXp = 0,
  initialLevel = 1,
  initialUnreadNotifications = 0,
  initialOpenDisputes = 0,
  children,
}: AppShellProps) {
  return (
    <ToastProvider>
      <JobCelebrationProvider>
        <XpStarProvider>
          <PortalViewerProvider
            portal={portal}
            userId={userId}
            initialName={userName}
            email={userEmail}
            role={role}
            professionalState={professionalState}
            reviewNote={reviewNote}
            initialGender={initialGender}
            initialCustomerProfile={initialCustomerProfile}
            initialAvailability={initialAvailability}
            initialXp={initialXp}
            initialLevel={initialLevel}
            initialUnreadNotifications={initialUnreadNotifications}
            initialOpenDisputes={initialOpenDisputes}
          >
            <AppShellFrame portal={portal}>{children}</AppShellFrame>
          </PortalViewerProvider>
        </XpStarProvider>
      </JobCelebrationProvider>
    </ToastProvider>
  );
}
