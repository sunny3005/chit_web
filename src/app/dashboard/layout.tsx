import Link from "next/link";
import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { DashboardNav, MobileNav } from "./dashboard-nav";
import { UserMenu } from "./user-menu";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await prisma.profile.findUnique({ where: { id: user.id } });

  // Verified the email code but never finished choosing a password.
  if (!profile) {
    redirect(`/verify-otp?email=${encodeURIComponent(user.email ?? "")}`);
  }

  // First login: ask for their name and chit name before anything else.
  if (!profile.businessName) {
    redirect("/welcome");
  }

  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-8">
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 text-lg font-bold tracking-tight text-red-600"
            >
              <Wallet className="size-5" />
              <span className="max-w-[10rem] truncate sm:max-w-xs">
                {profile.businessName}
              </span>
            </Link>
            <DashboardNav />
          </div>
          <UserMenu fullName={profile.fullName} email={profile.email} />
        </div>
      </header>
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
          {children}
        </div>
      </main>
      <MobileNav />
    </div>
  );
}
