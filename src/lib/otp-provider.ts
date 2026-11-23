import type { OtpChannel } from "@/lib/otp";

/**
 * Architecture des fournisseurs d'envoi OTP (email / SMS).
 *
 * Variables d'environnement :
 *   OTP_EMAIL_PROVIDER  (ex. "smtp" | "resend" | "none")
 *   OTP_SMS_PROVIDER    (ex. "twilio" | "none")
 *
 * Règles :
 *  - En développement : mode test (le code est journalisé et renvoyé à l'UI).
 *  - En production    : si aucun fournisseur n'est configuré pour le canal,
 *    l'envoi est REFUSÉ avec une erreur explicite — on ne prétend jamais avoir
 *    envoyé un code qui ne l'a pas été.
 *  - Les adaptateurs réels (SMTP, Resend, Twilio…) se branchent ici.
 */

const EMAIL_PROVIDER = process.env.OTP_EMAIL_PROVIDER ?? "";
const SMS_PROVIDER = process.env.OTP_SMS_PROVIDER ?? "";

export type ProviderResult = { ok: true } | { ok: false; error: string };

/**
 * Envoie le code OTP vers le contact cible.
 * Retourne toujours une erreur explicite en cas d'impossibilité.
 */
export async function dispatchOtp(
  channel: OtpChannel,
  contact: string,
  code: string
): Promise<ProviderResult> {
  // ── Développement : mode test ──
  if (process.env.NODE_ENV !== "production") {
    console.log(`[OTP-DEV] ${channel === "email" ? "Email" : "SMS"} → ${contact} : code ${code}`);
    return { ok: true };
  }

  // ── Production : fournisseur obligatoire ──
  const provider = channel === "email" ? EMAIL_PROVIDER : SMS_PROVIDER;
  if (!provider) {
    const envVar = channel === "email" ? "OTP_EMAIL_PROVIDER" : "OTP_SMS_PROVIDER";
    return {
      ok: false,
      error: `Aucun fournisseur d'envoi ${channel === "email" ? "email" : "SMS"} configuré (${envVar}).`,
    };
  }

  // ── Point d'intégration des adaptateurs réels ──
  // Exemples :
  //   if (provider === "smtp")   return sendViaSmtp(contact, code);
  //   if (provider === "resend") return sendViaResend(contact, code);
  //   if (provider === "twilio") return sendViaTwilio(contact, code);
  return {
    ok: false,
    error: `Fournisseur ${channel === "email" ? "email" : "SMS"} « ${provider} » configuré mais non implémenté.`,
  };
}
