import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createSession, publicUser } from "@/lib/auth";
import { getUserSpaces } from "@/lib/spaces";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { email, password } = body ?? {};
  if (!email || !password) {
    return Response.json({ error: "Email et mot de passe requis." }, { status: 400 });
  }
  const user = (
    await db.select().from(users).where(eq(users.email, String(email).toLowerCase().trim())).limit(1)
  )[0];
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash))) {
    return Response.json({ error: "Email ou mot de passe incorrect." }, { status: 401 });
  }
  const token = await createSession(user.id);
  const spaces = await getUserSpaces(user.id);
  return Response.json({ user: publicUser(user), token, spaces });
}
