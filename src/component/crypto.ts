import { LINK_ALPHABET, LINK_CODE_LENGTH } from "./constants.js";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return toHex(new Uint8Array(digest));
}

export function newToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export function newLinkCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(LINK_CODE_LENGTH));
  // 256 divides evenly by 32, so every character is equally likely.
  return Array.from(bytes, (b) => LINK_ALPHABET[b % 32]).join("");
}

/** Accepts lowercase, spaces and dashes, since players type these by hand. */
export function normalizeLinkCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "");
}
