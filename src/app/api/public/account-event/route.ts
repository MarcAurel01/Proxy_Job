import type { NextRequest } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  assertAllowedAdminOrigin,
  buildAdminCorsHeaders,
  handleAdminPreflight,
} from "@/lib/admin-http.server";
import { extractBearerToken } from "@/lib/admin-auth.server";
import { checkDistributedRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { isSyntheticPhoneEmail, sanitizeText } from "@/lib/validation";

export const dynamic = "force-dynamic";

type AllowedEvent =
  | "email_change_requested"
  | "phone_changed"
  | "phone_verified"
  | "password_reset_requested"
  | "profile_updated";

const EVENT_COPY = new Map<
  AllowedEvent,
  { content: (detail?: string) => string; link: string }
>([
  [
    "email_change_requested",
    {
      content: (detail) =>
        detail
          ? `Demande de changement d'adresse e-mail vers ${detail}. Vérifiez votre boîte mail pour confirmer. Si ce n'est pas vous, changez votre mot de passe.`
          : "Une demande de changement d'adresse e-mail a été effectuée sur votre compte. Si ce n'est pas vous, sécurisez votre compte.",
      link: "/parametres/email",
    },
  ],
  [
    "phone_changed",
    {
      content: (detail) =>
        detail
          ? `Votre numéro de téléphone a été mis à jour (${detail}). Si vous n'êtes pas à l'origine de ce changement, contactez le support.`
          : "Votre numéro de téléphone a été retiré ou modifié sur votre compte.",
      link: "/parametres/telephone",
    },
  ],
  [
    "phone_verified",
    {
      content: (detail) =>
        detail
          ? `Votre numéro de téléphone ${detail} est désormais vérifié par SMS.`
          : "Votre numéro de téléphone a été vérifié par SMS avec succès.",
      link: "/parametres/telephone",
    },
  ],
  [
    "password_reset_requested",
    {
      content: () =>
        "Un lien de réinitialisation de mot de passe a été demandé pour votre compte. Si vous n'en êtes pas l'auteur, ignorez l'e-mail reçu.",
      link: "/securite",
    },
  ],
  [
    "profile_updated",
    {
      content: () => "Les informations de votre profil ProxyJob ont été mises à jour.",
      link: "/parametres/profil",
    },
  ],
]);

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

/**
 * POST /api/public/account-event
 * Crée une notification officielle `type: "system"` côté serveur pour informer
 * l'utilisateur des changements importants sur son compte (e-mail, téléphone, mot de passe, profil).
 */
export async function POST(req: NextRequest) {
  const corsHeaders = buildAdminCorsHeaders(req);
  const ip = getClientIp(req);

  try {
    assertAllowedAdminOrigin(req);

    const ipLimit = await checkDistributedRateLimit(
      adminDb,
      `public:account-event:ip:${ip}`,
      30,
      60_000
    );
    if (!ipLimit.allowed) {
      return rateLimitResponse(ipLimit.retryAfterSeconds, undefined, corsHeaders);
    }

    const token = extractBearerToken(req);
    if (!token) {
      return Response.json(
        { error: "Authentification requise.", code: "UNAUTHENTICATED" },
        { status: 401, headers: corsHeaders }
      );
    }

    const decoded = await adminAuth.verifyIdToken(token, true);
    const hasVerifiedEmail =
      Boolean(decoded.email) &&
      !isSyntheticPhoneEmail(decoded.email) &&
      decoded.email_verified === true;
    const hasVerifiedPhone = Boolean(decoded.phone_number);

    if (!hasVerifiedEmail && !hasVerifiedPhone) {
      return Response.json(
        { ok: false, skipped: "unverified_account" },
        { status: 200, headers: corsHeaders }
      );
    }

    const uidLimit = await checkDistributedRateLimit(
      adminDb,
      `public:account-event:uid:${decoded.uid}`,
      12,
      60_000
    );
    if (!uidLimit.allowed) {
      return rateLimitResponse(uidLimit.retryAfterSeconds, undefined, corsHeaders);
    }

    const rawBody = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const eventName = typeof rawBody?.event === "string" ? rawBody.event.trim() : "";
    const copy = EVENT_COPY.get(eventName as AllowedEvent);
    if (!copy) {
      return Response.json(
        { error: "Événement non autorisé.", code: "INVALID_EVENT" },
        { status: 400, headers: corsHeaders }
      );
    }

    const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
    if (!userSnap.exists) {
      return Response.json(
        { ok: false, skipped: "user_not_found" },
        { status: 200, headers: corsHeaders }
      );
    }
    const userData = userSnap.data() as Record<string, unknown>;
    if (userData.banned === true || userData.deletedPermanent === true) {
      return Response.json(
        { error: "Compte désactivé.", code: "ACCOUNT_DISABLED" },
        { status: 403, headers: corsHeaders }
      );
    }

    const safeDetail =
      typeof rawBody?.detail === "string" && rawBody.detail.trim()
        ? sanitizeText(rawBody.detail.replace(/[\r\n\t]+/g, " "), 120)
        : undefined;

    await adminDb.collection("notifications").add({
      userId: decoded.uid,
      senderId: "system",
      type: "system",
      content: copy.content(safeDetail),
      link: copy.link,
      read: false,
      createdAt: new Date().toISOString(),
    });

    return Response.json({ ok: true, event: eventName }, { headers: corsHeaders });
  } catch (err) {
    const status =
      typeof err === "object" &&
      err !== null &&
      "status" in err &&
      typeof (err as { status: unknown }).status === "number"
        ? (err as { status: number }).status
        : 401;
    return Response.json(
      { error: "Impossible d'enregistrer la notification de compte." },
      { status, headers: corsHeaders }
    );
  }
}
