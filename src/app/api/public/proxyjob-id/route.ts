import type { NextRequest } from "next/server";
import { adminAppCheck, adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  assertAllowedAdminOrigin,
  buildAdminCorsHeaders,
  handleAdminPreflight,
} from "@/lib/admin-http.server";
import { extractBearerToken } from "@/lib/admin-auth.server";
import { ensureFirestoreProxyjobIdServer } from "@/lib/proxyjob-id.server";
import { checkDistributedRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

/**
 * POST /api/public/proxyjob-id
 * Attribue exclusivement côté serveur (CSPRNG + transaction Firestore Admin SDK)
 * l'identifiant public permanent à 8 chiffres (`PJ-XXXXXXXX`) du membre authentifié.
 */
export async function POST(req: NextRequest) {
  const corsHeaders = buildAdminCorsHeaders(req);
  const ip = getClientIp(req);

  try {
    assertAllowedAdminOrigin(req);

    const ipLimit = await checkDistributedRateLimit(
      adminDb,
      `public:proxyjob-id:ip:${ip}`,
      30,
      60_000
    );
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Trop de requêtes d'attribution d'identifiant.",
        corsHeaders
      );
    }

    const token = extractBearerToken(req);
    if (!token) {
      return Response.json(
        { error: "Authentification requise.", code: "UNAUTHENTICATED" },
        { status: 401, headers: corsHeaders }
      );
    }

    if (process.env.FIREBASE_APPCHECK_ENFORCE === "true") {
      const appCheckToken = req.headers.get("x-firebase-appcheck")?.trim();
      if (!appCheckToken) {
        return Response.json(
          { error: "Jeton App Check requis.", code: "APPCHECK_REQUIRED" },
          { status: 403, headers: corsHeaders }
        );
      }
      await adminAppCheck.verifyToken(appCheckToken).catch(() => {
        throw new Error("APPCHECK_INVALID");
      });
    }

    const decoded = await adminAuth.verifyIdToken(token, true);
    const userLimit = await checkDistributedRateLimit(
      adminDb,
      `public:proxyjob-id:uid:${decoded.uid}`,
      10,
      60_000
    );
    if (!userLimit.allowed) {
      return rateLimitResponse(userLimit.retryAfterSeconds, undefined, corsHeaders);
    }

    const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
    if (userSnap.exists) {
      const uData = userSnap.data() as Record<string, unknown>;
      if (uData.banned === true || uData.deletedPermanent === true) {
        return Response.json(
          { error: "Compte désactivé.", code: "ACCOUNT_DISABLED" },
          { status: 403, headers: corsHeaders }
        );
      }
    }

    const proxyjobId = await ensureFirestoreProxyjobIdServer(decoded.uid, adminDb);
    return Response.json({ ok: true, proxyjobId }, { headers: corsHeaders });
  } catch (err) {
    if (err instanceof Error && err.message === "APPCHECK_INVALID") {
      return Response.json(
        { error: "Jeton App Check invalide.", code: "APPCHECK_INVALID" },
        { status: 403, headers: corsHeaders }
      );
    }
    const status =
      typeof err === "object" && err !== null && "status" in err && typeof (err as { status: unknown }).status === "number"
        ? (err as { status: number }).status
        : 401;
    const msg =
      status === 403 && err instanceof Error
        ? err.message
        : "Impossible d'attribuer l'identifiant ProxyJob.";
    return Response.json({ error: msg }, { status, headers: corsHeaders });
  }
}
