import { db } from "@/db";
import { notifications } from "@/db/schema";

export async function notify(
  userId: string,
  type: string,
  content: string,
  link?: string
): Promise<void> {
  try {
    await db.insert(notifications).values({ userId, type, content, link: link ?? "" });
  } catch {
    // notifications are best-effort
  }
}
