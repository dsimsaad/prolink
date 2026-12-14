"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Brand } from "./brand";
import { AuthVisualPanel } from "./auth-visual-panel";
import { RevealText } from "@/components/motion";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { Select } from "@/components/ui/form-controls";
import {
  syncStoredLanguageClient,
  useLanguage,
} from "@/lib/i18n/LanguageContext";
import {
  hasSupabaseAuthCookieClient,
  writeModeCookie,
} from "@/lib/preferences/cookies";
import {
  GENDER_VALUES,
  getGenderTranslationKey,
  normalizeGender,
  type GenderValue,
} from "@/utils/gender";
import { createClient } from "@/utils/supabase/client";
import {
  getSignInDestination,
  hasExplicitSignInDestination,
} from "@/utils/auth-destination";
import {
  clearOAuthDestination,
  rememberOAuthDestination,
} from "@/utils/oauth-navigation";
import { resolvePostLoginAction } from "@/app/sign-in/actions";
import { markForceHomeScrollTop } from "@/lib/navigation/home-scroll";

function GoogleIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="var(--social-google-1)"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.66-5.17 3.66-9.12z"
      />
      <path
        fill="var(--social-google-2)"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.13C3.27 21.44 7.33 24 12 24z"
      />
      <path
        fill="var(--social-google-3)"
        d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.13z"
      />
      <path
        fill="var(--social-google-4)"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.27 2.56 1.25 6.58l4.03 3.13c.95-2.83 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function SignInForm({
  defaultMode = "signin",
}: {
  defaultMode?: "signin" | "signup" | "forgot";
} = {}) {
  const searchParams = useSearchParams();
  const { lang, t } = useLanguage();

  const queryMode = searchParams.get("mode");
  const hasRoleParam = searchParams.get("role") === "professional";
  const initialMode: "signin" | "signup" | "forgot" =
    queryMode === "signup" || hasRoleParam || defaultMode === "signup"
      ? "signup"
      : queryMode === "forgot" || queryMode === "reset" || defaultMode === "forgot"
        ? "forgot"
        : "signin";

  const queryError =
    searchParams.get("error") ||
    (searchParams.get("reason") === "session_expired"
      ? t("auth.sessionExpired")
      : "");

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">(initialMode);
  const [spinCount, setSpinCount] = useState(1);
  const [gender, setGender] = useState<GenderValue | "">("");
  const [genderError, setGenderError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [isSuccessMessage, setIsSuccessMessage] = useState(false);
  const [loading, setLoading] = useState(false);

  const displayMessage = message || queryError;
  const rawNext = searchParams.get("next");
  const rawRole = searchParams.get("role");
  const hasExplicitDest = hasExplicitSignInDestination(rawNext, rawRole);
  const safeNext = getSignInDestination(rawNext, rawRole);

  useEffect(() => {
    if (queryError || defaultMode === "forgot") return;
    if (!hasSupabaseAuthCookieClient()) return;

    let cancelled = false;
    const supabase = createClient();
    void supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (cancelled || !user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, is_suspended, suspended_reason")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;

      if (profile?.is_suspended) {
        await supabase.auth.signOut();
        const msg = profile.suspended_reason
          ? `Your account has been suspended: ${profile.suspended_reason}`
          : "Your account has been suspended.";
        setMessage(msg);
        setIsSuccessMessage(false);
        return;
      }

      const check = await resolvePostLoginAction(rawNext, rawRole);
      if (cancelled) return;
      if (check.status === "suspended") {
        await supabase.auth.signOut();
        setMessage(check.message);
        setIsSuccessMessage(false);
        return;
      }
      if (check.preferredLanguage) {
        syncStoredLanguageClient(check.preferredLanguage);
      }
      if (check.preferredMode) {
        writeModeCookie(check.preferredMode);
      }
      window.location.replace(check.destination);
    });

    return () => {
      cancelled = true;
    };
  }, [queryError, defaultMode, rawNext, rawRole]);

  async function handleGoogleSignIn() {
    setSpinCount((prev) => prev + 1);
    try {
      setMessage("");
      setIsSuccessMessage(false);
      setLoading(true);
      const supabase = createClient();
      if (hasExplicitDest) {
        document.cookie = `prolink_oauth_next=${encodeURIComponent(safeNext)}; path=/; max-age=900; SameSite=Lax`;
        rememberOAuthDestination(safeNext);
      } else {
        clearOAuthDestination();
        document.cookie = "prolink_oauth_next=; path=/; max-age=0";
      }

      const callbackUrl = `${window.location.origin}/auth/callback`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl,
        },
      });
      if (error) {
        clearOAuthDestination();
        document.cookie = "prolink_oauth_next=; path=/; max-age=0";
        setMessage(error.message);
      }
    } catch (err) {
      clearOAuthDestination();
      document.cookie = "prolink_oauth_next=; path=/; max-age=0";
      setMessage(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during Google sign-in.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSpinCount((prev) => prev + 1);
    try {
      setMessage("");
      setIsSuccessMessage(false);
      setLoading(true);
      const formData = new FormData(event.currentTarget);
      const email = (formData.get("email") as string)?.trim();
      const password = formData.get("password") as string;

      const supabase = createClient();

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          setMessage(error.message);
        } else {
          const check = await resolvePostLoginAction(rawNext, rawRole);
          if (check.status === "suspended") {
            await supabase.auth.signOut();
            setMessage(check.message);
          } else {
            if (check.preferredLanguage) {
              syncStoredLanguageClient(check.preferredLanguage);
            }
            if (check.preferredMode) {
              writeModeCookie(check.preferredMode);
            }
            window.location.replace(check.destination);
          }
        }
      } else if (mode === "signup") {
        const fullName = (formData.get("fullName") as string)?.trim() || "";
        const validGender = normalizeGender(gender);
        if (!validGender) {
          setGenderError(t("gender.requiredError"));
          setLoading(false);
          return;
        }
        setGenderError("");

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              gender: validGender,
              preferred_language: lang,
            },
          },
        });

        if (error) {
          setMessage(error.message);
        } else if (data.session) {
          if (data.user) {
            await supabase
              .from("profiles")
              .update({ gender: validGender })
              .eq("id", data.user.id);
            await supabase
              .from("profiles")
              .update({ preferred_language: lang })
              .eq("id", data.user.id);
          }
          const check = await resolvePostLoginAction(rawNext, rawRole);
          if (check.status === "suspended") {
            await supabase.auth.signOut();
            setMessage(check.message);
          } else {
            if (check.preferredLanguage) {
              syncStoredLanguageClient(check.preferredLanguage);
            }
            if (check.preferredMode) {
              writeModeCookie(check.preferredMode);
            }
            window.location.replace(check.destination);
          }
        } else if (data.user) {
          setIsSuccessMessage(true);
          setMessage(
            "Account created! Please check your email inbox to confirm your email address before signing in.",
          );
        }
      } else if (mode === "forgot") {
        const callbackUrl = `${window.location.origin}/auth/callback?next=/dashboard/profile`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: callbackUrl,
        });

        if (error) {
          setMessage(error.message);
        } else {
          setIsSuccessMessage(true);
          setMessage(
            "If an account exists for that email, a password reset link has been sent. Please check your inbox.",
          );
        }
      }
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : `Failed to ${
              mode === "signin"
                ? "sign in"
                : mode === "signup"
                  ? "sign up"
                  : "reset password"
            }. Please try again.`,
      );
    } finally {
      setLoading(false);
    }
  }

  function handleModeChange(newMode: "signin" | "signup" | "forgot") {
    setSpinCount((prev) => prev + 1);
    setMode(newMode);
    setMessage("");
    setIsSuccessMessage(false);
    const targetUrl =
      newMode === "signin"
        ? "/sign-in"
        : newMode === "signup"
          ? "/sign-up"
          : "/forgot-password";
    window.history.pushState(null, "", targetUrl);
  }

  return (
    <div className="prolink-auth-page">
      <main className="prolink-auth-main">
        {/* Top Header: ProLink logo on start, LanguageToggle + Back to home on end */}
        <header className="prolink-auth-header">
          <Brand priority onClick={markForceHomeScrollTop} />
          <div className="flex items-center gap-3">
            <LanguageToggle size="compact" />
            <Link
              href="/"
              scroll={true}
              onClick={markForceHomeScrollTop}
              className="prolink-auth-back-link"
            >
              <span>{t("common.backToHome")}</span>
              <span aria-hidden="true" className="arrow rtl-flip inline-block">→</span>
            </Link>
          </div>
        </header>

        {/* Center Content / Form Area */}
        <div key={mode} className="prolink-auth-content auth-form-enter">
          <div className="prolink-auth-intro">
            <div className="mb-3 flex items-center gap-1.5" aria-hidden="true">
              <span className="h-1 w-8 rounded-full bg-[var(--brand)]" />
              <span className="h-1 w-4 rounded-full bg-[var(--secondary)]" />
              <span className="h-1 w-1.5 rounded-full bg-[var(--accent)]" />
            </div>
            {mode === "signin" && (
              <RevealText
                as="h1"
                mode="words"
                trigger="intro"
                className="prolink-auth-title"
              >
                {t("auth.signInTitle")}
              </RevealText>
            )}
            {mode === "signup" && (
              <RevealText
                as="h1"
                mode="words"
                trigger="intro"
                className="prolink-auth-title"
              >
                {t("auth.signUpTitle")}
              </RevealText>
            )}
            {mode === "forgot" && (
              <RevealText
                as="h1"
                mode="words"
                trigger="intro"
                className="prolink-auth-title"
              >
                {t("auth.forgotTitle")}
              </RevealText>
            )}
          </div>

          {/* Social Sign-in (Google) - for signin & signup */}
          {mode !== "forgot" && (
            <>
              <button
                type="button"
                className="prolink-google-btn"
                onClick={handleGoogleSignIn}
                disabled={loading}
                aria-label={
                  mode === "signin"
                    ? t("auth.continueWithGoogle")
                    : t("auth.signUpWithGoogle")
                }
              >
                <GoogleIcon className="prolink-google-icon" />
                <span>
                  {loading
                    ? t("auth.connecting")
                    : mode === "signin"
                      ? t("auth.continueWithGoogle")
                      : t("auth.signUpWithGoogle")}
                </span>
              </button>

              <div className="prolink-auth-divider">
                <span>{t("auth.orWithEmail")}</span>
              </div>
            </>
          )}

          {/* Form */}
          <form onSubmit={submit} className="prolink-auth-form">
            {mode === "signup" && (
              <>
                <div className="prolink-form-field">
                  <label htmlFor="fullName">{t("auth.fullName")}</label>
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    placeholder={t("auth.fullNamePlaceholder")}
                    required
                  />
                </div>

                <div className="prolink-form-field">
                  <label htmlFor="signupGender">
                    {t("gender.label")}{" "}
                    <span className="text-[var(--danger)]" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <Select
                    id="signupGender"
                    name="gender"
                    required
                    value={gender}
                    hasError={Boolean(genderError)}
                    onChange={(e) => {
                      setGender(e.target.value as GenderValue | "");
                      if (genderError) setGenderError("");
                    }}
                    disabled={loading}
                  >
                    <option value="">{t("gender.placeholder")}</option>
                    {GENDER_VALUES.map((val) => (
                      <option key={val} value={val}>
                        {t(getGenderTranslationKey(val))}
                      </option>
                    ))}
                  </Select>
                  {genderError && (
                    <p role="alert" className="prolink-field-error">
                      {genderError}
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="prolink-form-field">
              <label htmlFor="email">{t("auth.emailAddress")}</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={t("auth.emailPlaceholder")}
                required
              />
            </div>

            {mode !== "forgot" && (
              <div className="prolink-form-field">
                <label htmlFor="password">{t("auth.password")}</label>
                <div className="prolink-password-wrapper">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                    placeholder={
                      mode === "signin"
                        ? t("auth.passwordPlaceholder")
                        : t("auth.createPasswordPlaceholder")
                    }
                    minLength={6}
                    required
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? t("auth.hidePassword")
                        : t("auth.showPassword")
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(!showPassword)}
                    className="prolink-password-toggle"
                  >
                    {showPassword ? t("common.hide") : t("common.show")}
                  </button>
                </div>
              </div>
            )}

            {mode === "signin" && (
              <div className="prolink-form-options">
                <label className="prolink-remember-checkbox">
                  <input type="checkbox" name="remember" defaultChecked />
                  <span>{t("auth.rememberMe")}</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleModeChange("forgot")}
                  className="prolink-forgot-link"
                >
                  {t("auth.forgotPassword")}
                </button>
              </div>
            )}

            {/* Pill Submit Button */}
            <button
              className="prolink-submit-btn"
              type="submit"
              disabled={loading}
            >
              <span>
                {loading
                  ? t("common.processing")
                  : mode === "signin"
                    ? t("auth.signInButton")
                    : mode === "signup"
                      ? t("auth.createAccountButton")
                      : t("auth.sendResetLink")}
              </span>
              <span aria-hidden="true" className="arrow rtl-flip inline-block">→</span>
            </button>
          </form>

          {/* Switch Mode Links */}
          <div className="prolink-auth-switch">
            {mode === "signin" && (
              <>
                {t("auth.noAccount")}{" "}
                <button
                  type="button"
                  onClick={() => handleModeChange("signup")}
                  className="prolink-switch-link"
                >
                  {t("nav.signUp")}
                </button>
              </>
            )}
            {mode === "signup" && (
              <>
                {t("auth.haveAccount")}{" "}
                <button
                  type="button"
                  onClick={() => handleModeChange("signin")}
                  className="prolink-switch-link"
                >
                  {t("nav.signIn")}
                </button>
              </>
            )}
            {mode === "forgot" && (
              <>
                {t("auth.rememberPassword")}{" "}
                <button
                  type="button"
                  onClick={() => handleModeChange("signin")}
                  className="prolink-switch-link"
                >
                  {t("nav.signIn")}
                </button>
              </>
            )}
          </div>

          {/* Status Message */}
          {displayMessage && (
            <div
              id="auth-status"
              role="status"
              aria-live="polite"
              className={`prolink-auth-alert ${
                isSuccessMessage ? "is-success" : "is-error"
              }`}
            >
              {displayMessage}
            </div>
          )}
        </div>
      </main>

      {/* Right Side Visual Panel */}
      <AuthVisualPanel spinCount={spinCount} isLoading={loading} />
    </div>
  );
}
