const CREDENTIALS_IN_URI = /:\/\/[^/\s:@]+:[^@\s]+@/g;

export function describeError(error: unknown): string {
  const description = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return description.replace(CREDENTIALS_IN_URI, '://***@');
}
