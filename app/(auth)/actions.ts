"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";

export const SkemaDaftar = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi."),
  email: z.string().trim().email("Email tidak valid."),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

export const SkemaMasuk = SkemaDaftar.pick({ email: true, password: true });

type State = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

function formDataObject(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(
    Array.from(formData.entries()).filter(([, value]) => typeof value === "string")
  );
}

export async function daftar(_previousState: State, formData: FormData): Promise<State> {
  const hasil = SkemaDaftar.safeParse(formDataObject(formData));

  if (!hasil.success) {
    return {
      error: "Periksa kembali data pendaftaran.",
      fieldErrors: hasil.error.flatten().fieldErrors,
    };
  }

  try {
    await auth.api.signUpEmail({
      body: hasil.data,
      headers: await headers(),
    });
  } catch (error) {
    if (isAPIError(error)) {
      return { error: error.message || "Pendaftaran gagal." };
    }

    return { error: "Pendaftaran gagal." };
  }

  redirect("/dasbor");
}

export async function masuk(_previousState: State, formData: FormData): Promise<State> {
  const hasil = SkemaMasuk.safeParse(formDataObject(formData));

  if (!hasil.success) {
    return { error: "Email atau kata sandi salah." };
  }

  try {
    await auth.api.signInEmail({
      body: hasil.data,
      headers: await headers(),
    });
  } catch (error) {
    if (isAPIError(error)) {
      return { error: "Email atau kata sandi salah." };
    }

    return { error: "Email atau kata sandi salah." };
  }

  redirect("/dasbor");
}

export async function keluar(): Promise<void> {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    return;
  }

  redirect("/masuk");
}

export type { State as AuthActionState };
