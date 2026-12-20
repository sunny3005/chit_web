"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { prisma } from "@/lib/prisma";
import {
  emailSchema,
  onboardingSchema,
  otpSchema,
  passwordSchema,
  signupSchema,
} from "@/lib/auth/schemas";

export type ActionResult = { error: string } | { success: true };

/**
 * Short, secret-free hint for database connection errors so a failed deployment
 * can be diagnosed from the screen. Passwords and connection strings are removed.
 */
function safeDetail(e: unknown): string {
  if (!(e instanceof Error) || e.name !== "PrismaClientInitializationError") return "";
  let text = e.message;
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    try {
      const pw = decodeURIComponent(new URL(process.env[key] ?? "").password);
      if (pw) text = text.split(pw).join("****");
    } catch {}
  }
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("Invalid `"))
    .slice(0, 2)
    .join(" ")
    .replace(/postgres(ql)?:\/\/\S+/g, "postgresql://…")
    .slice(0, 220);
  return line ? ` - ${line}` : "";
}

/** Turns unexpected failures (network, DB, provider) into a readable error and logs them. */
async function guard(
  name: string,
  fn: () => Promise<ActionResult>
): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("NEXT_REDIRECT")) throw e;
    console.error(`[auth:${name}]`, e);
    const kind = e instanceof Error ? e.name : "Unknown";
    return {
      error: `Something went wrong on our side. Please try again in a moment. (Ref: ${name}/${kind}${safeDetail(e)})`,
    };
  }
}


function mapAuthError(error: { code?: string; message: string; name?: string }): string {
  if (/fetch failed|Retryable|ECONN|timeout/i.test(`${error.name ?? ""} ${error.message}`)) {
    return "We couldn't reach the login service. Please try again in a minute.";
  }
  switch (error.code) {
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many requests. Please wait a minute and try again.";
    case "otp_expired":
      return "That code has expired. Request a new one.";
    case "email_address_not_authorized":
      return "Our email service isn't set up for this address yet. Please contact support.";
    case "same_password":
      return "Your new password must be different from the old one.";
    case "weak_password":
      return "That password is too weak. Try a longer one.";
    default:
      return /expired|invalid/i.test(error.message)
        ? "That code is invalid or has expired."
        : error.message;
  }
}

/* ------------------------------ Registration ----------------------------- */

/** Step 1 of registration: collect details, email a one-time code. */
async function signupImpl(input: {
  fullName: string;
  email: string;
  phone: string;
}): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }
  const { fullName, email, phone } = parsed.data;

  const existing = await prisma.profile.findFirst({
    where: { OR: [{ email }, { phone }] },
    select: { email: true },
  });
  if (existing) {
    return {
      error:
        existing.email === email
          ? "An account with this email already exists. Try logging in or reset your password."
          : "An account with this phone number already exists.",
    };
  }

  return sendEmailCode(email, { full_name: fullName, phone }, true);
}

/** Re-send the registration code without re-collecting details. */
async function resendSignupCodeImpl(input: {
  email: string;
}): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(input.email);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return sendEmailCode(parsed.data, undefined, true);
}

async function sendEmailCode(
  email: string,
  data: Record<string, string> | undefined,
  shouldCreateUser: boolean
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser, ...(data ? { data } : {}) },
  });
  if (error) return { error: mapAuthError(error) };
  return { success: true };
}

/** Step 2: verify the emailed code. Signs the user in (no password yet). */
async function verifyEmailCodeImpl(input: {
  email: string;
  token: string;
}): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  const token = otpSchema.safeParse(input.token);
  if (!email.success) return { error: email.error.issues[0].message };
  if (!token.success) return { error: token.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.data,
    token: token.data,
    type: "email",
  });

  if (error || !data.user) {
    return { error: error ? mapAuthError(error) : "Invalid or expired code." };
  }
  return { success: true };
}

/**
 * Step 3: choose a password. For a brand-new user this also creates the
 * profile row, which is what marks registration as complete.
 */
async function setPasswordImpl(input: {
  password: string;
}): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input.password);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) {
    return { error: "Your session expired. Please verify your email again." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: mapAuthError(error) };

  const email = authUser.email!.toLowerCase();
  const fullName =
    (authUser.user_metadata?.full_name as string | undefined)?.trim() || email;
  const phone = (authUser.user_metadata?.phone as string | undefined) ?? "";

  const phoneTaken = phone
    ? await prisma.profile.findFirst({
        where: { phone, NOT: { id: authUser.id } },
        select: { id: true },
      })
    : null;
  if (phoneTaken) {
    return { error: "An account with this phone number already exists." };
  }

  await prisma.profile.upsert({
    where: { id: authUser.id },
    update: {},
    create: { id: authUser.id, fullName, email, phone: phone || authUser.id },
  });

  return { success: true };
}

/** Tells the UI whether a signed-in user still has to finish registration. */
export async function getRegistrationState(): Promise<{
  signedIn: boolean;
  needsPassword: boolean;
  email: string | null;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { signedIn: false, needsPassword: false, email: null };
  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    select: { id: true },
  });
  return { signedIn: true, needsPassword: !profile, email: user.email ?? null };
}

/* --------------------------------- Login --------------------------------- */

