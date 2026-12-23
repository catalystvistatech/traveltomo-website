"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  Field,
  NO_CONNECTION,
  Notice,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  clearAllDrafts,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import "../(dashboard)/merchant-ui.css";

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error: errorParam } = use(searchParams);
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});
  const formRef = useRef<HTMLFormElement>(null);
  const verifyHeadingRef = useRef<HTMLHeadingElement>(null);
  // The OAuth callback redirects back here with ?error=… when the sign-in
  // can't be completed. Read it once on first render so the failure is
  // visible instead of silently showing an empty form again.
  const [error, setError] = useState<string | null>(() => {
    if (!errorParam) return null;
    return errorParam === "auth_callback_failed"
      ? "We could not sign you in. Please try again."
      : "You are not signed in yet. Please try again.";
  });
  const [loading, setLoading] = useState(false);

  // Dedicated "needs to verify email" state so users aren't staring at
  // a cryptic red banner with no way forward.
  const [needsVerify, setNeedsVerify] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">(
    "idle",
  );

  // Goes to the first empty field.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [missing]);

  useEffect(() => {
    if (needsVerify) verifyHeadingRef.current?.focus();
  }, [needsVerify]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    const empty: typeof missing = {};
    if (!email) empty.email = "Please type your email.";
    if (!password) empty.password = "Please type your password.";
    setMissing(empty);
    if (empty.email || empty.password) return;
    setLoading(true);

    const supabase = createClient();
    const { error } = await tryAction(() => supabase.auth.signInWithPassword({ email, password }));

    if (error) {
      if (isEmailNotConfirmedError(error)) {
        setPendingEmail(email);
        setNeedsVerify(true);
        setLoading(false);
        return;
      }

      // Supabase now returns `invalid_credentials` for unconfirmed
      // accounts too (to prevent email enumeration), so we can't
      // always tell "wrong password" from "needs to confirm". Surface
      // both possibilities rather than leaving the user stuck.
      setError(
        isInvalidCredentialsError(error)
          ? "Wrong email or password. If you just opened your account, tap “Type my 6 numbers” below."
          : explain(error),
      );
      setLoading(false);
      return;
    }

    clearAllDrafts();
    router.push("/admin");
    router.refresh();
  }

  async function handleOAuth(provider: "google" | "apple") {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/admin/auth/callback?next=/admin`,
      },
    });
    // On success the browser is redirected to the provider, so we only
    // reach here when starting the flow failed.
    if (error) {
      setError(explain(error));
      setLoading(false);
      return;
    }
    clearAllDrafts();
  }

  async function handleResend() {
    if (!pendingEmail) return;
    setError(null);
    setResendState("sending");

    const supabase = createClient();
    const { error } = await tryAction(() => supabase.auth.resend({ type: "signup", email: pendingEmail }));

    if (error) {
      setError(explain(error));
      setResendState("idle");
      return;
    }

    setResendState("sent");
  }

  if (needsVerify) {
    const verifyHref = `/admin/verify?email=${encodeURIComponent(pendingEmail)}`;
    return (
      <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
        <main className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <h1
              ref={verifyHeadingRef}
              tabIndex={-1}
              className="text-3xl leading-tight font-bold text-white outline-none"
            >
              One more step
            </h1>
            <p className="text-base break-words text-zinc-300">
              We sent 6 numbers to <strong className="text-white">{pendingEmail}</strong>. Type them to
              finish opening your account.
            </p>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <div role="status">
            {resendState === "sent" && (
              <Notice tone="success" title="We sent a new code.">
                <p>Look in your email. Not there? Look in your Spam folder.</p>
              </Notice>
            )}
          </div>
          <div className="space-y-3">
            <PrimaryLink href={verifyHref}>Type my 6 numbers</PrimaryLink>
            <SecondaryButton onClick={handleResend} pending={resendState === "sending"} pendingLabel="Sending…">
              Send a new code
            </SecondaryButton>
            <SecondaryButton
              onClick={() => {
                setNeedsVerify(false);
                setResendState("idle");
                setError(null);
              }}
            >
              Use a different email
            </SecondaryButton>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
      <main className="w-full max-w-md space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl leading-tight font-bold text-white">Sign in</h1>
          <p className="text-base text-zinc-300">Welcome back to TravelTomo.</p>
        </div>

        <form ref={formRef} noValidate onSubmit={handleLogin} className="space-y-5">
          <Field label="Email" error={missing.email}>
            {(props) => (
              <Input
                {...props}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="bg-zinc-800 text-white"
              />
            )}
          </Field>
          <div className="space-y-1">
            <Field label="Password" error={missing.password}>
              {(props) => (
                <div className="flex gap-2">
                  <Input
                    {...props}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="flex-1 bg-zinc-800 text-white"
                  />
                  <SecondaryButton
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="min-h-12 w-auto shrink-0 px-4 py-2"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </SecondaryButton>
                </div>
              )}
            </Field>
            <Link
              href="/admin/forgot-password"
              className="inline-flex min-h-12 items-center text-base text-zinc-200 underline underline-offset-4 hover:text-white"
            >
              Forgot your password?
            </Link>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <PrimaryButton type="submit" pending={loading}>
            Sign in
          </PrimaryButton>
        </form>

        <div className="space-y-3">
          <SecondaryButton disabled={loading} onClick={() => handleOAuth("google")}>
            <GoogleIcon />
            Continue with Google
          </SecondaryButton>
          <SecondaryButton disabled={loading} onClick={() => handleOAuth("apple")}>
            <AppleIcon />
            Continue with Apple
          </SecondaryButton>
        </div>

        <div className="space-y-3 border-t border-zinc-700 pt-6">
          <SecondaryLink href="/admin/register">New here? Open a shop account</SecondaryLink>
          {/* Always shown: Supabase reports unconfirmed accounts as
              `invalid_credentials` now, so this link is the only reliable way
              for an owner who registered but never opened the email to finish. */}
          <p className="text-center text-base text-zinc-300">
            Did we send you 6 numbers?{" "}
            <Link
              href={
                email
                  ? `/admin/verify?email=${encodeURIComponent(email)}`
                  : "/admin/verify"
              }
              className="inline-flex min-h-12 items-center text-white underline underline-offset-4"
            >
              Type my 6 numbers
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 35 24 35c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20c11 0 20-8 20-20 0-1.3-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.2C29.2 35 26.7 36 24 36c-5.3 0-9.7-2.6-11.3-6.9l-6.5 5C9.6 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.6l6.3 5.2C41.8 35.7 44 30.3 44 24c0-1.3-.1-2.3-.4-3.5z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 384 512" fill="currentColor" aria-hidden="true">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C73.3 141.2 24 184.5 24 273.5c0 26.3 4.8 53.5 14.4 81.5 12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-92.2zM262.6 89.5c25.5-30.3 23.2-57.9 22.5-67.8-22.6 1.3-48.7 15.4-63.6 32.8-16.4 18.8-26 41.9-23.9 67.3 24.4 1.9 46.7-10.5 65-32.3z" />
    </svg>
  );
}

/** Puts a sign-in error in plain words. */
function explain(error: string | { name?: string; code?: string; message: string }): string {
  if (typeof error === "string") return error;
  if (error.name === "AuthRetryableFetchError") return NO_CONNECTION;
  if (error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
    return "Too many tries. Please wait a few minutes, then try again.";
  }
  if (error.code === "user_banned") return "This account is not active. Please ask us for help.";
  console.error("sign-in failed", error.message);
  return "Something went wrong. Please try again.";
}

// Supabase reports unconfirmed email differently depending on version:
// - `error.code === "email_not_confirmed"` (newer supabase-js)
// - `error.message` containing "Email not confirmed" (older versions)
// Accept either so the branch is version-robust.
function isEmailNotConfirmedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown };
  if (typeof err.code === "string" && err.code === "email_not_confirmed") {
    return true;
  }
  if (
    typeof err.message === "string" &&
    err.message.toLowerCase().includes("email not confirmed")
  ) {
    return true;
  }
  return false;
}

// Recent Supabase builds collapse "wrong password" and "account not
// confirmed" into a single `invalid_credentials` error to prevent
// email enumeration, so we can't reliably differentiate them from the
// server response. Detect the generic case and hint at both causes.
function isInvalidCredentialsError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown };
  if (typeof err.code === "string" && err.code === "invalid_credentials") {
    return true;
  }
  if (
    typeof err.message === "string" &&
    err.message.toLowerCase().includes("invalid login credentials")
  ) {
    return true;
  }
  return false;
}
