import type { NextRequest } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  assertAllowedAdminOrigin,
  buildAdminCorsHeaders,
  handleAdminPreflight,
} from "@/lib/admin-http.server";
import { extractBearerToken } from "@/lib/admin-auth.server";
import { ensureFirestoreProxyjobIdServer } from "@/lib/proxyjob-id.server";
import { checkDistributedRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { isSyntheticPhoneEmail } from "@/lib/validation";

export const dynamic = "force-dynamic";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendWelcomeEmailViaResend(params: {
  to: string;
  name: string;
  proxyjobId: string;
}): Promise<{ sent: boolean; status: "sent" | "provider_not_configured" | "provider_error" }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.WELCOME_EMAIL_FROM?.trim() || "ProxyJob <onboarding@resend.dev>";
  if (!apiKey) {
    return { sent: false, status: "provider_not_configured" };
  }

  const safeName = escapeHtml(params.name || "Membre");
  const safeId = escapeHtml(params.proxyjobId);

  const html = `
<!DOCTYPE html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:20px;border:1px solid #e2e8f0;overflow:hidden;">
      <div style="padding:24px;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#ffffff;">
        <h1 style="margin:0;font-size:22px;font-weight:700;">Bienvenue sur ProxyJob !</h1>
        <p style="margin:6px 0 0;font-size:14px;opacity:0.92;">Votre compte est prêt et vérifié.</p>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;color:#334155;">
        <p style="margin-top:0;">Bonjour <strong>${safeName}</strong>,</p>
        <p>Merci d'avoir rejoint <strong>ProxyJob</strong>, la plateforme locale qui connecte clients et jobeurs en toute confiance.</p>
        <div style="margin:18px 0;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#1d4ed8;text-transform:uppercase;">Votre identifiant ProxyJob permanent</div>
          <div style="margin-top:4px;font-size:18px;font-weight:700;color:#0f172a;letter-spacing:0.04em;">${safeId}</div>
        </div>
        <p>Depuis votre compte, vous pouvez rechercher des jobeurs proches, publier des missions, échanger dans la messagerie sécurisée et gérer vos préférences.</p>
        <p style="margin:22px 0;">
          <a href="https://proxyjob-2137d.web.app/client" style="display:inline-block;padding:12px 22px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:12px;font-weight:600;font-size:14px;">Ouvrir ProxyJob</a>
        </p>
        <p style="margin-bottom:0;font-size:12px;color:#64748b;">Pour toute question ou suggestion, rendez-vous dans Paramètres &gt; Avis et recommandations ou dans la rubrique Aide.</p>
      </div>
    </div>
  </body>
</html>`.trim();

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: `Bienvenue sur ProxyJob, ${params.name || "Membre"} !`,
        html,
      }),
    });
    if (!res.ok) {
      return { sent: false, status: "provider_error" };
    }
    return { sent: true, status: "sent" };
  } catch {
    return { sent: false, status: "provider_error" };
  }
}

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

/**
 * POST /api/public/welcome
 * Crée de façon idempotente la notification interne de bienvenue (`notifications/welcome_${uid}`)
 * et tente l'envoi de l'e-mail de bienvenue (Resend si `RESEND_API_KEY` est configuré).
 */
export async function POST(req: NextRequest) {
  const corsHeaders = buildAdminCorsHeaders(req);
  const ip = getClientIp(req);

  try {
    assertAllowedAdminOrigin(req);

    const ipLimit = await checkDistributedRateLimit(
      adminDb,
      `public:welcome:ip:${ip}`,
      20,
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
      `public:welcome:uid:${decoded.uid}`,
      6,
      60_000
    );
    if (!uidLimit.allowed) {
      return rateLimitResponse(uidLimit.retryAfterSeconds, undefined, corsHeaders);
    }

    const userRef = adminDb.collection("users").doc(decoded.uid);
    const userSnap = await userRef.get();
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

    const proxyjobId = await ensureFirestoreProxyjobIdServer(decoded.uid, adminDb);
    const displayName =
      typeof userData.name === "string" && userData.name.trim()
        ? userData.name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80)
        : "Membre";
    const nowIso = new Date().toISOString();

    // 1. Notification interne de bienvenue (idempotente et atomique : ID fixe welcome_${uid})
    const notifRef = adminDb.collection("notifications").doc(`welcome_${decoded.uid}`);
    let notificationCreated = false;
    try {
      await notifRef.create({
        userId: decoded.uid,
        senderId: "system",
        type: "system",
        content: `Bienvenue sur ProxyJob, ${displayName} ! Votre identifiant officiel est ${proxyjobId}. Découvrez les fonctionnalités dans la rubrique Aide.`,
        link: "/aide",
        read: false,
        createdAt: nowIso,
      });
      notificationCreated = true;
    } catch (createErr) {
      const code =
        typeof createErr === "object" && createErr !== null && "code" in createErr
          ? (createErr as { code: unknown }).code
          : undefined;
      if (code !== 6 && code !== "already-exists") {
        throw createErr;
      }
    }

    // 2. E-mail de bienvenue (idempotent via users/{uid}.welcomeEmailSentAt)
    let emailStatus: "already_sent" | "no_verified_email" | "sent" | "provider_not_configured" | "provider_error" =
      "no_verified_email";

    if (userData.welcomeEmailSentAt) {
      emailStatus = "already_sent";
    } else if (hasVerifiedEmail && decoded.email) {
      const mailRes = await sendWelcomeEmailViaResend({
        to: decoded.email,
        name: displayName,
        proxyjobId,
      });
      emailStatus = mailRes.status;
      if (mailRes.sent) {
        await userRef.set({ welcomeEmailSentAt: nowIso }, { merge: true });
      }
    }

    return Response.json(
      {
        ok: true,
        notificationCreated,
        emailStatus,
        proxyjobId,
      },
      { headers: corsHeaders }
    );
  } catch (err) {
    const status =
      typeof err === "object" && err !== null && "status" in err && typeof (err as { status: unknown }).status === "number"
        ? (err as { status: number }).status
        : 401;
    return Response.json(
      { error: "Impossible d'envoyer le message de bienvenue." },
      { status, headers: corsHeaders }
    );
  }
}
