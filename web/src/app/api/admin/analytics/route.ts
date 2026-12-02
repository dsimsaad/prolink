import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  fetchAdminAnalyticsServer,
  parseAdminAnalyticsRange,
} from "@/lib/admin/analytics";

export async function GET(request: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_suspended")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.is_suspended || profile.role !== "admin") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const range = parseAdminAnalyticsRange(
      request.nextUrl.searchParams.get("range")
    );
    const analytics = await fetchAdminAnalyticsServer(supabase, range);

    return NextResponse.json(analytics, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to load platform analytics.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
