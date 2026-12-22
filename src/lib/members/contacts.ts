/** Pure helpers for importing members from phone contacts / vCard files. */

export type ContactCandidate = { name: string; phone: string };

type PickerContact = { name?: string[]; tel?: string[] };

type ContactsManager = {
  select: (
    props: string[],
    opts?: { multiple?: boolean }
  ) => Promise<PickerContact[]>;
};

/** Contact Picker API: Chrome on Android (also inside the Play Store app). */
export function contactPickerSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "contacts" in navigator &&
    typeof (navigator as unknown as { contacts?: ContactsManager }).contacts?.select === "function" &&
    typeof window !== "undefined" &&
    window.isSecureContext
  );
}

export async function pickPhoneContacts(): Promise<ContactCandidate[]> {
  const contacts = await (navigator as unknown as { contacts: ContactsManager }).contacts.select(
    ["name", "tel"],
    { multiple: true }
  );
  return contacts.flatMap((c) => {
    const phone = c.tel?.find((t) => t && t.trim());
    const name = c.name?.find((n) => n && n.trim());
    return phone ? [{ name: name?.trim() ?? "", phone: phone.trim() }] : [];
  });
}

/** Parses .vcf (vCard 2.1 / 3.0 / 4.0) text exported from any phone or Google Contacts. */
export function parseVcf(text: string): ContactCandidate[] {
  // Unfold wrapped lines, then split cards.
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const out: ContactCandidate[] = [];
  for (const card of cards) {
    const lines = card.split(/\r?\n/);
    let name = "";
    let phone = "";
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const key = line.slice(0, idx).split(";")[0].toUpperCase();
      const value = line.slice(idx + 1).trim();
      if (key === "FN" && !name) name = value;
      else if (key === "N" && !name) {
        const [family = "", given = ""] = value.split(";");
        name = `${given} ${family}`.trim();
      } else if (key === "TEL" && !phone) phone = value;
    }
    if (phone) out.push({ name, phone });
  }
  return out;
}
