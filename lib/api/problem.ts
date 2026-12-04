import { NextResponse } from "next/server";
import { z } from "zod";

export const PROBLEM_CONTENT_TYPE = "application/problem+json";

const HTTP_STATUS_TITLES: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  422: "Unprocessable Content",
  500: "Internal Server Error",
};

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}

/**
 * Membangun respons galat standar RFC 9457 (Problem Details for HTTP APIs)
 * dengan header Content-Type: application/problem+json.
 */
export function problem(
  status: number,
  detail: string,
  extras?: Record<string, unknown>
): NextResponse<ProblemDetails> {
  const body: ProblemDetails = {
    type: "about:blank",
    title: HTTP_STATUS_TITLES[status] ?? "Error",
    status,
    detail,
    ...extras,
  };

  return new NextResponse(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": PROBLEM_CONTENT_TYPE,
    },
  }) as NextResponse<ProblemDetails>;
}

/**
 * Memetakan ZodError menjadi respons Problem Details RFC 9457 (422 untuk body,
 * 400 untuk parameter query/path yang cacat).
 */
export function validationProblem(
  error: z.ZodError,
  status: 400 | 422 = 422,
  detail = status === 400
    ? "Parameter permintaan tidak valid."
    : "Data tidak lolos validasi."
): NextResponse<ProblemDetails> {
  const flattened = z.flattenError(error);
  const fieldErrors: Record<string, string[]> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      fieldErrors[key] = messages;
    }
  }

  if (flattened.formErrors.length > 0) {
    fieldErrors._form = flattened.formErrors;
  }

  return problem(status, detail, {
    errors: fieldErrors,
  });
}

/**
 * Mengurai body JSON request dengan aman; body bukan JSON menghasilkan 400 Problem Details.
 */
export async function parseJsonBody(
  req: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse<ProblemDetails> }> {
  try {
    const data: unknown = await req.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: problem(400, "Body permintaan harus berupa JSON yang valid."),
    };
  }
}

const positiveIntIdSchema = z.coerce
  .number({ error: "ID harus berupa bilangan bulat positif." })
  .int("ID harus berupa bilangan bulat positif.")
  .positive("ID harus lebih dari 0.");

/**
 * Memvalidasi parameter ID bertipe integer positif.
 * Mengembalikan 400 Problem Details jika format tidak sah.
 */
export function parsePositiveIntId(
  rawId: string,
  label = "ID"
): { ok: true; id: number } | { ok: false; response: NextResponse<ProblemDetails> } {
  const trimmed = rawId.trim();
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      response: problem(400, `${label} tidak valid. Harus berupa bilangan bulat positif.`),
    };
  }

  const parsed = positiveIntIdSchema.safeParse(trimmed);
  if (!parsed.success || !Number.isSafeInteger(parsed.data)) {
    return {
      ok: false,
      response: problem(400, `${label} tidak valid. Harus berupa bilangan bulat positif.`),
    };
  }

  return { ok: true, id: parsed.data };
}

/**
 * Memeriksa apakah exception merupakan galat Prisma dengan kode tertentu (misal P2025, P2003).
 */
export function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}
