"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  Field,
  NO_CONNECTION,
  Notice,
  PleaseWait,
  PrimaryButton,
  SecondaryButton,
  clearAllDrafts,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import "../(dashboard)/merchant-ui.css";

const EMAIL = /^\S+@\S+\.\S+$/;

type Problems = { email?: string; code?: string; form?: string };

export default function VerifyPage() {
  return (
    <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
      <main className="w-full max-w-md">
        <Suspense fallback={<PleaseWait />}>
          <VerifyForm />
        </Suspense>
      </main>
    </div>
  );
}

function VerifyForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkEmail = searchParams.get("email") ?? "";
  // A mistyped email in the link can be corrected here.
  const initialEmail = EMAIL.test(linkEmail) ? linkEmail : "";

  const [email, setEmail] = useState(linkEmail);
  const [token, setToken] = useState("");
  const [problems, setProblems] = useState<Problems>({});
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");
  const [loading, setLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // This page follows sign-up without a full page load, so say where we are.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);

  const emailProblem = EMAIL.test(email) ? undefined : "Please type the email you used for your account.";

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const missing: Problems = {};
    if (emailProblem) missing.email = emailProblem;
    if (!/^\d{6}$/.test(token)) missing.code = "Please type all 6 numbers from the email.";
    setProblems(missing);
    if (Object.keys(missing).length > 0) return;

    setLoading(true);
    const supabase = createClient();
    // `type: "signup"` matches the Supabase auth email-confirmation
    // template so the user ends up with an authenticated session on
    // success. The dashboard middleware will then route them based
    // on their role / merchant_request_status.
    const { error } = await tryAction(() => supabase.auth.verifyOtp({ email, token, type: "signup" }));

    if (error) {
      setProblems(
        isCodeError(error)
          ? { code: "These numbers are wrong or too old. Check the newest email, or tap “Send a new code”." }
          : { form: explain(error) }
      );
      setLoading(false);
      return;
    }

    clearAllDrafts();
    router.push("/admin");
    router.refresh();
  }

  async function handleResend() {
    if (emailProblem) {
      setProblems({ email: emailProblem });
      return;
    }
    setProblems({});
    setResendState("sending");

    const supabase = createClient();
    const { error } = await tryAction(() => supabase.auth.resend({ type: "signup", email }));

    if (error) {
      setProblems({ form: explain(error) });
      setResendState("idle");
      return;
    }

    setToken("");
    setResendState("sent");
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl leading-tight font-bold break-words text-white outline-none sm:text-3xl"
        >
          Type the 6 numbers we sent to {initialEmail || "your email"}
        </h1>
        <p className="text-base text-zinc-300">Not there? Look in your Spam folder.</p>
      </div>

      <form ref={formRef} noValidate onSubmit={handleVerify} className="space-y-5">
        {!initialEmail && (
          <Field label="Your email" error={problems.email}>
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
        )}
        <Field label="The 6 numbers" error={problems.code}>
          {(props) => (
            <Input
              {...props}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={token}
              // No maxLength: it would cut a pasted "123 456" short.
              onChange={(e) => setToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="min-h-16 bg-zinc-800 text-center text-3xl tracking-[0.3em] text-white"
            />
          )}
        </Field>

        {problems.form && <Notice tone="error">{problems.form}</Notice>}
        <div role="status">
          {resendState === "sent" && (
            <Notice tone="success" title="We sent a new code.">
              <p>Use the numbers in the newest email.</p>
            </Notice>
          )}
        </div>

        <div className="space-y-3">
          <PrimaryButton type="submit" pending={loading}>
            Next
          </PrimaryButton>
          <SecondaryButton
            onClick={handleResend}
            pending={resendState === "sending"}
            pendingLabel="Sending…"
            disabled={loading}
          >
            Send a new code
          </SecondaryButton>
        </div>
      </form>

      <div className="flex flex-col items-center border-t border-zinc-700 pt-4 text-base">
        <Link
          href="/admin/register"
          className="inline-flex min-h-12 items-center text-center text-zinc-300 underline underline-offset-4 hover:text-white"
        >
          Wrong email? Start again
        </Link>
        <Link
          href="/admin/login"
          className="inline-flex min-h-12 items-center text-center text-zinc-300 underline underline-offset-4 hover:text-white"
        >
          Go to sign in
        </Link>
      </div>
    </div>
  );
}

type AuthProblem = string | { name?: string; code?: string; message: string };

function isCodeError(error: AuthProblem): boolean {
  if (typeof error === "string") return false;
  return error.code === "otp_expired" || /token|otp/i.test(error.message);
}

function explain(error: AuthProblem): string {
  if (typeof error === "string") return error;
  if (error.name === "AuthRetryableFetchError") return NO_CONNECTION;
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "Please wait one minute, then try again.";
  }
  console.error("email check failed", error.message);
  return "Something went wrong. Please try again.";
}
