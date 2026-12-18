import type { Metadata } from "next";
import { LegalPage, SUPPORT_EMAIL } from "@/components/shared/legal-page";

export const metadata: Metadata = { title: "Privacy Policy — ChitsManager" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        ChitsManager helps chit-fund organisers record chits, members, monthly
        auctions and payments. This policy explains what we store and why.
      </p>
      <h2>Information we collect</h2>
      <ul>
        <li>Your account details: full name, email address and phone number.</li>
        <li>
          Data you enter: members&apos; names, phone numbers, optional email,
          address and notes, plus chits, auction results and payment amounts.
        </li>
        <li>
          Technical data needed to keep you signed in (session cookies). We do not
          use advertising or third-party tracking SDKs.
        </li>
      </ul>
      <h2>How we use it</h2>
      <p>
        Only to run the app: sign you in, show your records, calculate auctions and
        generate your PDF/Excel exports. We never sell your data or use it for
        advertising.
      </p>
      <h2>Members&apos; information</h2>
      <p>
        You are responsible for having your members&apos; permission to store their
        contact details. Their information is visible only to your account.
      </p>
      <h2>Where it is stored</h2>
      <p>
        Data is stored in a managed PostgreSQL database and authentication service
        (Supabase) and served through our hosting provider. Connections are
        encrypted in transit.
      </p>
      <h2>Retention and deletion</h2>
      <p>
        Your data is kept until you delete it. You can permanently delete your
        account and all associated data at any time from{" "}
        <strong>Account &rarr; Delete account</strong> inside the app, or follow the
        steps on our <a className="underline" href="/account-deletion">account deletion page</a>.
      </p>
      <h2>Contact</h2>
      <p>Questions or requests: {SUPPORT_EMAIL}</p>
    </LegalPage>
  );
}
