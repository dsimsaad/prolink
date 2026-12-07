"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FileText, MapPin, ShieldCheck } from "lucide-react";
import { Icon } from "./brand";
import { siteConfig } from "@/config/site";
import { createClient } from "@/utils/supabase/client";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  GENDER_VALUES,
  getGenderTranslationKey,
  normalizeGender,
  type GenderValue,
} from "@/utils/gender";

type AllowedRole = "customer" | "professional";

export function OnboardingForm({
  userFullName,
}: {
  userFullName?: string;
}) {
  const router = useRouter();
  const { t, pick } = useLanguage();
  const [selectedRole, setSelectedRole] = useState<AllowedRole>("customer");
  const [gender, setGender] = useState<GenderValue | "">("");
  const [genderError, setGenderError] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Guard: strictly customer or professional
    if (selectedRole !== "customer" && selectedRole !== "professional") {
      setMessage("Please choose a valid role to continue.");
      return;
    }

    const validGender = normalizeGender(gender);
    if (!validGender) {
      setGenderError(t("gender.requiredError"));
      return;
    }
    setGenderError("");

    try {
      setMessage("");
      setLoading(true);
      const supabase = createClient();

      const { error } = await supabase.rpc("complete_onboarding", {
        p_role: selectedRole,
      });

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from("profiles")
          .update({ gender: validGender })
          .eq("id", user.id);
        await supabase.auth.updateUser({ data: { gender: validGender } });
      }

      if (error && !error.message.includes("complete_onboarding")) {
        setMessage(error.message);
      } else {
        router.push("/");
        router.refresh();
      }
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "An error occurred while saving your profile. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="sign-in-page">
      <main className="auth-column">
        <div className="auth-top flex items-center justify-between gap-3">
          <Link href="/#how-it-works" className="text-link">
            {pick("Explore ProLink", "ProLink دریافت کریں")} <Icon name="arrow" />
          </Link>
          <LanguageToggle size="compact" />
        </div>
        <div className="auth-content">
          <h1>
            {pick(
              `Welcome${userFullName ? `, ${userFullName}` : ""}!`,
              `خوش آمدید${userFullName ? `، ${userFullName}` : ""}!`
            )}
          </h1>

          <form onSubmit={handleSubmit} style={{ marginTop: "24px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <label
                style={{
                  display: "block",
                  padding: "16px",
                  borderRadius: "10px",
                  border:
                    selectedRole === "customer"
                      ? "2px solid var(--brand)"
                      : "1px solid var(--border)",
                  backgroundColor:
                    selectedRole === "customer" ? "var(--tint)" : "white",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                  <input
                    type="radio"
                    name="role"
                    value="customer"
                    checked={selectedRole === "customer"}
                    onChange={() => setSelectedRole("customer")}
                    style={{
                      marginTop: "4px",
                      accentColor: "var(--brand)",
                    }}
                  />
                  <div>
                    <strong
                      style={{
                        display: "block",
                        fontSize: "15px",
                        color: "var(--ink)",
                      }}
                    >
                      {pick(
                        "Customer",
                        "صارف"
                      )}
                    </strong>
                  </div>
                </div>
              </label>

              <label
                style={{
                  display: "block",
                  padding: "16px",
                  borderRadius: "10px",
                  border:
                    selectedRole === "professional"
                      ? "2px solid var(--brand)"
                      : "1px solid var(--border)",
                  backgroundColor:
                    selectedRole === "professional" ? "var(--tint)" : "white",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                  <input
                    type="radio"
                    name="role"
                    value="professional"
                    checked={selectedRole === "professional"}
                    onChange={() => setSelectedRole("professional")}
                    style={{
                      marginTop: "4px",
                      accentColor: "var(--brand)",
                    }}
                  />
                  <div>
                    <strong
                      style={{
                        display: "block",
                        fontSize: "15px",
                        color: "var(--ink)",
                      }}
                    >
                      {pick(
                        "Service professional",
                        "پروفیشنل"
                      )}
                    </strong>
                  </div>
                </div>
              </label>
            </div>

            <div className="prolink-form-field" style={{ marginTop: "20px" }}>
              <label htmlFor="onboardingGender">
                {t("gender.label")}{" "}
                <span style={{ color: "var(--danger)" }} aria-hidden="true">
                  *
                </span>
              </label>
              <select
                id="onboardingGender"
                name="gender"
                required
                value={gender}
                onChange={(e) => {
                  setGender(e.target.value as GenderValue | "");
                  if (genderError) setGenderError("");
                }}
                disabled={loading}
                aria-invalid={Boolean(genderError)}
                className={genderError ? "has-error" : ""}
              >
                <option value="">{t("gender.placeholder")}</option>
                {GENDER_VALUES.map((val) => (
                  <option key={val} value={val}>
                    {t(getGenderTranslationKey(val))}
                  </option>
                ))}
              </select>
              {genderError && (
                <p role="alert" className="prolink-field-error">
                  {genderError}
                </p>
              )}
            </div>

            <button
              className="button submit-button"
              type="submit"
              disabled={loading}
              style={{ marginTop: "24px" }}
            >
              {loading
                ? pick("Completing Setup...", "سیٹ اپ مکمل ہو رہا ہے...")
                : pick("Confirm & Continue", "تصدیق کریں اور جاری رکھیں")}{" "}
              <Icon name="arrow" />
            </button>
          </form>

          <div
            id="auth-status"
            role="status"
            aria-live="polite"
            className={message ? "auth-message" : ""}
          >
            {message}
          </div>
        </div>
        <footer className="auth-footer">
          <ShieldCheck className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
          <span>{siteConfig.name} · {siteConfig.city} Pilot</span>
          <Link href="/">Back to home</Link>
        </footer>
      </main>

      <aside className="auth-visual" aria-label="Account setup benefits">
        <div className="auth-ambient-orb orb-primary" aria-hidden="true" />
        <div className="auth-ambient-orb orb-secondary" aria-hidden="true" />

        <div className="auth-welcome-stage">
          <div className="auth-welcome-layer is-active">
            <span className="auth-welcome-eyebrow">Account Setup</span>
            <h2 className="auth-welcome-heading">Choose Your Role on {siteConfig.name}</h2>
            <p className="auth-welcome-description">
              Select whether you want to post household repair requests or offer
              your skilled trade services to local residents in {siteConfig.city}.
            </p>
          </div>

          <div className="auth-photo-card">
            <Image
              src="/images/auth-craft.webp"
              alt="Hands-on trade repair work in progress"
              fill
              sizes="(min-width: 1024px) 420px, 320px"
              style={{ objectFit: "cover" }}
            />
          </div>

          <ul className="auth-benefits-list">
            <li className="auth-benefit-item">
              <span className="auth-benefit-icon">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Compare itemised offers before hiring</span>
            </li>
            <li className="auth-benefit-item">
              <span className="auth-benefit-icon">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Phone numbers stay private until acceptance</span>
            </li>
            <li className="auth-benefit-item">
              <span className="auth-benefit-icon">
                <MapPin className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Local service matching in {siteConfig.city}</span>
            </li>
          </ul>
        </div>

        <div className="auth-welcome-bottom">
          <span>{siteConfig.city} pilot · University semester project</span>
          <span>{siteConfig.name}</span>
        </div>
      </aside>
    </div>
  );
}
