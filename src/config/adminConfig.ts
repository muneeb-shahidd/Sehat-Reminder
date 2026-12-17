export const ADMIN_EMAIL = 'munni9t@gmail.com';

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export function isVerifiedAdminIdentity(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  return user.emailVerified === true && isAdminEmail(user.email);
}
