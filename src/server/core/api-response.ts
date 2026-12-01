import { IBaseResponse, IMeta } from "@/types/global";
import { NextResponse } from "next/server";

interface SendResponseParams<T> {
  statusCode?: number;
  success?: boolean;
  message: string;
  meta?: IMeta;
  data?: T;
}

/**
 * Standardized API Response Builder
 * Strictly enforces the IBaseResponse format:
 * { success, statusCode, message, meta, data }
 */
export function sendResponse<T = null>({
  statusCode = 200,
  success = statusCode < 400,
  message,
  meta,
  data,
}: SendResponseParams<T>) {
  const payload: IBaseResponse<T> = {
    success,
    statusCode,
    message,
    ...(meta !== undefined ? { meta } : {}),
    ...(data !== undefined ? { data } : {}),
  };

  return NextResponse.json(payload, { status: statusCode });
}

/**
 * Sets standard access and refresh token cookies on an auth-issuing response.
 */
export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string,
) {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set("accessToken", accessToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  response.cookies.set("refreshToken", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
