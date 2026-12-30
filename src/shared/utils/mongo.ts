const OBJECT_ID = /^[0-9a-f]{24}$/;

export const isDuplicateKeyError = (error: unknown): boolean => (error as { code?: number } | null)?.code === 11000;

export const isObjectIdString = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);
