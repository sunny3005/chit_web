"use client";

import { runAction } from "@/lib/run-action";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PasswordInput } from "@/components/auth/password-input";
import { PageHeader } from "@/components/shared/page-header";
import {
  changePassword,
  deleteAccount,
  updateProfileDetails,
} from "@/lib/auth/actions";
import { onboardingSchema, passwordSchema, phoneSchema } from "@/lib/auth/schemas";

const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  phone: phoneSchema,
  businessName: onboardingSchema.shape.businessName,
});

const passwordFormSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export function AccountClient({
  fullName,
  email,
  phone,
  businessName,
}: {
  fullName: string;
  email: string;
  phone: string;
  businessName: string;
}) {
  const router = useRouter();
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const profileForm = useForm<z.input<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName, phone, businessName },
  });
  const passwordForm = useForm<z.infer<typeof passwordFormSchema>>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  async function onSaveProfile(values: z.input<typeof profileSchema>) {
    setSavingProfile(true);
    const result = await runAction(() => updateProfileDetails(values));
    setSavingProfile(false);
    if ("error" in result) return toast.error(result.error);
    toast.success("Profile updated.");
    router.refresh();
  }

  async function onChangePassword(values: z.infer<typeof passwordFormSchema>) {
    setSavingPassword(true);
    const result = await runAction(() => changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    }));
    setSavingPassword(false);
    if ("error" in result) return toast.error(result.error);
    toast.success("Password changed.");
    passwordForm.reset();
  }

  async function onDelete() {
    setDeleting(true);
    const result = await runAction(() => deleteAccount({ password: deletePassword }));
    setDeleting(false);
    if ("error" in result) return toast.error(result.error);
    toast.success("Your account has been deleted.");
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title="Account" description="Manage your profile and security." />

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Signed in as {email}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...profileForm}>
            <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="flex flex-col gap-4">
              <FormField
                control={profileForm.control}
                name="fullName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Full name</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={profileForm.control}
                name="businessName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Chit name</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={profileForm.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl><Input type="tel" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={savingProfile} className="self-start bg-red-600 hover:bg-red-700">
                {savingProfile ? "Saving..." : "Save changes"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...passwordForm}>
            <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="flex flex-col gap-4">
              {(["currentPassword", "newPassword", "confirmPassword"] as const).map((name) => (
                <FormField
                  key={name}
                  control={passwordForm.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {name === "currentPassword"
                          ? "Current password"
                          : name === "newPassword"
                            ? "New password"
                            : "Confirm new password"}
                      </FormLabel>
                      <FormControl>
                        <PasswordInput
                          autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
              <Button type="submit" disabled={savingPassword} className="self-start bg-red-600 hover:bg-red-700">
                {savingPassword ? "Updating..." : "Update password"}
              </Button>
            </form>
          </Form>
          <p className="mt-3 text-xs text-muted-foreground">
            Forgot your current password? Log out and use &ldquo;Forgot password&rdquo; on the login screen.
          </p>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
          <CardDescription>
            Permanently deletes your account, members, chits, auctions and payment records. This cannot be undone.
            See our <Link href="/privacy" className="underline">Privacy Policy</Link>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Input
            placeholder='Type "DELETE" to confirm'
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
          />
          <PasswordInput
            placeholder="Your password"
            autoComplete="current-password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
          />
          <Button
            variant="destructive"
            className="self-start"
            disabled={deleting || deleteConfirm !== "DELETE" || !deletePassword}
            onClick={onDelete}
          >
            {deleting ? "Deleting..." : "Delete my account"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
