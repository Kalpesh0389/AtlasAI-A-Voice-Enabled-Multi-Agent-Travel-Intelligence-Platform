import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

const inflightEnsure = new Map<string, Promise<ProfileRow | null>>();

export function deriveDefaultProfileName(
  user: Pick<User, "email" | "user_metadata">,
): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const raw =
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (user.email ? user.email.split("@")[0] : "");
  return raw || "";
}

/**
 * Fetches the authenticated user's profile row using maybeSingle() so missing
 * rows never trigger PostgREST HTTP 406 errors. When no row exists yet, inserts
 * a baseline row via race-safe upsert and returns it.
 */
export async function ensureOwnProfile(
  user: Pick<User, "id" | "email" | "user_metadata">,
): Promise<ProfileRow | null> {
  const pending = inflightEnsure.get(user.id);
  if (pending) return pending;

  const task = (async (): Promise<ProfileRow | null> => {
    const { data: existing, error: selectError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (selectError) {
      throw new Error(selectError.message);
    }
    if (existing) {
      return existing;
    }

    const defaultName = deriveDefaultProfileName(user);
    const { data: upserted, error: upsertError } = await supabase
      .from("profiles")
      .upsert(
        { id: user.id, name: defaultName },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("*")
      .maybeSingle();

    if (upsertError) {
      const { data: retry } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      if (retry) return retry;
      throw new Error(upsertError.message);
    }

    if (upserted) return upserted;

    const { data: refetched } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    return refetched ?? null;
  })().finally(() => {
    inflightEnsure.delete(user.id);
  });

  inflightEnsure.set(user.id, task);
  return task;
}

/**
 * Persists a partial profile update via upsert so writes succeed even when
 * the user's profile row has not been created yet.
 */
export async function upsertOwnProfile(
  user: Pick<User, "id" | "email" | "user_metadata">,
  patch: Omit<ProfileUpdate, "id">,
): Promise<void> {
  const existing = await ensureOwnProfile(user);
  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      name: patch.name ?? existing?.name ?? deriveDefaultProfileName(user),
      ...patch,
    },
    { onConflict: "id" },
  );

  if (error) {
    throw new Error(error.message);
  }
}
