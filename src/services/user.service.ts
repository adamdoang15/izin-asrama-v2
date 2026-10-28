import { supabase } from "@/lib/supabase";
import { redis } from "@/lib/ratelimit";
import { jakartaDateParts } from "@/lib/format";
import type { Database } from "@/types/database.types";
import type { UserRow } from "@/lib/types";

type InsertUser = Database["public"]["Tables"]["users"]["Insert"];
type UpdateUser = Database["public"]["Tables"]["users"]["Update"];

export async function getUserByUsername(username: string): Promise<UserRow | null> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("username", username)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    console.error("Gagal mengambil user by username:", error.message);
    return null;
  }
  return data;
}

export async function getUserById(id: number): Promise<UserRow | null> {
  const cacheKey = `cache:user:${id}`;
  if (redis) {
    try {
      const cached = await redis.get<UserRow>(cacheKey);
      if (cached) return cached;
    } catch (err) {
      console.warn("[Redis] getUserById get failed:", err);
    }
  }

  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    console.error("Gagal mengambil user by id:", error.message);
    return null;
  }

  if (data && redis) {
    redis.set(cacheKey, data, { ex: 120 }).catch(() => {});
  }

  return data;
}

export async function getAllUsers(): Promise<UserRow[]> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .order("role", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    console.error("Gagal mengambil semua users:", error.message);
    return [];
  }
  return data ?? [];
}

export async function checkUsernameExists(username: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("users")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (error) {
    console.error("Gagal mengecek username:", error.message);
    return false;
  }
  return !!data;
}

export async function createUser(payload: InsertUser): Promise<{ error?: string }> {
  const { error } = await supabase.from("users").insert(payload);
  if (error) {
    return { error: `Gagal membuat akun: ${error.message}` };
  }
  return {};
}

export async function updateUser(id: number, payload: UpdateUser): Promise<{ error?: string }> {
  const { error } = await supabase.from("users").update(payload).eq("id", id);
  if (error) {
    return { error: `Gagal memperbarui akun: ${error.message}` };
  }
  if (redis) {
    redis.del(`cache:user:${id}`).catch(() => {});
  }
  return {};
}

export async function toggleUserStatus(id: number, newStatus: boolean): Promise<{ error?: string }> {
  const { error } = await supabase
    .from("users")
    .update({ is_active: newStatus, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    return { error: `Gagal mengubah status akun: ${error.message}` };
  }
  if (redis) {
    redis.del(`cache:user:${id}`).catch(() => {});
  }
  return {};
}

export async function syncBlacklistStatus(): Promise<void> {
  const { year, month, day } = jakartaDateParts();
  const todayStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const { error } = await supabase
    .from("users")
    .update({
      is_blacklisted: false,
      blacklist_reason: null,
      blacklist_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq("is_blacklisted", true)
    .not("blacklist_until", "is", null)
    .lt("blacklist_until", todayStr);

  if (error) {
    // eslint-disable-next-line no-console
    console.error("Gagal menyinkronkan status blacklist otomatis:", error.message);
  }
}

export async function toggleBlacklistStatus(
  id: number,
  isBlacklisted: boolean,
  reason?: string | null,
  blacklistUntil?: string | null
): Promise<{ error?: string }> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("users")
    .update({
      is_blacklisted: isBlacklisted,
      blacklist_reason: isBlacklisted ? reason ?? null : null,
      blacklist_until: isBlacklisted ? blacklistUntil ?? null : null,
      blacklisted_at: isBlacklisted ? now : null,
      updated_at: now,
    })
    .eq("id", id);

  if (error) {
    return { error: `Gagal mengubah status blacklist: ${error.message}` };
  }
  if (redis) {
    redis.del(`cache:user:${id}`).catch(() => {});
  }
  return {};
}

