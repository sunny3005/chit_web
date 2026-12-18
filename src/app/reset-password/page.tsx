"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OtpPasswordFlow } from "@/components/auth/otp-password-flow";

function Inner() {
  const email = useSearchParams().get("email") ?? "";
  return <OtpPasswordFlow mode="reset" email={email} />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}
