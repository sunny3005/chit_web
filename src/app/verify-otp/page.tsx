"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OtpPasswordFlow } from "@/components/auth/otp-password-flow";

function Inner() {
  const email = useSearchParams().get("email") ?? "";
  return <OtpPasswordFlow mode="signup" email={email} />;
}

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}