async function loginImpl(input: {
  email: string;
  password: string;
}): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return { error: email.error.issues[0].message };
  if (!input.password) return { error: "Password is required" };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.data,
    password: input.password,
  });

  if (error) {
    if (error.code === "over_request_rate_limit") {
      return { error: "Too many attempts. Please wait a minute and try again." };
    }
    return { error: "Incorrect email or password." };
  }
  return { success: true };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/* ----------------------------- Forgot password ---------------------------- */

/**
 * Always reports success so the form can't be used to discover which emails
 * are registered. A code is only actually sent for existing accounts.
 */
async function requestPasswordResetImpl(input: {
  email: string;
}): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return { error: email.error.issues[0].message };

  const result = await sendEmailCode(email.data, undefined, false);
  if ("error" in result && /Too many/.test(result.error)) {
    return result;
  }
  return { success: true };
}

/** Set a new password once the emailed code has signed the user in. */
async function resetPasswordImpl(input: {
  password: string;
}): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input.password);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Your session expired. Please request a new code." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: mapAuthError(error) };

  // Make the user sign in with the new password on this and every device.
  await supabase.auth.signOut({ scope: "global" });
  return { success: true };
}

/* -------------------------------- Account -------------------------------- */

async function changePasswordImpl(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input.newPassword);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Please log in again." };

  const check = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.currentPassword,
  });
  if (check.error) return { error: "Your current password is incorrect." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: mapAuthError(error) };
  return { success: true };
}

/** First-login onboarding: the organiser's name and the chit name shown in the app. */
async function completeOnboardingImpl(input: {
  fullName: string;
  businessName: string;
}): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again." };

  const updated = await prisma.profile.updateMany({
    where: { id: user.id },
    data: parsed.data,
  });
  if (updated.count === 0) return { error: "Finish creating your account first." };
  revalidatePath("/dashboard", "layout");
  return { success: true };
}

async function updateProfileDetailsImpl(input: {
  fullName: string;
  phone: string;
  businessName?: string;
}): Promise<ActionResult> {
  const parsed = signupSchema
    .pick({ fullName: true, phone: true })
    .extend({ businessName: onboardingSchema.shape.businessName.optional() })
    .safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in again." };

  const clash = await prisma.profile.findFirst({
    where: { phone: parsed.data.phone, NOT: { id: user.id } },
    select: { id: true },
  });
  if (clash) return { error: "Another account already uses this phone number." };

  await prisma.profile.update({
    where: { id: user.id },
    data: {
      fullName: parsed.data.fullName,
      phone: parsed.data.phone,
      ...(parsed.data.businessName ? { businessName: parsed.data.businessName } : {}),
    },
  });
  return { success: true };
}

/** Permanently deletes the account and all of its data (Play Store policy). */
async function deleteAccountImpl(input: {
  password: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Please log in again." };

  const check = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.password,
  });
  if (check.error) return { error: "Your password is incorrect." };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { error: "Account deletion is not configured. Please contact support." };
  }

  await prisma.profile.deleteMany({ where: { id: user.id } }); // cascades to all data
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: "Could not delete the account. Please contact support." };

  await supabase.auth.signOut();
  return { success: true };
}

/* --- Public actions: every one is wrapped so failures never leave a form hanging --- */

export async function signup(...args: Parameters<typeof signupImpl>): Promise<ActionResult> {
  return guard("signup", () => signupImpl(...args));
}

export async function resendSignupCode(...args: Parameters<typeof resendSignupCodeImpl>): Promise<ActionResult> {
  return guard("resendSignupCode", () => resendSignupCodeImpl(...args));
}

export async function verifyEmailCode(...args: Parameters<typeof verifyEmailCodeImpl>): Promise<ActionResult> {
  return guard("verifyEmailCode", () => verifyEmailCodeImpl(...args));
}

export async function setPassword(...args: Parameters<typeof setPasswordImpl>): Promise<ActionResult> {
  return guard("setPassword", () => setPasswordImpl(...args));
}

export async function login(...args: Parameters<typeof loginImpl>): Promise<ActionResult> {
  return guard("login", () => loginImpl(...args));
}

export async function requestPasswordReset(...args: Parameters<typeof requestPasswordResetImpl>): Promise<ActionResult> {
  return guard("requestPasswordReset", () => requestPasswordResetImpl(...args));
}

export async function resetPassword(...args: Parameters<typeof resetPasswordImpl>): Promise<ActionResult> {
  return guard("resetPassword", () => resetPasswordImpl(...args));
}

export async function changePassword(...args: Parameters<typeof changePasswordImpl>): Promise<ActionResult> {
  return guard("changePassword", () => changePasswordImpl(...args));
}

export async function completeOnboarding(...args: Parameters<typeof completeOnboardingImpl>): Promise<ActionResult> {
  return guard("completeOnboarding", () => completeOnboardingImpl(...args));
}

export async function updateProfileDetails(...args: Parameters<typeof updateProfileDetailsImpl>): Promise<ActionResult> {
  return guard("updateProfileDetails", () => updateProfileDetailsImpl(...args));
}

export async function deleteAccount(...args: Parameters<typeof deleteAccountImpl>): Promise<ActionResult> {
  return guard("deleteAccount", () => deleteAccountImpl(...args));
}

