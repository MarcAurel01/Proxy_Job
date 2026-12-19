# ProxyJob Admin — Guide d'architecture, sécurité, exploitation et sauvegarde (Plan A sans Blaze)

## 1. Architecture de sécurité (Plan A)

ProxyJob Admin sépare strictement les données publiques, l'authentification utilisateur et les opérations d'administration privilégiées :

1. **Authentification & Rôles (`Firebase Custom Claims` + `adminRegistry`)**
   - Aucune inscription administrateur publique n'existe sur `/admin`.
   - Chaque membre administratif possède des Custom Claims Firebase signés (`admin: true`, `adminRole`, `claimsVersion`) synchronisés avec le document serveur `adminRegistry/{uid}` (verrouillé en écriture client par `firestore.rules`).
   - Les 5 rôles suivent le principe du moindre privilège dans `src/lib/admin-security.ts` :
     - `super_admin` : contrôle total, attribution/révocation des rôles, paramètres critiques, suppression définitive anonymisée, verrouillage d'urgence.
     - `admin` : gestion opérationnelle utilisateurs, signalements, prestations, lecture finance, configuration générale, lecture d'audit.
     - `moderator` : modération des signalements/prestations, avertissements et suspensions temporaires (aucun accès aux finances, ni aux coordonnées privées PII, ni aux rôles).
     - `support` : lecture utilisateurs (avec PII pour assistance) et examen des signalements (sans pouvoir clôturer un litige, suspendre, bannir, ni accéder aux finances).
     - `finance_manager` : gestion atomique des crédits, boosts, paiements et remboursements + lecture d'audit (sans accès à la modération ni aux rôles).

2. **MFA TOTP Serveur (sans forfait Blaze / Identity Platform)**
   - Implémentée dans `src/lib/admin-mfa.server.ts` : secret TOTP 160 bits chiffré au repos en **AES-256-GCM** dans `adminMfaSecrets/{uid}` (`allow read, write: if false;` dans `firestore.rules`).
   - QR Code généré **100 % localement** dans le navigateur via `qrcode` (jamais envoyé à un service externe).
   - 8 codes de secours à usage unique stockés exclusivement sous forme de condensats **scrypt** salés.
   - Protection anti-rejeu du pas TOTP et verrouillage temporaire automatique de 15 minutes après 5 tentatives invalides.
   - Sessions MFA signées HMAC-SHA256 (`adminMfaSessions`), conservées **strictement en mémoire JS côté navigateur** (jamais dans `localStorage`).

3. **Règles Firestore & Protection des opérations critiques**
   - `firestore.rules` bloque tout fallback hérité (`admins/{uid}` fermé en lecture/écriture) et interdit toute écriture client directe sur `adminRegistry`, `adminAuditLogs`, `adminMfaSecrets`, `adminMfaSessions`, `creditWallets`, `financialTransactions`, `boostOrders`, `payoutRequests`, `appConfig`, `appConfigPrivate`, `appConfigHistory`.
   - Réauthentification forte (`< 5 min`) exigée pour : gestion des rôles, verrouillage d'urgence, bannissement, suppression définitive, opérations financières et paramètres critiques.
   - Toutes les actions sont journalisées dans `adminAuditLogs` avec empreinte d'intégrité (`HMAC-SHA256` ou `SHA-256`).

---

## 2. Création du premier Super Administrateur (environnement de confiance)

Le compte doit d'abord exister dans Firebase Authentication avec une adresse e-mail réelle vérifiée (`emailVerified = true`). Exécutez ensuite en environnement serveur de confiance (avec `GOOGLE_APPLICATION_CREDENTIALS` ou `FIREBASE_SERVICE_ACCOUNT_KEY`) :

```powershell
node ./node_modules/tsx/dist/cli.mjs src/db/bootstrap-super-admin.ts --email="votre@email.com" --confirm=BOOTSTRAP_SUPER_ADMIN --allow-pending-mfa=true
```

À la première connexion sur `/admin`, l'assistant MFA affiche le QR Code TOTP local puis les 8 codes de récupération à conserver hors ligne.

---

