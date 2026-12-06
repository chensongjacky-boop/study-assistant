import * as z from "zod/v4";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { body, HttpError, route } from "@/lib/api";
import { createSession, verifyPassword } from "@/lib/auth";

const Input = z.object({ email: z.string().transform((s) => s.trim().toLowerCase()), password: z.string() });

export const POST = route(
  async (req) => {
    const { email, password } = await body(req, Input);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (!user || !(await verifyPassword(password, user.passwordHash))) throw new HttpError(400, "邮箱或密码不正确");
    await createSession(user.id);
  },
  { auth: false },
);
