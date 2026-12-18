import type { Metadata } from "next";
import { LegalPage, SUPPORT_EMAIL } from "@/components/shared/legal-page";

export const metadata: Metadata = { title: "Terms of Use — ChitsManager" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Use">
      <p>
        By creating an account you agree to these terms. ChitsManager is a
        record-keeping and calculation tool for chit-fund organisers.
      </p>
      <h2>Your responsibilities</h2>
      <ul>
        <li>Keep your password confidential and your information accurate.</li>
        <li>
          Make sure your chit activities comply with the laws that apply to you
          (for example registration requirements under the Chit Funds Act).
        </li>
        <li>Have your members&apos; consent to store their contact details.</li>
      </ul>
      <h2>Calculations</h2>
      <p>
        Auction calculations are provided as a convenience. Always verify amounts
        against your chit agreement before collecting or paying money. We are not a
        party to any chit and do not hold or move money.
      </p>
      <h2>Availability</h2>
      <p>
        We work to keep the service available but do not guarantee uninterrupted
        access. Export your records regularly for your own backup.
      </p>
      <h2>Contact</h2>
      <p>{SUPPORT_EMAIL}</p>
    </LegalPage>
  );
}
