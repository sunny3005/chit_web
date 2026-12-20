"use client";

import { runAction } from "@/lib/run-action";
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
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { AuthShell } from "@/components/auth/auth-shell";
import { completeOnboarding } from "@/lib/auth/actions";
import { onboardingSchema } from "@/lib/auth/schemas";

type Values = z.input<typeof onboardingSchema>;

export function WelcomeForm({ fullName }: { fullName: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { fullName, businessName: "" },
  });

  async function onSubmit(values: Values) {
    setSubmitting(true);
    const result = await runAction(() => completeOnboarding(values));
    setSubmitting(false);
    if ("error" in result) return toast.error(result.error);
    toast.success("All set! Let's manage your chits.");
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <AuthShell
      title="Welcome! Tell us about you"
      description="ChitsManager is for chit managers. This sets up your own private workspace — your members never need an account, and only you can see your data."
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <FormField
            control={form.control}
            name="fullName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Your name (chit manager)</FormLabel>
                <FormControl>
                  <Input autoComplete="name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="businessName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Chit name</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. Sri Lakshmi Chits" autoFocus {...field} />
                </FormControl>
                <FormDescription>
                  Shown at the top of your dashboard. You can change it later.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" disabled={submitting} className="bg-red-600 hover:bg-red-700">
            {submitting ? "Saving..." : "Continue to dashboard"}
          </Button>
        </form>
      </Form>
    </AuthShell>
  );
}
