import { z } from "zod";

/** Emails are case-insensitive; Supabase stores them lowercased. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address");

/**
 * Canonical phone form so the same person can't be saved twice as
 * "98765 43210", "+91 98765-43210" or "09876543210" — all become "9876543210".
 * Numbers that are not Indian +91 mobiles keep their international prefix.
 */
export function normalizePhone(value: string): string {
  const cleaned = value.replace(/[\s\-().]/g, "");
  const indian = cleaned.match(/^(?:\+?91|0)(\d{10})$/);
  return indian ? indian[1] : cleaned;
}

export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine((v) => /^\+?\d{10,15}$/.test(v), "Enter a valid phone number (10–15 digits)");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Use at least one letter and one number");

export const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6,8}$/, "Enter the code from your email");

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  email: emailSchema,
  phone: phoneSchema,
});

export const passwordFormSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Only allow same-site relative redirects after login. */
export function safeRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.includes("\\")) {
    return "/dashboard";
  }
  return target;
}

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name"),
  businessName: z
    .string()
    .trim()
    .min(2, "Enter your chit name")
    .max(60, "Chit name is too long (max 60 characters)"),
});
