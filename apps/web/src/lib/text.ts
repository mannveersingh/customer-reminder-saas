// Clean-up for text that other people typed and that ends up in WhatsApp messages.
// The Worker has the same rules (apps/api/src/lib/text.ts). Change both together.

// Direction marks and overrides: they can make text read in another order than it is stored.
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// One line: no direction marks, and line breaks, tabs and other control characters
// become a single space.
export function oneLine(text: string): string {
  return text.replace(BIDI, "").replace(/[\p{Cc}\s]+/gu, " ").trim();
}

// A person's name on a public order: letters and marks in any script (so Hindi, Tamil and
// the rest work), digits, spaces and . , ' - ( ). No ":" or "/", so no links.
// ZWJ and ZWNJ (U+200D, U+200C) are part of how some Indian scripts are written.
export const PERSON_NAME = /^[\p{L}\p{M}\p{N}\u200C\u200D .,'()-]+$/u;
