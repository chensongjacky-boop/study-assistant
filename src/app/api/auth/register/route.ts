import * as z from "zod/v4";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { body, HttpError, route } from "@/lib/api";
import { createSession, hashPassword } from "@/lib/auth";

const Input = z.object({
  email: z.email({ message: "邮箱格式不正确" }).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, { message: "密码至少 8 位" }).max(200),
});

export const POST = route(
  async (req) => {
    const { email, password } = await body(req, Input);
    const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
    if (exists) throw new HttpError(400, "这个邮箱已经注册过了");
    const [user] = await db
      .insert(schema.users)
      .values({ email, passwordHash: await hashPassword(password) })
      .returning({ id: schema.users.id });
    await createSession(user.id);
  },
  { auth: false },
);
