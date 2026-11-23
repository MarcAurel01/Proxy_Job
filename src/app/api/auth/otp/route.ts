import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { issueOtp, type OtpChannel } from "@/lib/otp";
import { dispatchOtp } from "@/lib/otp-provider";

export const dynamic = "force-dynamic";

/**
 * Génère et ENVOIE réellement un code OTP (email / téléphone).
 *
 * Sécurité :
 *  - rate limit : cooldown 60 s + quota 5 codes/heure (côté serveur).
 *  - en production, le code n'est JAMAIS renvoyé à l'API.
 *  - si aucun fournisseur n'est configuré (production), retourne une erreur
 *    explicite au lieu de prétendre que le code a été envoyé.
 */
export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const channel = String(body.channel ?? "") as OtpChannel;
  if (channel !== "email" && channel !== "phone") {
    return Response.json({ error: "Canal de vérification invalide." }, { status: 400 });
  }
  if (channel === "email" && !me.email) {
    return Response.json({ error: "Aucune adresse email associée." }, { status: 400 });
  }
  if (channel === "phone" && !me.phone) {
    return Response.json({ error: "Aucun numéro de téléphone associé." }, { status: 400 });
  }

  // 1. Génération avec rate limit (cooldown + quota).
  const issued = await issueOtp(me.id, channel);
  if (!issued.ok) {
    if (issued.reason === "cooldown") {
      return Response.json(
        { error: `Veuillez attendre ${issued.waitSeconds} s avant de redemander un code.` },
        { status: 429 }
      );
    }
    return Response.json(
      { error: "Trop de codes demandés. Réessayez dans une heure." },
      { status: 429 }
    );
  }

  // 2. Envoi réel via le fournisseur (ou mode test en développement).
  const contact = channel === "email" ? me.email : me.phone;
  const sent = await dispatchOtp(channel, contact, issued.code);
  if (!sent.ok) {
    return Response.json({ error: sent.error }, { status: 503 });
  }

  // 3. Réponse : jamais le code en production.
  const isProd = process.env.NODE_ENV === "production";
  return Response.json({
    ok: true,
    sentTo: contact,
    ...(isProd ? {} : { code: issued.code }),
  });
}
