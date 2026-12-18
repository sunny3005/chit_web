import type { Metadata } from "next";
import { LegalPage, SUPPORT_EMAIL } from "@/components/shared/legal-page";

export const metadata: Metadata = { title: "Delete your account — ChitsManager" };

export default function AccountDeletionPage() {
  return (
    <LegalPage title="Delete your ChitsManager account">
      <h2>In the app</h2>
      <ol className="list-decimal pl-5">
        <li>Log in and open <strong>Account</strong>.</li>
        <li>Scroll to <strong>Delete account</strong>, type DELETE and enter your password.</li>
        <li>Tap <strong>Delete my account</strong>.</li>
      </ol>
      <p>
        This immediately and permanently deletes your profile, members, chits,
        auctions and payment records. Nothing is retained.
      </p>
      <h2>Can&apos;t log in?</h2>
      <p>
        Email {SUPPORT_EMAIL} from your registered address and we will delete the
        account for you.
      </p>
    </LegalPage>
  );
}
