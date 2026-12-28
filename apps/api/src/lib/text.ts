// Clean-up for text that other people typed and that ends up in WhatsApp messages.
// Same rules as the shop page (apps/web/src/lib/text.ts). Change both together.

// Direction marks and overrides: they can make text read in another order than it is stored.
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// One line: no direction marks, and line breaks, tabs and other control characters
// become a single space.
export function oneLine(text: string): string {
  return text.replace(BIDI, "").replace(/[\p{Cc}\s]+/gu, " ").trim();
}

// A person's name on a public order: letters and marks in any script, digits, spaces
// and . , ' - ( ). No ":" or "/", so no links. ZWJ and ZWNJ are part of some Indian scripts.
export const PERSON_NAME = /^[\p{L}\p{M}\p{N}\u200C\u200D .,'()-]+$/u;
