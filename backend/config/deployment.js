// Preview currently inherits production credentials. Never use NODE_ENV as
// proof of production: Vercel also sets it to "production" in preview builds.
export function blockSharedDatabase(env = process.env) {
  const { VERCEL, VERCEL_ENV, VERCEL_TARGET_ENV } = env;
  if (!VERCEL && !VERCEL_ENV && !VERCEL_TARGET_ENV) return false;
  return VERCEL_ENV !== "production" ||
    (!!VERCEL_TARGET_ENV && VERCEL_TARGET_ENV !== "production");
}