## 3. Déploiement Plan A (Firebase Hosting + Serveur Next.js gratuit)

1. **Firebase Spark (Base, Auth, Règles, Hosting statique)** :
   - Déployer les règles Firestore : `firebase deploy --only firestore:rules`
   - Builder et déployer l'interface statique : `npm run build:hosting` puis `firebase deploy --only hosting`
2. **Backend `/api/admin/*` sans Blaze (ex. Vercel Hobby ou Render Node)** :
   - Déployer ce dépôt Next.js avec les variables d'environnement secrètes côté serveur uniquement :
     - `FIREBASE_SERVICE_ACCOUNT_KEY` (contenu JSON du compte de service Admin SDK)
     - `ADMIN_MFA_ENCRYPTION_KEY` (chaîne aléatoire >= 32 caractères pour chiffrer les secrets TOTP)
     - `ADMIN_AUDIT_HMAC_KEY` (clé aléatoire >= 32 caractères pour signer les journaux d'audit)
     - `ADMIN_ALLOWED_ORIGINS=https://proxyjob-2137d.web.app,https://proxyjob-2137d.firebaseapp.com`
   - Sur le build statique Firebase Hosting (`https://proxyjob-2137d.web.app`), définir `NEXT_PUBLIC_ADMIN_API_BASE_URL` vers l'URL HTTPS de votre déploiement serveur Next.js avant `npm run build:hosting`.

---

## 4. Sauvegarde, restauration et continuité

### Sauvegarde régulière (Firestore sans Blaze)
Planifiez (par tâche planifiée hebdomadaire ou quotidienne sur votre poste de confiance / GitHub Actions privé) une sauvegarde chiffrée des collections critiques via Firebase Admin SDK (`users`, `artisanProfiles`, `offers`, `proposals`, `reports`, `reviews`, `creditWallets`, `financialTransactions`, `appConfig`, `appConfigHistory`, `adminRegistry`, `adminAuditLogs`) :
- Conserver au minimum **7 sauvegardes quotidiennes**, **4 hebdomadaires** et **3 mensuelles** dans un stockage chiffré hors du dépôt Git.
- Ne jamais committer un export dans le dépôt ou dans `public/`.

### Procédure de test de restauration
1. Créer un projet Firebase de test séparé (ou démarrer l'émulateur Firestore local avec `cloud-firestore-emulator-v1.22.0.jar`).
2. Réimporter un échantillon complet de la sauvegarde dans l'environnement de test.
3. Vérifier l'intégrité des comptes (`uid`, `proxyjob_id`), des soldes (`creditWallets` vs somme `financialTransactions`) et des signatures du journal d'audit.
4. En cas d'incident de sécurité grave : ouvrir `/admin → Paramètres de sécurité` et déclencher le **Verrouillage d'urgence** (`LOCKDOWN_PROXYJOB_ADMIN`), puis effectuer une rotation des clés `ADMIN_MFA_ENCRYPTION_KEY`, `ADMIN_AUDIT_HMAC_KEY` et du compte de service Firebase.

---

## 5. Guide d'utilisation rapide de `/admin`

- **Vue d'ensemble** : suivi des inscriptions, prestations actives/terminées, signalements en attente et revenus (filtrable 7j / 30j / 90j).
- **Utilisateurs** : recherche instantanée par identifiant `PJ-XXXXXXXX`, filtrage par rôle ou statut, consultation des fiches et actions modération tracées.
- **Signalements** : tri par statut, notes internes d'équipe, avertissement ou suspension avec motif obligatoire.
- **Prestations** : détection des anomalies ; la clôture d'une prestation reste exclusivement déclenchée par le Client.
- **Finances** : consultation des portefeuilles et ajout atomique d'opérations (crédits, boosts, remboursements) sans altération du passé.
- **Configuration** : gestion des catégories, zones, annonces et tarifications historisées.
- **Administrateurs** : nomination et révocation immédiate des membres par le Super Administrateur.
- **Journal d'activité** : traçabilité immuable avec pastille de vérification d'intégrité cryptographique.
- **Paramètres de sécurité** : état de la session MFA/App Check, révocation volontaire et suspension d'urgence.
