import { NextResponse } from "next/server";

/**
 * Digital Asset Links so the Play Store (Trusted Web Activity) build opens
 * without a browser address bar. Set both env vars after creating the app:
 *   ANDROID_PACKAGE_NAME   e.g. com.yourcompany.chitsmanager
 *   ANDROID_SHA256_CERT_FINGERPRINTS   comma-separated (Play App Signing key + upload key)
 */
export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME;
  const fingerprints = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? "")
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);

  if (!pkg || fingerprints.length === 0) return NextResponse.json([]);

  return NextResponse.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: pkg,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]);
}
