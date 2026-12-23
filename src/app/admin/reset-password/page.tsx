"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  DoneScreen,
  Field,
  NO_CONNECTION,
  Notice,
  PrimaryButton,
  PrimaryLink,
  SecondaryButton,
  SecondaryLink,
  tryAction,
} from "@/components/dashboard/merchant-ui";
import { Input } from "@/components/ui/input";
import "../(dashboard)/merchant-ui.css";

type Problems = { password?: string; confirm?: string; form?: string; linkExpired?: boolean };

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setProblems({});

    if (password.length < 6) {
      setProblems({ password: "Please use at least 6 letters or numbers." });
      return;
    }
    if (password !== confirm) {
      setProblems({ confirm: "The two passwords are not the same. Please type it again." });
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error } = await tryAction(() => supabase.auth.updateUser({ password }));
    setLoading(false);

    if (error) {
      setProblems(explain(error));
      return;
    }

    setDone(true);
    setTimeout(() => {
      router.push("/admin");
      router.refresh();
    }, 1200);
  }

  const passwordInput = {
    type: showPassword ? "text" : "password",
    autoComplete: "new-password",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
  } as const;

  return (
    <div data-ui="merchant" className="flex min-h-screen justify-center bg-zinc-950 px-4 py-8 sm:items-center">
      <main className="w-full max-w-md space-y-6">
        {done ? (
          <DoneScreen title="Your new password is saved." message={<p>Opening your page. Please wait…</p>}>
            <PrimaryLink href="/admin">Go to Home</PrimaryLink>
          </DoneScreen>
        ) : (
          <>
            <h1 className="text-3xl leading-tight font-bold text-white">Make a new password</h1>
            <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-5">
              <Field label="New password" help="At least 6 letters or numbers" error={problems.password}>
                {(props) => (
                  <div className="flex gap-2">
                    <Input
                      {...props}
                      {...passwordInput}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="flex-1 bg-zinc-800 text-white"
                    />
                    <SecondaryButton
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide passwords" : "Show passwords"}
                      className="min-h-12 w-auto shrink-0 px-4 py-2"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </SecondaryButton>
                  </div>
                )}
              </Field>
              <Field label="Type the new password again" error={problems.confirm}>
                {(props) => (
                  <Input
                    {...props}
                    {...passwordInput}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className="bg-zinc-800 text-white"
                  />
                )}
              </Field>
              {problems.form && <Notice tone="error">{problems.form}</Notice>}
              {problems.linkExpired && (
                <Notice tone="error" title="This link is too old or was already used.">
                  <SecondaryLink href="/admin/forgot-password" className="mt-3">
                    Send me a new link
                  </SecondaryLink>
                </Notice>
              )}
              <PrimaryButton type="submit" pending={loading} pendingLabel="Saving…">
                Save my new password
              </PrimaryButton>
            </form>
            <SecondaryLink href="/admin/login">Go to sign in</SecondaryLink>
          </>
        )}
      </main>
    </div>
  );
}

function explain(error: string | { name?: string; code?: string; message: string }): Problems {
  if (typeof error === "string") return { form: error };
  if (error.name === "AuthRetryableFetchError") return { form: NO_CONNECTION };
  // The recovery link expired, or the page was opened without the email link.
  if (error.message.toLowerCase().includes("session")) return { linkExpired: true };
  if (error.code === "same_password") return { password: "This is your old password. Please type a new one." };
  if (error.code === "weak_password") {
    return { password: "This password is too easy to guess. Please try a longer one." };
  }
  console.error("password change failed", error.message);
  return { form: "Something went wrong. Please try again." };
}
