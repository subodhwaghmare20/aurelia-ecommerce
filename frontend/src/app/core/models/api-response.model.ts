export interface ApiErrorDetail {
  readonly field?: string;
  readonly message: string;
}

export interface ApiSuccessResponse<T> {
  readonly success: true;
  readonly message: string;
  readonly data: T;
}

export interface ApiErrorResponse {
  readonly success: false;
  readonly message: string;
  readonly errors: readonly ApiErrorDetail[];
}
