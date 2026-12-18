export function isAdminAllowed(slug: string[] | undefined): boolean {
  const expected = process.env.ADMIN_SLUG;
  if (!expected) return false;

  return slug?.length === 1 && slug[0] === expected;
}
