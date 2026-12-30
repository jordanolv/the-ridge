export type Resource<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };
