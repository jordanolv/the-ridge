export function jwtSecret(): string {
  const secret = process.env.WEB_JWT_SECRET;
  if (!secret) throw new Error('WEB_JWT_SECRET manquant');
  return secret;
}
