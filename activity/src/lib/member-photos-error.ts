export class PhotosApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
