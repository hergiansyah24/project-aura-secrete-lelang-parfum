import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { catatKejadian, samarkanEmail } from "@/lib/log-keamanan";
import { prisma } from "./prisma";
import { unstable_rethrow } from "next/navigation";

const betterAuthBaseURL =
  process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);

const betterAuthTrustedOrigins = [
  process.env.BETTER_AUTH_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined,
].filter((origin): origin is string => Boolean(origin));

export const auth = betterAuth({
  ...(betterAuthBaseURL ? { baseURL: betterAuthBaseURL } : {}),
  ...(betterAuthTrustedOrigins.length > 0
    ? { trustedOrigins: betterAuthTrustedOrigins }
    : {}),
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["PENGGUNA", "ADMIN"],
        required: false,
        defaultValue: "PENGGUNA",
        input: false, // tidak dapat diisi dari body pendaftaran
      },
    },
  },
  advanced: {
    database: {
      generateId: "serial",
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 5,
      },
    },
  },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      if (ctx.context.returned instanceof APIError) {
        const email = String(ctx.body?.email ?? "");
        catatKejadian("login_gagal", {
          email: samarkanEmail(email),
          rute: ctx.path,
        });
      }
    }),
  },
  plugins: [nextCookies()], // wajib plugin terakhir
});

const jwtSecretValue = process.env.JWT_SECRET;

if (!jwtSecretValue || jwtSecretValue.length < 32) {
  throw new Error("JWT_SECRET wajib diatur dan minimal 32 karakter.");
}

const JWT_SECRET = new TextEncoder().encode(jwtSecretValue);

export interface SessionUser {
  id: number;
  username: string;
  email: string;
  role: "admin" | "bidder";
  isFlagged: boolean;
  flagReason?: string | null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: {
  userId: number;
  username: string;
  email: string;
  role: "admin" | "bidder";
}): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(JWT_SECRET);
}

export async function verifySessionToken(
  token: string
): Promise<{
  userId: number;
  username: string;
  email: string;
  role: "admin" | "bidder";
} | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);

    return {
      userId: payload.userId as number,
      username: payload.username as string,
      email: payload.email as string,
      role: payload.role as "admin" | "bidder",
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("sealed_bid_session")?.value;

    if (!token) return null;

    const verified = await verifySessionToken(token);
    if (!verified) return null;

    const user = await prisma.user.findUnique({
      where: {
        id: verified.userId,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        isFlagged: true,
        flagReason: true,
      },
    });

    if (!user) return null;

    return {
      id: user.id,
      username: user.username ?? user.name,
      email: user.email,
      role: user.role as "admin" | "bidder",
      isFlagged: user.isFlagged,
      flagReason: user.flagReason,
    };
  } catch (error) {
    unstable_rethrow(error);

    console.error("Get current user error:", error);
    return null;
  }
}