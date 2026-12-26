export interface AuthUser {
  userId: string;
  email: string;
  isAdmin: boolean;
  /** Nome de login no Cognito (difere do id em contas Google). */
  username?: string;
}

export interface HttpRequest {
  method: string;
  path: string;
  body?: string;
  /** Parâmetros da URL (?a=b). */
  query?: Record<string, string>;
  user: AuthUser | null;
}

export interface HttpResponse {
  status: number;
  body?: unknown;
}

export const json = (status: number, body?: unknown): HttpResponse => ({ status, body });
export const error = (status: number, code: string, message: string): HttpResponse => ({ status, body: { error: code, message } });

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
