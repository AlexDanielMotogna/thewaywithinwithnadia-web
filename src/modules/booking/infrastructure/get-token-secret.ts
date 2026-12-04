import "server-only";
import config from "@payload-config";
import { getPayload } from "payload";

/**
 * Payload's derived secret. Room links are signed with it (not with
 * PAYLOAD_SECRET directly) because the Tracks access rule, which runs
 * inside Payload, can only reach `payload.secret`.
 */
export async function getTokenSecret(): Promise<string> {
  const payload = await getPayload({ config });
  return payload.secret;
}
