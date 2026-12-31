import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { formatKm, haversineKm } from "../src/lib/distance";
import { lookupCityCoords } from "../src/lib/geo";
import { safeDownloadFilename, validatePhone } from "../src/lib/validation";

const root = process.cwd();
let passed = 0;

function check(label: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${label}`);
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

// 1. Hygiène Git & absence de secrets suivis
check("Aucun fichier sensible (.env.local, adminsdk, .pem, .key) suivi dans Git", () => {
  const tracked = execSync("git ls-files", { encoding: "utf8" }).split(/\r?\n/);
  const bad = tracked.filter((f) =>
    /(\.env($|\.(?!example))|adminsdk.*\.json$|\.pem$|\.key$|service.?account|vercel\.json)/i.test(f)
  );
  assert.deepEqual(bad, [], `Fichiers sensibles suivis : ${bad.join(", ")}`);
});

// 2. Absence de sinks XSS / eval / secrets codés en dur / imports server-only côté client
const srcFiles = walkFiles(path.join(root, "src")).filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f));

check("Aucun sink XSS/eval dangereux dans src/", () => {
  const hits: string[] = [];
  for (const file of srcFiles) {
    const txt = fs.readFileSync(file, "utf8");
    if (/dangerouslySetInnerHTML|outerHTML|document\.write|\beval\s*\(|new\s+Function\s*\(/.test(txt)) {
      hits.push(path.relative(root, file));
    }
  }
  assert.deepEqual(hits, [], `Sinks dangereux : ${hits.join(", ")}`);
});

check("Aucun secret codé en dur dans src/", () => {
  const hits: string[] = [];
  const pattern =
    /AIza[0-9A-Za-z_-]{30,}|BEGIN (?:RSA |EC |)PRIVATE KEY|GOCSPX-[0-9A-Za-z_-]+|sk_live_|sk_test_|ghp_[0-9A-Za-z]{20,}|vcp_[0-9A-Za-z]{20,}/;
  for (const file of srcFiles) {
    const txt = fs.readFileSync(file, "utf8");
    if (pattern.test(txt)) hits.push(path.relative(root, file));
  }
  assert.deepEqual(hits, [], `Secrets potentiels : ${hits.join(", ")}`);
});

check("Aucun import firebase-admin / .server dans un fichier 'use client'", () => {
  const hits: string[] = [];
  for (const file of srcFiles) {
    const txt = fs.readFileSync(file, "utf8");
    if (/^["']use client["']/.test(txt.trimStart()) && /firebase-admin|\.server["']/.test(txt)) {
      hits.push(path.relative(root, file));
    }
  }
  assert.deepEqual(hits, [], `Imports serveur dans client : ${hits.join(", ")}`);
});

// 3. Configuration production durable (.env.local)
check("NEXT_PUBLIC_ADMIN_API_BASE_URL configuré si .env.local existe", () => {
  const envLocal = path.join(root, ".env.local");
  if (!fs.existsSync(envLocal)) return;
  const txt = fs.readFileSync(envLocal, "utf8");
  assert.match(
    txt,
    /^NEXT_PUBLIC_ADMIN_API_BASE_URL=https:\/\/.+$/m,
    "NEXT_PUBLIC_ADMIN_API_BASE_URL manquant dans .env.local (provoque 'Serveur API Admin requis')."
  );
});

// 4. Règles RTDB présence en ligne (empêche la régression HTTP 401)
check("database.rules.json autorise explicitement online et lastSeen", () => {
  const rules = JSON.parse(fs.readFileSync(path.join(root, "database.rules.json"), "utf8"));
  const node = rules?.rules?.presence?.$userId;
  assert.ok(node?.online, "Clé online manquante dans database.rules.json");
  assert.ok(node?.lastSeen, "Clé lastSeen manquante dans database.rules.json");
});

// 5. Invariants UI durables (PageHeroHeader + sidebar PC sur /profil)
const heroPages = [
  "src/app/auth/page.tsx",
  "src/app/notifications/page.tsx",
  "src/app/profil/page.tsx",
  "src/app/parametres/page.tsx",
  "src/app/parametres/avis/page.tsx",
  "src/app/client/favoris/page.tsx",
  "src/app/client/recherche/page.tsx",
  "src/app/artisan/offres/page.tsx",
  "src/app/artisan/profil/page.tsx",
];
check("PageHeroHeader présent sur toutes les pages clés (y compris /auth) et en-tête hero sur /messagerie", () => {
  for (const rel of heroPages) {
    const txt = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(txt, /PageHeroHeader/, `PageHeroHeader manquant dans ${rel}`);
  }
  const msgTxt = fs.readFileSync(path.join(root, "src/app/messagerie/page.tsx"), "utf8");
  assert.match(msgTxt, /bg-gradient-to-br from-client-600/, "En-tête hero manquant dans messagerie");
});

check("Barre de navigation verticale PC (AppShell) active sur /profil", () => {
  const txt = fs.readFileSync(path.join(root, "src/app/profil/page.tsx"), "utf8");
  assert.match(txt, /<AppShell\b[^>]*allowAnySpace[^>]*hideHeader/, "AppShell manquant sur /profil");
});

// 6. Proximité missions & localisation
check("listOffers inclut le repli lookupCityCoords(r.city)", () => {
  const txt = fs.readFileSync(path.join(root, "src/lib/firebase-data.ts"), "utf8");
  assert.match(txt, /lookupCityCoords\(r\.city\)/, "Repli lookupCityCoords(r.city) manquant dans listOffers");
});

check("Calculs géographiques haversineKm, formatKm et lookupCityCoords valides", () => {
  const cotonou = lookupCityCoords("Cotonou");
  const calavi = lookupCityCoords("Abomey-Calavi");
  const abidjan = lookupCityCoords("Abidjan");
  const paris = lookupCityCoords("Paris");
  assert.ok(cotonou && calavi && abidjan && paris, "Villes clés introuvables");
  const dLocal = haversineKm(cotonou.lat, cotonou.lng, calavi.lat, calavi.lng);
  assert.ok(dLocal > 5 && dLocal < 25, `Distance Cotonou-Calavi incohérente: ${dLocal}`);
  const dIntl = haversineKm(cotonou.lat, cotonou.lng, paris.lat, paris.lng);
  assert.ok(dIntl > 4500 && dIntl < 5000, `Distance Cotonou-Paris incohérente: ${dIntl}`);
  assert.equal(formatKm(0.45), "450 m");
  assert.equal(formatKm(3.46), "3.5 km");
  assert.equal(formatKm(18.2), "18 km");
});

// 7. Sécurité téléphone international & téléchargement de document
check("validatePhone refuse les numéros locaux ambigus 0... et factices, et accepte E.164", () => {
  assert.equal(validatePhone("0197000000").ok, false);
  assert.equal(validatePhone("0612345678").ok, false);
  assert.equal(validatePhone("+33 6 12 34 56 78").ok, false);
  assert.equal(validatePhone("+229 01 97 45 62 18").ok, true);
  assert.equal(validatePhone("+225 07 41 52 63 74").ok, true);
  assert.equal(validatePhone("+33 6 45 78 90 12").ok, true);
});

check("safeDownloadFilename bloque la traversée de chemin et les caractères bidi", () => {
  assert.equal(safeDownloadFilename("Devis 2026.pdf"), "Devis 2026.pdf");
  assert.equal(safeDownloadFilename("../../etc/passwd"), "_._etc_passwd");
  assert.equal(safeDownloadFilename("\u202Efacture.pdf"), "facture.pdf");
  assert.equal(safeDownloadFilename("///"), "document");
});

check("Module Avis & recommandations + graphe illimité présents", () => {
  const rulesTxt = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  assert.match(rulesTxt, /match \/appFeedback\/\{feedbackId\}/, "Règle appFeedback manquante dans firestore.rules");
  const dashTxt = fs.readFileSync(path.join(root, "src/lib/admin-ops.server.ts"), "utf8");
  assert.match(dashTxt, /resolveDashboardPeriod/, "resolveDashboardPeriod manquant dans admin-ops.server.ts");
  assert.match(dashTxt, /listAdminFeedback/, "listAdminFeedback manquant dans admin-ops.server.ts");
});

check("Centre Notifications Admin + Bienvenue serveur présents", () => {
  const opsTxt = fs.readFileSync(path.join(root, "src/lib/admin-ops.server.ts"), "utf8");
  assert.match(opsTxt, /getAdminNotifications/, "getAdminNotifications manquant");
  assert.match(opsTxt, /markAdminNotificationsRead/, "markAdminNotificationsRead manquant");
  assert.ok(fs.existsSync(path.join(root, "src/app/api/admin/notifications/route.ts")));
  assert.ok(fs.existsSync(path.join(root, "src/app/api/public/welcome/route.ts")));
  const shellTxt = fs.readFileSync(path.join(root, "src/components/AppShell.tsx"), "utf8");
  assert.match(shellTxt, /triggerWelcomeOnce/, "triggerWelcomeOnce non branché dans AppShell");
});

check("Notifications temps réel, SW, manifest PWA et pop-up installation présents", () => {
  assert.ok(fs.existsSync(path.join(root, "public/manifest.webmanifest")), "manifest.webmanifest manquant");
  assert.ok(fs.existsSync(path.join(root, "public/sw.js")), "public/sw.js manquant");
  assert.ok(fs.existsSync(path.join(root, "public/icons/icon-192.png")), "icon-192.png manquante");
  assert.ok(fs.existsSync(path.join(root, "public/icons/icon-512.png")), "icon-512.png manquante");
  assert.ok(fs.existsSync(path.join(root, "public/icons/icon-maskable-512.png")), "icon-maskable-512.png manquante");
  assert.ok(
    fs.existsSync(path.join(root, "src/app/api/public/account-event/route.ts")),
    "Route /api/public/account-event manquante"
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone", "manifest display doit être standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, "manifest icons incomplet");

  const swTxt = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
  assert.match(swTxt, /sanitizeInternalUrl/, "public/sw.js doit sanitiser les URLs notificationclick");
  assert.match(swTxt, /notificationclick/, "public/sw.js doit gérer notificationclick");

  const pwaTxt = fs.readFileSync(path.join(root, "src/components/PwaInstallPrompt.tsx"), "utf8");
  assert.match(pwaTxt, /beforeinstallprompt/, "PwaInstallPrompt doit capturer beforeinstallprompt");
  assert.match(pwaTxt, /appinstalled/, "PwaInstallPrompt doit écouter appinstalled");
  assert.match(pwaTxt, /startsWith\("\/auth"\)/, "PwaInstallPrompt ne doit pas masquer /auth");

  const fbDataTxt = fs.readFileSync(path.join(root, "src/lib/firebase-data.ts"), "utf8");
  assert.match(fbDataTxt, /"message",\s*\n\s*previewText/, "sendMessage doit créer une notification message");

  const shellTxt = fs.readFileSync(path.join(root, "src/components/AppShell.tsx"), "utf8");
  assert.match(shellTxt, /onSnapshot/, "AppShell doit écouter les notifications en temps réel");
  assert.match(shellTxt, /showDeviceNotification/, "AppShell doit afficher les notifications sur l'appareil");

  const layoutTxt = fs.readFileSync(path.join(root, "src/app/layout.tsx"), "utf8");
  assert.match(layoutTxt, /manifest:\s*"\/manifest\.webmanifest"/, "layout.tsx doit déclarer le manifest");
  assert.match(layoutTxt, /PwaInstallPrompt/, "layout.tsx doit monter PwaInstallPrompt");
});

console.log(`\nALL_APP_INVARIANTS_PASSED (${passed}/${passed})`);
