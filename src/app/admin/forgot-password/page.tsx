"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  DoneScreen,
  Field,
  NO_CONNECTION,
  PrimaryButton,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import "../(dashboard)/merchant-ui.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (error) inputRef.current?.focus();
  }, [error]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Please type your email, like maria@gmail.com");
      return;
    }
    setLoading(true);

    const supabase = createClient();
    const { error } = await tryAction(() =>
      supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/admin/auth/callback?next=/admin/reset-password`,
      })
    );

    setLoading(false);
    if (error) {
      setError(explain(error));
      return;
    }
    setSent(true);
  }

  return (
    <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
      <main className="w-full max-w-md space-y-6">
        {sent ? (
          <DoneScreen
            title="Check your email"
            message={
              <p>
                If <strong className="break-words">{email}</strong> has an account, we sent a link to it.
              </p>
            }
            nextTitle="What to do now"
            next={[
              "Open the email on this phone or computer. Not there? Look in your Spam folder.",
              "Tap the link, then type a new password.",
            ]}
          >
            <SecondaryButton
              onClick={() => {
                setSent(false);
                setError(null);
              }}
            >
              Use a different email
            </SecondaryButton>
          </DoneScreen>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-3xl leading-tight font-bold text-white">Forgot your password?</h1>
              <p className="text-base text-zinc-300">
                Type your email. We will send you a link to make a new password.
              </p>
            </div>
            <form noValidate onSubmit={handleSubmit} className="space-y-5">
              <Field label="Email" error={error}>
                {(props) => (
                  <Input
                    {...props}
                    ref={inputRef}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    className="bg-zinc-800 text-white"
                  />
                )}
              </Field>
              <PrimaryButton type="submit" pending={loading} pendingLabel="Sending…">
                Send me the link
              </PrimaryButton>
            </form>
          </>
        )}
        <SecondaryLink href="/admin/login">Go to sign in</SecondaryLink>
      </main>
    </div>
  );
}

function explain(error: string | { name?: string; code?: string; message: string }): string {
  if (typeof error === "string") return error;
  if (error.name === "AuthRetryableFetchError") return NO_CONNECTION;
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "Please wait a few minutes, then try again.";
  }
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "We cannot use this email. Please check it.";
  }
  console.error("password email failed", error.message);
  return "Something went wrong. Please try again.";
}
