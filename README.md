# ProxiJob — Web App

Plateforme de mise en relation entre **clients** et **prestataires de services locaux** (artisans). Recherche par distance, publication de demandes, messagerie instantanée, avis, favoris — un seul compte pour basculer entre l'espace Client et l'espace Artisan.

---

## 🚀 Déploiement & Production (Firebase)

- **URL de l'application déployée** : [https://proxyjob-2137d.web.app](https://proxyjob-2137d.web.app)
- **Console Firebase** : [https://console.firebase.google.com/project/proxyjob-2137d/overview](https://console.firebase.google.com/project/proxyjob-2137d/overview)
- **Projet Firebase** : `proxyjob-2137d`

---

## 🧱 Stack technique

| Couche | Technologie | Rôle |
|---|---|---|
| **Framework** | **Next.js 16** (App Router, React 19) | Web App moderne & responsive |
| **Langage** | **TypeScript** (mode strict) | Typage statique et robustesse |
| **Base Principale** | **Cloud Firestore** | Utilisateurs, missions/offres, artisans, catégories, avis |
| **Temps Réel** | **Firebase Realtime Database** | Messagerie instantanée (tchat) & présence en temps réel |
| **Style & UI** | **Tailwind CSS 4** | Design mobile-first, composants adaptatifs |
| **Hébergement** | **Firebase Hosting** | Distribution mondiale CDN & SSL automatique |

---

## 🔐 Sécurité & Bonnes pratiques

- **Règles Cloud Firestore** (`firestore.rules`) : contrôles d'accès stricts sur les documents utilisateurs, les profils artisans et les offres.
- **Règles Realtime Database** (`database.rules.json`) : isolation par canal de discussion et état de présence sécurisé.
- **Protection des entrées & XSS** : assainissement systématique des champs textuels et limitations de payload.
- **Sessions & Auth** : gestion sécurisée des jetons et authentification côté client et API.

---

## 📦 Commandes utiles

```bash
# Lancer le serveur de développement local
npm run dev

# Vérifier les types TypeScript
npm run typecheck

# Linter le code
npm run lint

# Compiler l'application pour la production
npm run build

# Déployer sur Firebase Hosting et synchroniser les règles
npx firebase deploy --only hosting,firestore:rules,database
```
