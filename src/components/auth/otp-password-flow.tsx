"use client";

import { runAction } from "@/lib/run-action";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import {
  getRegistrationState,
  requestPasswordReset,
  resendSignupCode,
  resetPassword,
  setPassword,
  verifyEmailCode,
} from "@/lib/auth/actions";
import { otpSchema, passwordFormSchema } from "@/lib/auth/schemas";

const codeFormSchema = z.object({ token: otpSchema });
type CodeValues = z.infer<typeof codeFormSchema>;
type PasswordValues = z.infer<typeof passwordFormSchema>;

const RESEND_SECONDS = 60;

/**
 * Shared two-step flow for both registration and password reset:
 *   1. enter the code we emailed  ->  2. choose a (new) password.
 */
export function OtpPasswordFlow({
  mode,
  email,
}: {
  mode: "signup" | "reset";
  email: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"checking" | "code" | "password">(
    mode === "signup" ? "checking" : "code"
  );
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);

  // Signed-in user who verified their email but never set a password
  // (closed the tab, refreshed...) resumes at the password step.
  useEffect(() => {
    if (mode !== "signup") return;
    getRegistrationState().then((state) => {
      setStep(state.signedIn && state.needsPassword ? "password" : "code");
    });
  }, [mode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const onVerify = useCallback(
    async (values: CodeValues) => {
      setBusy(true);
      const result = await runAction(() => verifyEmailCode({ email, token: values.token }));
      setBusy(false);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Email verified. Now choose a password.");
      setStep("password");
    },
    [email]
  );

  async function onResend() {
    setBusy(true);
    const result =
      mode === "signup"
        ? await runAction(() => resendSignupCode({ email }))
        : await runAction(() => requestPasswordReset({ email }));
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    setCooldown(RESEND_SECONDS);
    toast.success("A new code is on its way.");
  }

  async function onSetPassword(values: PasswordValues) {
    setBusy(true);
    const result =
      mode === "signup"
        ? await runAction(() => setPassword({ password: values.password }))
        : await runAction(() => resetPassword({ password: values.password }));
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    if (mode === "signup") {
      toast.success("Account created. Welcome!");
      router.push("/dashboard");
    } else {
      toast.success("Password updated. Please log in with your new password.");
      router.push("/login");
    }
    router.refresh();
  }

  if (step === "checking") return null;

  if (step === "password") {
    return <PasswordStep mode={mode} busy={busy} onSubmit={onSetPassword} />;
  }

  return (
    <CodeStep
      mode={mode}
      email={email}
      busy={busy}
      cooldown={cooldown}
      onVerify={onVerify}
      onResend={onResend}
    />
  );
}

function PasswordStep({
  mode,
  busy,
  onSubmit,
}: {
  mode: "signup" | "reset";
  busy: boolean;
  onSubmit: (values: PasswordValues) => void;
}) {
  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const onSetPassword = onSubmit;
  return (
      <AuthShell
        title={mode === "signup" ? "Set your password" : "Choose a new password"}
        description={
          mode === "signup"
            ? "Last step — pick a password you'll use to log in."
            : "Pick a new password for your account."
        }
      >
        <Form {...passwordForm}>
          <form
            onSubmit={passwordForm.handleSubmit(onSetPassword)}
            className="flex flex-col gap-4"
          >
            <FormField
              control={passwordForm.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{mode === "signup" ? "Password" : "New password"}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="At least 8 characters, with a number"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={passwordForm.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm password</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={busy} className="mt-2 bg-red-600 hover:bg-red-700">
              {busy
                ? "Saving..."
                : mode === "signup"
                  ? "Finish & open dashboard"
                  : "Update password"}
            </Button>
          </form>
        </Form>
      </AuthShell>
);
}

function CodeStep({
  mode,
  email,
  busy,
  cooldown,
  onVerify,
  onResend,
}: {
  mode: "signup" | "reset";
  email: string;
  busy: boolean;
  cooldown: number;
  onVerify: (values: CodeValues) => void;
  onResend: () => void;
}) {
  const codeForm = useForm<CodeValues>({
    resolver: zodResolver(codeFormSchema),
    defaultValues: { token: "" },
  });
  const backHref = mode === "signup" ? "/signup" : "/forgot-password";
  return (
    <AuthShell
      title="Check your email"
      description={
        email ? (
          <>
            We sent a verification code to <strong>{email}</strong>.
          </>
        ) : (
          "We sent a verification code to your email."
        )
      }
    >
      <Form {...codeForm}>
        <form onSubmit={codeForm.handleSubmit(onVerify)} className="flex flex-col gap-4">
          <FormField
            control={codeForm.control}
            name="token"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Verification code</FormLabel>
                <FormControl>
                  <Input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    placeholder="123456"
                    className="text-center text-lg tracking-[0.4em]"
                    autoFocus
                    {...field}
                    onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ""))}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" disabled={busy} className="bg-red-600 hover:bg-red-700">
            {busy ? "Verifying..." : "Verify code"}
          </Button>
        </form>
      </Form>

      <div className="mt-5 flex flex-col items-center gap-2 text-sm text-muted-foreground">
        <button
          type="button"
          onClick={onResend}
          disabled={busy || cooldown > 0}
          className="font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
        <span>
          Wrong email?{" "}
          <Link href={backHref} className="text-red-600 hover:underline">
            Go back
          </Link>
          . Check your spam folder too.
        </span>
      </div>
    </AuthShell>
  );
}
