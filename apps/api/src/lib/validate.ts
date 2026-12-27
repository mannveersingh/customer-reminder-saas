import { HTTPException } from "hono/http-exception";
import type { Context } from "hono";
import type { z } from "zod";

// Parse the JSON body with a Zod schema. Throws a 400 with readable errors.
export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Invalid JSON" });
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const message = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new HTTPException(400, { message });
  }
  return result.data;
}
