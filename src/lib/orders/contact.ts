/**
 * Orders taken by phone may come without an email address. They get one that can never
 * receive mail (".invalid" is reserved for that), so orders of the same person still
 * belong together. Nothing is ever sent to it (see lib/email/send.ts).
 */
const NO_EMAIL = "@phone.invalid";

export const emailForPhone = (phone: string) => `${phone}${NO_EMAIL}`;
export const hasEmail = (email: string | null | undefined): email is string => !!email && !email.endsWith(NO_EMAIL);
