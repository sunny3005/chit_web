"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { BookUser, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { importMembers } from "@/lib/members/actions";
import { runAction } from "@/lib/run-action";
import {
  contactPickerSupported,
  parseVcf,
  pickPhoneContacts,
  type ContactCandidate,
} from "@/lib/members/contacts";

/**
 * "Import from contacts" — opens the phone's own contact picker (Android Chrome /
 * the Play Store app). Everywhere else a .vcf file (exported from any phone or
 * Google Contacts) can be uploaded instead.
 */
export function ImportContactsButtons({ size = "default" }: { size?: "default" | "sm" }) {
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setSupported(contactPickerSupported()), []);

  async function submit(contacts: ContactCandidate[]) {
    if (contacts.length === 0) {
      toast.error("No contacts with a phone number were selected.");
      return;
    }
    setBusy(true);
    const result = await runAction(() => importMembers(contacts));
    setBusy(false);
    if ("error" in result) return toast.error(result.error);
    const parts = [`Added ${result.added} member${result.added === 1 ? "" : "s"}`];
    if (result.alreadyExisted) parts.push(`${result.alreadyExisted} already in your list`);
    if (result.invalid) parts.push(`${result.invalid} had an invalid number`);
    toast.success(parts.join(" · "));
  }

  async function onPick() {
    try {
      await submit(await pickPhoneContacts());
    } catch (e) {
      // AbortError = user closed the picker; nothing to report.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        toast.error("Couldn't open your contacts. Allow contacts access and try again.");
      }
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("That file is too large (max 5 MB).");
    await submit(parseVcf(await file.text()));
  }

  return (
    <>
      {supported && (
        <Button variant="outline" size={size} disabled={busy} onClick={onPick}>
          <BookUser className="size-4" /> {busy ? "Importing..." : "From contacts"}
        </Button>
      )}
      <Button
        variant="outline"
        size={size}
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        title="Import a .vcf contacts file"
      >
        <FileUp className="size-4" /> Import .vcf
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        className="hidden"
        onChange={onFile}
      />
    </>
  );
}
