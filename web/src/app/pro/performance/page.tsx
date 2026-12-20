import { redirect } from "next/navigation";
import { LineChart } from "lucide-react";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalAnalytics } from "@/lib/pro/analytics";
import { PageHeader } from "@/components/shell/page-header";
import { DynamicProAnalyticsSection } from "@/components/analytics/dynamic-pro-analytics-section";

export default async function ProfessionalPerformancePage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/performance");
  }

  const analytics = await fetchProfessionalAnalytics(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance"
        titleKey="pro.performance.title"
        primaryAction={{
          label: "Market insights",
          labelKey: "pro.insights.title",
          href: "/pro/insights",
          icon: <LineChart className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <DynamicProAnalyticsSection data={analytics} variant="full" />
    </div>
  );
}
