"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Field,
  NO_CONNECTION,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import "../(dashboard)/merchant-ui.css";

type Problems = { name?: string; email?: string; password?: string; form?: string; hasAccount?: boolean };

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [loading, setLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  // Goes to the first field that needs fixing.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    const missing: Problems = {};
    if (!name.trim()) missing.name = "Please type your name.";
    if (!/^\S+@\S+\.\S+$/.test(email)) missing.email = "Please type your email, like maria@gmail.com";
    if (password.length < 6) missing.password = "Please use at least 6 letters or numbers.";
    setProblems(missing);
    if (Object.keys(missing).length > 0) return;

    setLoading(true);
    const supabase = createClient();
    const result = await tryAction(() =>
      supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name.trim(), requested_role: "merchant" } },
      })
    );

    if (result.error) {
      setProblems(explain(result.error));
      setLoading(false);
      return;
    }

    // Supabase hides that an email is taken: it reports success, sends no code
    // and returns a user with no identities.
    const user = "data" in result ? result.data.user : null;
    if (user?.identities?.length === 0) {
      setProblems({ hasAccount: true });
      setLoading(false);
      return;
    }

    router.push(`/admin/verify?email=${encodeURIComponent(email)}`);
  }

  return (
    <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
      <main className="w-full max-w-md space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl leading-tight font-bold text-white">Open a shop account</h1>
          <p className="text-base text-zinc-300">We will send 6 numbers to your email. You will type them on the next page.</p>
        </div>

        <form ref={formRef} noValidate onSubmit={handleRegister} className="space-y-5">
          <Field label="Your name" error={problems.name}>
            {(props) => (
              <Input
                {...props}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                className="bg-zinc-800 text-white"
              />
            )}
          </Field>
          <Field label="Email" error={problems.email}>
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
          <Field label="Password" help="At least 6 letters or numbers" error={problems.password}>
            {(props) => (
              <div className="flex gap-2">
                <Input
                  {...props}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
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

          {problems.form && <Notice tone="error">{problems.form}</Notice>}
          {problems.hasAccount && (
            <Notice tone="error" title="This email may already have an account.">
              <SecondaryLink href="/admin/login" className="mt-3">
                Sign in
              </SecondaryLink>
            </Notice>
          )}

          <PrimaryButton type="submit" pending={loading}>
            Next
          </PrimaryButton>
        </form>

        {!problems.hasAccount && (
          <div className="space-y-3 border-t border-zinc-700 pt-6">
            <p className="text-base text-zinc-300">Do you already have an account?</p>
            <SecondaryLink href="/admin/login">Sign in</SecondaryLink>
          </div>
        )}
      </main>
    </div>
  );
}

/** Puts a sign-up error in plain words, beside the field it is about. */
function explain(error: string | { name?: string; code?: string; message: string }): Problems {
  if (typeof error === "string") return { form: error };
  if (error.name === "AuthRetryableFetchError") return { form: NO_CONNECTION };
  switch (error.code) {
    case "user_already_exists":
    case "email_exists":
      return { hasAccount: true };
    case "weak_password":
      return { password: "This password is too easy to guess. Please try a longer one." };
    case "email_address_invalid":
    case "email_address_not_authorized":
    case "validation_failed":
      return { email: "We cannot use this email. Please check it." };
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return { form: "Too many tries. Please wait a few minutes, then try again." };
  }
  console.error("sign-up failed", error.message);
  return { form: "Something went wrong. Please try again." };
}
