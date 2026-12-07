import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/security/requestBody";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/lib/supabase/server";

const respond = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
async function currentUser() {
  const session = await createSupabaseServerClient();
  const { data, error } = await session.auth.getUser();
  return error ? null : data.user;
}
export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return respond({ ok: false, message: "Sign in." }, 401);
    const { data, error } = await createSupabaseAdminClient().from("feed_personalization_consent")
      .select("enabled").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    return respond({ ok: true, decided: Boolean(data), enabled: data?.enabled === true });
  } catch {
    return respond({ ok: false, message: "Couldn’t load personalization settings." }, 503);
  }
}
export async function PATCH(request: Request) {
  try {
    const user = await currentUser();
    if (!user) return respond({ ok: false, message: "Sign in." }, 401);
    const body = await readJsonObject(request, 256).catch(() => null);
    if (!body || Object.keys(body).length !== 1 || typeof body.enabled !== "boolean") {
      return respond({ ok: false, message: "Choose whether to personalize featured posts." }, 400);
    }
    const { error } = await createSupabaseAdminClient().rpc("set_feed_personalization", { p_actor: user.id, p_enabled: body.enabled });
    if (error) throw error;
    return respond({ ok: true, decided: true, enabled: body.enabled });
  } catch {
    return respond({ ok: false, message: "Couldn’t save your choice. Try again." }, 503);
  }
}
