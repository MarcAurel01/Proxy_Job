import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  runTransaction,
  increment,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { auth, firestore } from "./firebase";
import {
  waitForAuthUser,
  getCurrentUserFirebase,
  getCachedUserDoc,
  invalidateUserSessionCache,
  isUserRecordBlocked,
  logoutFirebase,
  resetPasswordFirebase,
  updateEmailFirebase,
  updateUserProfileFirebase,
  updateGeoFirebase,
  activateSpaceFirebase,
  type ArtisanProfileDoc,
  type UserDoc,
} from "./firebase-service";
import { AUTRES, isStandardCategory } from "./constants";
import { haversineKm } from "./distance";
import {
  isValidGeoPoint,
  lookupCityCoords,
  nearestKnownCity,
  resolveOptionalCoords,
  reverseGeocodeCoords,
  roundPublicCoord,
} from "./geo";
import { sanitizeText, validateDocumentAttachment, validateImageUrl } from "./validation";
import { matchesCategoryFilter, matchesSearchQuery } from "./search";
import {
  isProxyjobIdSearchQuery,
  isValidProxyjobId,
  normalizeProxyjobIdSearch,
} from "./proxyjob-id";
import type {
  ArtisanListItem,
  ChatMessageKind,
  Conversation,
  OfferItem,
  OfferStatus,
  PortfolioItem,
  ProposalItem,
  ReviewItem,
} from "./types";

type JsonBody = Record<string, unknown>;

async function requireUser(): Promise<{ uid: string; doc: UserDoc }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");
  const userDoc = await getCachedUserDoc(fbUser.uid);
  if (!userDoc) throw new Error("Profil utilisateur introuvable.");
  const blocked = isUserRecordBlocked(userDoc as unknown as Record<string, unknown>);
  if (blocked.blocked) {
    await logoutFirebase().catch(() => {});
    throw new Error(blocked.reason);
  }
  if (!isValidProxyjobId(userDoc.proxyjob_id)) {
    const me = await getCurrentUserFirebase();
    if (me?.user && isValidProxyjobId(me.user.proxyjob_id)) {
      return {
        uid: fbUser.uid,
        doc: { ...userDoc, proxyjob_id: me.user.proxyjob_id },
      };
    }
  }
  return { uid: fbUser.uid, doc: userDoc };
}

async function createNotif(userId: string, type: string, content: string, link: string, senderUid?: string) {
  try {
    const senderId = senderUid || auth.currentUser?.uid || "";
    const cleanContent = sanitizeText(content, 400);
    if (!senderId || !userId || userId === senderId || !cleanContent) return;
    const safeLink =
      typeof link === "string" && link.startsWith("/") && !link.startsWith("//")
        ? link.slice(0, 300)
        : "/notifications";
    await addDoc(collection(firestore, "notifications"), {
      userId,
      senderId,
      type,
      content: cleanContent,
      link: safeLink,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Notification non bloquante
  }
}

type PublicPeerInfo = {
  id: string;
  proxyjob_id: string;
  name: string;
  avatar: string;
  city: string;
  isArtisan: boolean;
  activity: string;
  completedJobs: number;
};

async function fetchPublicPeersMap(uids: string[]): Promise<Map<string, PublicPeerInfo>> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const map = new Map<string, PublicPeerInfo>();
  if (unique.length === 0) return map;

  await Promise.all(
    unique.map(async (targetUid) => {
      try {
        const [pubSnap, artSnap] = await Promise.all([
          getDoc(doc(firestore, "publicUsers", targetUid)).catch(() => null),
          getDoc(doc(firestore, "artisanProfiles", targetUid)).catch(() => null),
        ]);
        const pub = pubSnap?.exists()
          ? (pubSnap.data() as { proxyjob_id?: string; name?: string; avatar?: string | null; city?: string | null })
          : null;
        const art = artSnap?.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
        const pj = isValidProxyjobId(art?.proxyjob_id)
          ? art!.proxyjob_id!
          : isValidProxyjobId(pub?.proxyjob_id)
            ? pub!.proxyjob_id!
            : "";
        map.set(targetUid, {
          id: targetUid,
          proxyjob_id: pj,
          name: art?.name || art?.companyName || pub?.name || "Utilisateur ProxyJob",
          avatar: art?.avatar || pub?.avatar || "",
          city: art?.city || pub?.city || "",
          isArtisan: Boolean(art),
          activity: art?.activity || "",
          completedJobs: art?.completedJobs ?? 0,
        });
      } catch {
        // Ignoré
      }
    })
  );
  return map;
}

async function getFavoriteIds(uid: string): Promise<Set<string>> {
  const snap = await getDocs(query(collection(firestore, "favorites"), where("userId", "==", uid)));
  const set = new Set<string>();
  snap.forEach((d) => {
    const aId = (d.data() as { artisanId?: string }).artisanId;
    if (aId) set.add(aId);
  });
  return set;
}

async function fetchPublicProxyjobIds(uids: string[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  await Promise.all(
    unique.map(async (targetUid) => {
      try {
        const pubSnap = await getDoc(doc(firestore, "publicUsers", targetUid));
        if (pubSnap.exists()) {
          const pj = (pubSnap.data() as { proxyjob_id?: string }).proxyjob_id;
          if (isValidProxyjobId(pj)) {
            map.set(targetUid, pj);
            return;
          }
        }
        const artSnap = await getDoc(doc(firestore, "artisanProfiles", targetUid));
        if (artSnap.exists()) {
          const pj = (artSnap.data() as ArtisanProfileDoc).proxyjob_id;
          if (isValidProxyjobId(pj)) {
            map.set(targetUid, pj);
          }
        }
      } catch {
        // Ignoré
      }
    })
  );
  return map;
}

function toArtisanListItem(
  p: ArtisanProfileDoc,
  reviews: Array<{ artisanId: string; rating: number }>,
  favSet: Set<string>,
  viewerLat: number | null,
  viewerLng: number | null,
  opts?: { allowUnlocated?: boolean; viewerUid?: string; fallbackIdMap?: Map<string, string> }
): ArtisanListItem | null {
  const fallbackCity = !isValidGeoPoint(p.lat, p.lng) ? lookupCityCoords(p.city) : null;
  const artCoords = resolveOptionalCoords(
    p.lat,
    p.lng,
    fallbackCity?.lat,
    fallbackCity?.lng
  );
  if (!artCoords && !opts?.allowUnlocated) return null;

  const revs = reviews.filter((r) => r.artisanId === p.userId);
  const rating = revs.length ? revs.reduce((s, r) => s + r.rating, 0) / revs.length : 0;
  const resolvedCity =
    (p.city || "").trim() ||
    (artCoords ? nearestKnownCity(artCoords.lat, artCoords.lng, 30)?.city || "" : "");

  const resolvedProxyjobId = isValidProxyjobId(p.proxyjob_id)
    ? p.proxyjob_id
    : opts?.fallbackIdMap?.get(p.userId) || "";

  return {
    id: p.userId,
    proxyjob_id: resolvedProxyjobId,
    name: p.name || p.companyName || "Artisan",
    avatar: p.avatar || "",
    activity: p.activity || "Bricolage",
    entityType: p.entityType || "particulier",
    companyName: p.companyName || "",
    description: p.description || "",
    skills: p.skills || [],
    city: resolvedCity,
    lat: null,
    lng: null,
    distanceKm:
      viewerLat !== null && viewerLng !== null && artCoords
        ? haversineKm(viewerLat, viewerLng, artCoords.lat, artCoords.lng)
        : null,
    rating,
    reviewCount: revs.length,
    completedJobs: p.completedJobs ?? 0,
    // Nombre de vues strictement privé au propriétaire du profil
    views: opts?.viewerUid === p.userId ? p.views ?? 0 : 0,
    isFavorite: favSet.has(p.userId),
    availability: p.availability || { days: [], hours: "9h - 18h" },
  };
}

function parseRadiusParam(raw: string | null): number {
  const n = Number(raw || 25);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 25;
}

// ── Artisans ────────────────────────────────────────────────
async function listArtisans(searchParams: URLSearchParams) {
  const { uid, doc: me } = await requireUser();
  const category = searchParams.get("category") || "";
  const radius = parseRadiusParam(searchParams.get("radius"));
  const rawQ = (searchParams.get("q") || "").trim();
  const q = rawQ.toLowerCase();
  const qId = normalizeProxyjobIdSearch(rawQ);
  const isIdSearch = isProxyjobIdSearchQuery(rawQ);
  const viewer = resolveOptionalCoords(
    searchParams.get("lat"),
    searchParams.get("lng"),
    me.lat,
    me.lng
  );
  if (!viewer && !isIdSearch) {
    return { artisans: [], count: 0, locationRequired: true };
  }
  const sort = searchParams.get("sort") || "distance";

  const [artSnap, revSnap, favSet, exactLockSnap] = await Promise.all([
    getDocs(query(collection(firestore, "artisanProfiles"), limit(300))),
    getDocs(query(collection(firestore, "reviews"), limit(500))),
    getFavoriteIds(uid),
    qId ? getDoc(doc(firestore, "proxyjobIds", qId)).catch(() => null) : Promise.resolve(null),
  ]);

  const revs = revSnap.docs.map((d) => d.data() as { artisanId: string; rating: number });
  const rawProfiles = artSnap.docs
    .map((d) => d.data() as ArtisanProfileDoc)
    .filter((p) => p.visible !== false);

  // Recherche exacte O(1) via le verrou /proxyjobIds/{PJ-XXXXXXXX} si absent du lot initial
  if (qId && exactLockSnap?.exists()) {
    const lockUid = (exactLockSnap.data() as { uid?: string }).uid;
    if (lockUid && !rawProfiles.some((p) => p.userId === lockUid)) {
      const exactArtSnap = await getDoc(doc(firestore, "artisanProfiles", lockUid)).catch(() => null);
      if (exactArtSnap?.exists()) {
        const exactArt = exactArtSnap.data() as ArtisanProfileDoc;
        if (exactArt.visible !== false) {
          rawProfiles.unshift(exactArt);
        }
      }
    }
  }

  const missingIds = rawProfiles
    .filter((p) => !isValidProxyjobId(p.proxyjob_id))
    .map((p) => p.userId);
  const idMap = await fetchPublicProxyjobIds(missingIds);

  const list = rawProfiles
    .map((p) =>
      toArtisanListItem(p, revs, favSet, viewer?.lat ?? null, viewer?.lng ?? null, {
        allowUnlocated: isIdSearch,
        viewerUid: uid,
        fallbackIdMap: idMap,
      })
    )
    .filter((a): a is ArtisanListItem => a !== null)
    .filter((a) => {
      // Une recherche par identifiant PJ-XXXXXXXX cible le membre quelle que soit la distance
      if (isIdSearch) return true;
      return a.distanceKm !== null && a.distanceKm <= radius;
    })
    .filter((a) => matchesCategoryFilter(a.activity, category, isStandardCategory, AUTRES))
    .filter((a) => {
      if (!q) return true;
      if (qId && a.proxyjob_id === qId) return true;
      return matchesSearchQuery(
        [a.name, a.activity, a.companyName, a.description, a.city, a.proxyjob_id, a.skills],
        rawQ
      );
    });

  list.sort((a, b) =>
    sort === "rating"
      ? b.rating - a.rating || (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER)
      : (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER)
  );

  return { artisans: list, count: list.length, locationRequired: false };
}

async function getArtisanDetail(artisanId: string, searchParams: URLSearchParams) {
  const { uid, doc: me } = await requireUser();
  const viewer = resolveOptionalCoords(
    searchParams.get("lat"),
    searchParams.get("lng"),
    me.lat,
    me.lng
  );

  const artRef = doc(firestore, "artisanProfiles", artisanId);
  const artSnap = await getDoc(artRef);
  if (!artSnap.exists()) throw new Error("Artisan introuvable");
  const p = artSnap.data() as ArtisanProfileDoc;
  if (p.visible === false && artisanId !== uid) {
    throw new Error("Artisan introuvable");
  }

  // Incrémenter le compteur de vues profil (1 fois par session client, hors auto-visite)
  let addedView = 0;
  if (artisanId !== uid) {
    const viewKey = `pj_viewed_${uid}_${artisanId}`;
    let alreadyViewed = false;
    try {
      alreadyViewed = typeof window !== "undefined" && window.sessionStorage.getItem(viewKey) === "1";
    } catch {
      alreadyViewed = false;
    }
    if (!alreadyViewed) {
      try {
        const lockRef = doc(firestore, "artisanProfiles", artisanId, "viewerLocks", uid);
        const lockSnap = await getDoc(lockRef);
        if (!lockSnap.exists()) {
          const batch = writeBatch(firestore);
          batch.set(lockRef, {
            viewerId: uid,
            createdAt: new Date().toISOString(),
          });
          batch.update(artRef, { views: increment(1) });
          await batch.commit();
          addedView = 1;
          invalidateApiReadCache();
        }
        try {
          window.sessionStorage.setItem(viewKey, "1");
        } catch {
          // ignoré
        }
      } catch {
        // Non bloquant si règle/réseau indisponible
      }
    }
  }

  const [portSnap, revSnap, favSet, idMap] = await Promise.all([
    getDocs(query(collection(firestore, "portfolioItems"), where("artisanId", "==", artisanId))),
    getDocs(query(collection(firestore, "reviews"), where("artisanId", "==", artisanId))),
    getFavoriteIds(uid),
    isValidProxyjobId(p.proxyjob_id) ? Promise.resolve(new Map<string, string>()) : fetchPublicProxyjobIds([artisanId]),
  ]);

  const portfolio: PortfolioItem[] = portSnap.docs
    .map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const galleryUrls = Array.isArray(raw.galleryUrls)
        ? raw.galleryUrls.filter((u): u is string => typeof u === "string" && Boolean(u.trim()))
        : [];
      return {
        id: d.id,
        title: String(raw.title ?? "Réalisation"),
        kind: raw.kind === "gallery" ? ("gallery" as const) : ("before_after" as const),
        beforeUrl: String(raw.beforeUrl ?? ""),
        afterUrl: String(raw.afterUrl ?? ""),
        galleryUrls,
        description: raw.description ? String(raw.description) : "",
        createdAt: String(raw.createdAt ?? ""),
      };
    })
    .sort((a, b) => (String(a.createdAt ?? "") < String(b.createdAt ?? "") ? -1 : 1));

  const reviews: ReviewItem[] = revSnap.docs
    .map((d) => {
      const r = d.data() as {
        clientId: string;
        clientName?: string;
        rating: number;
        comment?: string;
        createdAt: string;
      };
      return {
        id: d.id,
        clientId: r.clientId,
        clientName: r.clientName || "Client",
        rating: r.rating,
        comment: r.comment || "",
        createdAt: r.createdAt,
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  const rating = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const fallbackCity = !isValidGeoPoint(p.lat, p.lng) ? lookupCityCoords(p.city) : null;
  const artCoords = resolveOptionalCoords(
    p.lat,
    p.lng,
    fallbackCity?.lat,
    fallbackCity?.lng
  );
  const resolvedCity =
    (p.city || "").trim() ||
    (artCoords ? nearestKnownCity(artCoords.lat, artCoords.lng, 30)?.city || "" : "");

  return {
    artisan: {
      id: p.userId,
      proxyjob_id: isValidProxyjobId(p.proxyjob_id) ? p.proxyjob_id : idMap.get(p.userId) || "",
      name: p.name || p.companyName || "Artisan",
      avatar: p.avatar || "",
      city: resolvedCity,
      emailVerified: Boolean(p.emailVerified),
      activity: p.activity,
      entityType: p.entityType,
      companyName: p.companyName || "",
      description: p.description || "",
      skills: p.skills || [],
      availability: p.availability || { days: [], hours: "9h - 18h" },
      // Les vues profil restent privées au propriétaire du profil
      views: artisanId === uid ? (p.views ?? 0) + addedView : 0,
      completedJobs: p.completedJobs ?? 0,
    },
    portfolio,
    reviews,
    rating,
    reviewCount: reviews.length,
    isFavorite: favSet.has(artisanId),
    distanceKm:
      viewer && artCoords
        ? haversineKm(viewer.lat, viewer.lng, artCoords.lat, artCoords.lng)
        : null,
  };
}

// ── Favoris ─────────────────────────────────────────────────
async function listFavorites() {
  const { uid, doc: me } = await requireUser();
  const favSet = await getFavoriteIds(uid);
  if (favSet.size === 0) return { artisans: [] };

  const [artSnap, revSnap] = await Promise.all([
    getDocs(query(collection(firestore, "artisanProfiles"), limit(300))),
    getDocs(query(collection(firestore, "reviews"), limit(500))),
  ]);
  const revs = revSnap.docs.map((d) => d.data() as { artisanId: string; rating: number });
  const viewer = resolveOptionalCoords(me.lat, me.lng);

  const favDocs = artSnap.docs
    .map((d) => d.data() as ArtisanProfileDoc)
    .filter((p) => favSet.has(p.userId) && p.visible !== false);
  const favIdMap = await fetchPublicProxyjobIds(
    favDocs.filter((p) => !isValidProxyjobId(p.proxyjob_id)).map((p) => p.userId)
  );

  const artisans = favDocs
    .map((p) =>
      toArtisanListItem(p, revs, favSet, viewer?.lat ?? null, viewer?.lng ?? null, {
        allowUnlocated: true,
        viewerUid: uid,
        fallbackIdMap: favIdMap,
      })
    )
    .filter((a): a is ArtisanListItem => a !== null);

  return { artisans };
}

async function toggleFavorite(body: JsonBody) {
  const { uid } = await requireUser();
  const artisanId = String(body.artisanId ?? "").trim();
  if (!artisanId || artisanId === uid) throw new Error("Artisan invalide");
  const favRef = doc(firestore, "favorites", `${uid}_${artisanId}`);
  const snap = await getDoc(favRef);
  if (snap.exists()) {
    await deleteDoc(favRef);
    return { favorite: false };
  }
  await setDoc(favRef, { userId: uid, artisanId, createdAt: new Date().toISOString() });
  return { favorite: true };
}

// ── Offres & Propositions ───────────────────────────────────
type RawOffer = {
  clientId: string;
  clientName?: string;
  clientProxyjobId?: string;
  title: string;
  description: string;
  category: string;
  budget: number | null;
  urgent: boolean;
  status: OfferStatus;
  city?: string;
  lat: number | null;
  lng: number | null;
  imageUrl?: string;
  acceptedArtisanId?: string | null;
  acceptedArtisanName?: string | null;
  acceptedArtisanProxyjobId?: string | null;
  acceptedPrice?: number | null;
  issueReason?: string | null;
  artisanCompletedAt?: string | null;
  validatedAt?: string | null;
  updatedAt?: string | null;
  createdAt: string;
};

type RawProposal = {
  offerId: string;
  clientId: string;
  artisanId: string;
  artisanName?: string;
  artisanProxyjobId?: string;
  activity?: string;
  message?: string;
  price: number | null;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
};

async function listOffers(searchParams: URLSearchParams) {
  const { uid, doc: me } = await requireUser();
  const mine = searchParams.get("mine") === "1";
  const status = searchParams.get("status") || "";
  const radius = parseRadiusParam(searchParams.get("radius"));
  const category = searchParams.get("category") || "";
  const rawQ = (searchParams.get("q") || "").trim();
  const qId = normalizeProxyjobIdSearch(rawQ);
  const isIdSearch = isProxyjobIdSearchQuery(rawQ);
  const viewer = resolveOptionalCoords(
    searchParams.get("lat"),
    searchParams.get("lng"),
    me.lat,
    me.lng
  );

  if (mine) {
    const [offSnap, propSnap, myRevSnap] = await Promise.all([
      getDocs(query(collection(firestore, "offers"), where("clientId", "==", uid))),
      getDocs(query(collection(firestore, "proposals"), where("clientId", "==", uid))),
      getDocs(query(collection(firestore, "reviews"), where("clientId", "==", uid))),
    ]);
    const allProps = propSnap.docs.map((d) => ({ id: d.id, ...(d.data() as RawProposal) }));
    const rawOffers = offSnap.docs.map((d) => ({ id: d.id, ...(d.data() as RawOffer) }));
    const missingArtUids = Array.from(
      new Set([
        ...allProps.filter((p) => !isValidProxyjobId(p.artisanProxyjobId)).map((p) => p.artisanId),
        ...rawOffers
          .filter((o) => o.acceptedArtisanId && !isValidProxyjobId(o.acceptedArtisanProxyjobId))
          .map((o) => o.acceptedArtisanId as string),
      ])
    );
    const idMap = await fetchPublicProxyjobIds(missingArtUids);

    const revByOffer = new Map<string, { rating: number; comment: string | null }>();
    myRevSnap.docs.forEach((d) => {
      const rv = d.data() as { offerId?: string; rating: number; comment?: string };
      if (rv.offerId) revByOffer.set(rv.offerId, { rating: rv.rating, comment: rv.comment || "" });
    });
    const list: OfferItem[] = rawOffers
      .filter((r) => !status || r.status === status)
      .map((r) => {
        const props: ProposalItem[] = allProps
          .filter((p) => p.offerId === r.id)
          .map((p) => ({
            id: p.id,
            offerId: p.offerId,
            artisanId: p.artisanId,
            artisanName: p.artisanName || "Artisan",
            artisanProxyjobId: isValidProxyjobId(p.artisanProxyjobId)
              ? p.artisanProxyjobId
              : idMap.get(p.artisanId) || undefined,
            activity: p.activity || "Bricolage",
            message: p.message || "",
            price: p.price ?? null,
            status: p.status,
            createdAt: p.createdAt,
          }));
        const acceptedProp = props.find((p) => p.status === "accepted");
        const resolvedAcceptedId = r.acceptedArtisanId || acceptedProp?.artisanId || null;
        const resolvedAcceptedProxyjobId = isValidProxyjobId(r.acceptedArtisanProxyjobId)
          ? r.acceptedArtisanProxyjobId
          : acceptedProp?.artisanProxyjobId ||
            (resolvedAcceptedId ? idMap.get(resolvedAcceptedId) || null : null);
        const myReview = revByOffer.get(r.id) ?? null;
        return {
          id: r.id,
          clientId: r.clientId,
          clientName: r.clientName || me.name,
          clientProxyjobId: isValidProxyjobId(r.clientProxyjobId)
            ? r.clientProxyjobId
            : isValidProxyjobId(me.proxyjob_id)
              ? me.proxyjob_id
              : undefined,
          title: r.title,
          description: r.description,
          category: r.category,
          budget: r.budget ?? null,
          urgent: Boolean(r.urgent),
          status: r.status,
          city: r.city || "",
          lat: r.lat ?? null,
          lng: r.lng ?? null,
          imageUrl: r.imageUrl || "",
          distanceKm: null,
          proposalCount: props.length,
          acceptedArtisanId: resolvedAcceptedId,
          acceptedArtisanName: r.acceptedArtisanName || acceptedProp?.artisanName || null,
          acceptedArtisanProxyjobId: resolvedAcceptedProxyjobId,
          acceptedPrice: r.acceptedPrice ?? acceptedProp?.price ?? null,
          issueReason: r.issueReason || null,
          artisanCompletedAt: r.artisanCompletedAt || null,
          validatedAt: r.validatedAt || null,
          reviewed: Boolean(myReview),
          myReview,
          proposals: props,
          createdAt: r.createdAt,
        };
      })
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    return { offers: list };
  }

  if (!viewer && !isIdSearch) {
    return { offers: [], locationRequired: true };
  }

  const [offSnap, myPropSnap] = await Promise.all([
    getDocs(query(collection(firestore, "offers"), where("status", "==", "open"), limit(200))),
    getDocs(query(collection(firestore, "proposals"), where("artisanId", "==", uid), limit(200))),
  ]);

  const rawFeedOffers = offSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as RawOffer) }))
    .filter((r) => r.clientId !== uid);
  const feedClientIds = Array.from(
    new Set(
      rawFeedOffers
        .filter((r) => !isValidProxyjobId(r.clientProxyjobId))
        .map((r) => r.clientId)
    )
  );
  const feedIdMap = await fetchPublicProxyjobIds(feedClientIds);

  const myPropsByOffer = new Map<string, { id: string; price: number | null; status: string }>();
  myPropSnap.docs.forEach((d) => {
    const p = d.data() as RawProposal;
    myPropsByOffer.set(p.offerId, { id: d.id, price: p.price ?? null, status: p.status });
  });

  const list: OfferItem[] = rawFeedOffers
    .map((r) => {
      const fallbackCity = !isValidGeoPoint(r.lat, r.lng) ? lookupCityCoords(r.city) : null;
      const oCoords = resolveOptionalCoords(
        r.lat,
        r.lng,
        fallbackCity?.lat,
        fallbackCity?.lng
      );
      if (!oCoords && !isIdSearch) return null;
      const distanceKm =
        viewer && oCoords ? haversineKm(viewer.lat, viewer.lng, oCoords.lat, oCoords.lng) : null;
      const city =
        (r.city || "").trim() ||
        (oCoords ? nearestKnownCity(oCoords.lat, oCoords.lng, 30)?.city || "" : "");
      return {
        id: r.id,
        clientId: r.clientId,
        clientName: r.clientName || "Client",
        clientProxyjobId: isValidProxyjobId(r.clientProxyjobId)
          ? r.clientProxyjobId
          : feedIdMap.get(r.clientId) || undefined,
        title: r.title,
        description: r.description,
        category: r.category,
        budget: r.budget ?? null,
        urgent: Boolean(r.urgent),
        status: r.status,
        city,
        lat: r.lat ?? null,
        lng: r.lng ?? null,
        imageUrl: r.imageUrl || "",
        distanceKm,
        proposalCount: 0,
        myProposal: myPropsByOffer.get(r.id) ?? null,
        createdAt: r.createdAt,
      } satisfies OfferItem;
    })
    .filter((o): o is NonNullable<typeof o> => o !== null)
    .filter((o) => (isIdSearch ? true : o.distanceKm !== null && o.distanceKm <= radius))
    .filter((o) => matchesCategoryFilter(o.category, category, isStandardCategory, AUTRES))
    .filter((o) => {
      if (!rawQ) return true;
      if (qId && o.clientProxyjobId === qId) return true;
      return matchesSearchQuery(
        [o.title, o.description, o.category, o.city, o.clientName, o.clientProxyjobId],
        rawQ
      );
    });

  list.sort((a, b) => (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER));
  return { offers: list, locationRequired: false };
}

async function createOffer(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("client")) {
    throw new Error("Activez l'espace Client pour publier une demande.");
  }
  const title = sanitizeText(body.title, 120);
  const description = sanitizeText(body.description, 2000);
  const category = sanitizeText(body.category || "Bricolage", 60) || "Bricolage";
  if (!title || !description) throw new Error("Titre et description requis.");

  const imgCheck = validateImageUrl(body.imageUrl);
  if (!imgCheck.ok) throw new Error(imgCheck.error);

  const offerCoords = resolveOptionalCoords(body.lat, body.lng, me.lat, me.lng);
  if (!offerCoords) {
    throw new Error(
      "Définissez votre position GPS ou choisissez votre ville avant de publier une demande."
    );
  }
  let resolvedCity =
    typeof body.city === "string" && body.city.trim()
      ? sanitizeText(body.city, 100)
      : (me.city || "").trim();
  if (!resolvedCity) {
    const rev = await reverseGeocodeCoords(offerCoords.lat, offerCoords.lng);
    resolvedCity = rev?.label || "";
  }

  const now = new Date().toISOString();
  const payload: RawOffer = {
    clientId: uid,
    clientName: me.name,
    clientProxyjobId: isValidProxyjobId(me.proxyjob_id) ? me.proxyjob_id : "",
    title,
    description,
    category,
    budget:
      typeof body.budget === "number" &&
      Number.isFinite(body.budget) &&
      body.budget > 0 &&
      body.budget <= 50_000_000
        ? Math.round(body.budget)
        : null,
    urgent: Boolean(body.urgent),
    status: "open",
    city: resolvedCity,
    lat: roundPublicCoord(offerCoords.lat),
    lng: roundPublicCoord(offerCoords.lng),
    imageUrl: imgCheck.value,
    createdAt: now,
  };
  const ref = await addDoc(collection(firestore, "offers"), payload);
  // Alerte non bloquante des jobeurs proches / pertinents (max 12)
  void (async () => {
    try {
      const artSnap = await getDocs(query(collection(firestore, "artisanProfiles"), limit(40)));
      const catLower = category.toLowerCase();
      const candidates = artSnap.docs
        .map((d) => ({ id: d.id, data: d.data() as ArtisanProfileDoc }))
        .filter((item) => item.id && item.id !== uid && item.data.visible !== false)
        .map((item) => {
          const itemCat = (item.data.activity || "").toLowerCase();
          const itemSkills = Array.isArray(item.data.skills)
            ? item.data.skills.join(" ").toLowerCase()
            : "";
          const catMatch =
            itemCat === catLower || itemCat.includes(catLower) || itemSkills.includes(catLower);
          const distKm =
            typeof item.data.lat === "number" && typeof item.data.lng === "number"
              ? haversineKm(offerCoords.lat, offerCoords.lng, item.data.lat, item.data.lng)
              : null;
          return { id: item.id, catMatch, distKm };
        })
        .filter((item) => item.catMatch || (item.distKm !== null && item.distKm <= 50))
        .sort((a, b) => {
          if (a.catMatch !== b.catMatch) return a.catMatch ? -1 : 1;
          return (a.distKm ?? 9999) - (b.distKm ?? 9999);
        })
        .slice(0, 12);

      const cityTag = resolvedCity ? ` à ${resolvedCity}` : "";
      await Promise.all(
        candidates.map((c) =>
          createNotif(
            c.id,
            "offer",
            `Nouvelle mission « ${title} » (${category})${cityTag}.`,
            "/artisan/offres",
            uid
          )
        )
      );
    } catch {
      // Non bloquant pour la publication de la demande
    }
  })();
  return { offer: { id: ref.id, ...payload } };
}

async function applyToOffer(offerId: string, body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) {
    throw new Error("Activez d'abord votre espace Artisan pour postuler.");
  }
  const offerRef = doc(firestore, "offers", offerId);
  const propRef = doc(firestore, "proposals", `${offerId}_${uid}`);
  const [offerSnap, existingDeterministicSnap, legacyPropsSnap, artSnap] = await Promise.all([
    getDoc(offerRef),
    getDoc(propRef),
    getDocs(query(collection(firestore, "proposals"), where("offerId", "==", offerId), where("artisanId", "==", uid))),
    getDoc(doc(firestore, "artisanProfiles", uid)),
  ]);
  if (!offerSnap.exists()) throw new Error("Demande introuvable.");
  const offer = offerSnap.data() as RawOffer;
  if (offer.status !== "open") throw new Error("Cette demande n'est plus ouverte.");
  if (offer.clientId === uid) throw new Error("Vous ne pouvez pas postuler à votre propre demande.");
  if (existingDeterministicSnap.exists() || !legacyPropsSnap.empty) {
    throw new Error("Vous avez déjà postulé à cette demande.");
  }

  const activity = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc).activity : "Bricolage";
  const proposal: RawProposal = {
    offerId,
    clientId: offer.clientId,
    artisanId: uid,
    artisanName: me.name,
    artisanProxyjobId: isValidProxyjobId(me.proxyjob_id) ? me.proxyjob_id : "",
    activity,
    message: sanitizeText(body.message, 500),
    price:
      typeof body.price === "number" &&
      Number.isFinite(body.price) &&
      body.price > 0 &&
      body.price <= 50_000_000
        ? Math.round(body.price)
        : null,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  await runTransaction(firestore, async (tx) => {
    const [freshOffer, freshProp] = await Promise.all([tx.get(offerRef), tx.get(propRef)]);
    if (!freshOffer.exists()) throw new Error("Demande introuvable.");
    if ((freshOffer.data() as RawOffer).status !== "open") throw new Error("Cette demande n'est plus ouverte.");
    if (freshProp.exists()) throw new Error("Vous avez déjà postulé à cette demande.");
    tx.set(propRef, proposal);
  });
  await createNotif(offer.clientId, "proposal", `${me.name} a répondu à votre demande « ${offer.title} ».`, "/client/offres", uid);
  return { proposal: { id: propRef.id, ...proposal } };
}

async function postLifecycleEvent(params: {
  senderUid: string;
  senderName: string;
  senderAvatar?: string;
  receiverUid: string;
  content: string;
  offerId: string;
  offerTitle: string;
  lifecycleStatus: OfferStatus | "reviewed";
}) {
  if (!params.receiverUid || params.senderUid === params.receiverUid) return;
  try {
    const peerMap = await fetchPublicPeersMap([params.receiverUid]);
    const peer = peerMap.get(params.receiverUid);
    const receiverName = peer?.name || "Utilisateur";
    const receiverAvatar = peer?.avatar || "";
    await addDoc(collection(firestore, "messages"), {
      senderId: params.senderUid,
      senderName: params.senderName,
      senderAvatar: params.senderAvatar || "",
      receiverId: params.receiverUid,
      receiverName,
      receiverAvatar,
      content: sanitizeText(params.content, 500),
      imageUrl: "",
      kind: "lifecycle",
      offerId: params.offerId,
      offerTitle: sanitizeText(params.offerTitle, 120),
      lifecycleStatus: params.lifecycleStatus,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Non bloquant
  }
}

async function resolveAcceptedArtisan(
  offerId: string,
  callerUid: string,
  offer: RawOffer
): Promise<RawProposal | null> {
  if (offer.acceptedArtisanId) {
    return {
      offerId,
      clientId: offer.clientId,
      artisanId: offer.acceptedArtisanId,
      artisanName: offer.acceptedArtisanName || "Artisan",
      price: offer.acceptedPrice ?? null,
      status: "accepted",
      createdAt: offer.createdAt,
    };
  }
  const roleField = callerUid === offer.clientId ? "clientId" : "artisanId";
  const accepted = await getDocs(
    query(
      collection(firestore, "proposals"),
      where("offerId", "==", offerId),
      where(roleField, "==", callerUid),
      where("status", "==", "accepted")
    )
  );
  if (!accepted.empty) return accepted.docs[0]!.data() as RawProposal;
  return null;
}

async function updateOffer(offerId: string, body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const offerRef = doc(firestore, "offers", offerId);
  const offerSnap = await getDoc(offerRef);
  if (!offerSnap.exists()) throw new Error("Demande introuvable.");
  const offer = offerSnap.data() as RawOffer;

  const next = String(body.status ?? "") as OfferStatus;
  const now = new Date().toISOString();

  // ── Étape 2 → 3 : Client accepte une proposition ──
  if (next === "in_progress") {
    if (offer.clientId !== uid) {
      throw new Error("Seul le client propriétaire peut accepter une proposition.");
    }
    if (offer.status !== "open") {
      throw new Error("Cette demande n'est plus ouverte aux candidatures.");
    }
    const proposalId = String(body.proposalId ?? "");
    if (!proposalId) throw new Error("Une proposition est requise pour démarrer la prestation.");
    const propRef = doc(firestore, "proposals", proposalId);
    const propSnap = await getDoc(propRef);
    if (!propSnap.exists()) throw new Error("Proposition invalide.");
    const prop = propSnap.data() as RawProposal;
    if (prop.offerId !== offerId) throw new Error("Proposition appartenant à une autre demande.");

    const [allOfferProps, artIdMap] = await Promise.all([
      getDocs(query(collection(firestore, "proposals"), where("offerId", "==", offerId), where("clientId", "==", uid))),
      isValidProxyjobId(prop.artisanProxyjobId)
        ? Promise.resolve(new Map<string, string>())
        : fetchPublicProxyjobIds([prop.artisanId]),
    ]);
    const acceptedArtisanProxyjobId = isValidProxyjobId(prop.artisanProxyjobId)
      ? prop.artisanProxyjobId
      : artIdMap.get(prop.artisanId) || null;
    await runTransaction(firestore, async (tx) => {
      const [freshOfferSnap, freshPropSnap] = await Promise.all([tx.get(offerRef), tx.get(propRef)]);
      if (!freshOfferSnap.exists() || (freshOfferSnap.data() as RawOffer).status !== "open") {
        throw new Error("Cette demande n'est plus ouverte aux candidatures.");
      }
      if (!freshPropSnap.exists() || (freshPropSnap.data() as RawProposal).status !== "pending") {
        throw new Error("Cette proposition n'est plus disponible.");
      }
      allOfferProps.docs.forEach((d) => {
        if (d.id !== proposalId) {
          tx.update(d.ref, { status: "declined" });
        }
      });
      tx.update(propRef, { status: "accepted" });
      tx.update(offerRef, {
        status: "in_progress",
        acceptedArtisanId: prop.artisanId,
        acceptedArtisanName: prop.artisanName || "Artisan",
        acceptedArtisanProxyjobId,
        acceptedPrice: prop.price ?? null,
        updatedAt: now,
      });
    });
    await createNotif(
      prop.artisanId,
      "proposal",
      `${me.name} a accepté votre proposition pour « ${offer.title} ».`,
      `/messagerie?with=${encodeURIComponent(uid)}`,
      uid
    );
    const declinedArtisans = allOfferProps.docs
      .filter((d) => d.id !== proposalId)
      .map((d) => (d.data() as RawProposal).artisanId)
      .filter((aid) => aid && aid !== prop.artisanId);
    await Promise.all(
      declinedArtisans.map((aid) =>
        createNotif(
          aid,
          "offer",
          `La demande « ${offer.title} » a été attribuée à un autre jobeur.`,
          "/artisan/offres",
          uid
        )
      )
    );
    await postLifecycleEvent({
      senderUid: uid,
      senderName: me.name,
      senderAvatar: me.avatar,
      receiverUid: prop.artisanId,
      content: `Proposition acceptée pour « ${offer.title} » — Prestation en cours.`,
      offerId,
      offerTitle: offer.title,
      lifecycleStatus: "in_progress",
    });
    return { ok: true };
  }

  // ── Étape 4 : Artisan déclare la prestation terminée (En attente de validation client) ──
  if (next === "pending_validation") {
    if (offer.clientId === uid) {
      throw new Error("Seul le jobeur sélectionné peut déclarer la prestation terminée.");
    }
    const acceptedProp = await resolveAcceptedArtisan(offerId, uid, offer);
    if (!acceptedProp || acceptedProp.artisanId !== uid) {
      throw new Error("Seul l'artisan retenu pour cette demande peut déclarer le travail terminé.");
    }
    if (offer.status !== "in_progress" && offer.status !== "disputed") {
      throw new Error("Cette prestation n'est pas en cours d'exécution.");
    }
    await updateDoc(offerRef, {
      status: "pending_validation",
      artisanCompletedAt: now,
      updatedAt: now,
    });
    await createNotif(
      offer.clientId,
      "proposal",
      `${me.name} a déclaré la prestation « ${offer.title} » terminée. Merci de vérifier et valider.`,
      `/messagerie?with=${encodeURIComponent(uid)}`,
      uid
    );
    await postLifecycleEvent({
      senderUid: uid,
      senderName: me.name,
      senderAvatar: me.avatar,
      receiverUid: offer.clientId,
      content: `Le jobeur a déclaré « ${offer.title} » terminée — En attente de validation du client.`,
      offerId,
      offerTitle: offer.title,
      lifecycleStatus: "pending_validation",
    });
    return { ok: true };
  }

  // ── Étape 2 client : Signaler un problème uniquement après déclaration du jobeur ──
  if (next === "disputed") {
    if (offer.clientId !== uid) {
      throw new Error("Seul le client peut signaler un problème sur cette prestation.");
    }
    if (offer.status !== "pending_validation") {
      throw new Error("Attendez que le jobeur déclare la prestation terminée avant de signaler un problème.");
    }
    const reason = sanitizeText(body.reason, 500);
    if (reason.length < 4) {
      throw new Error("Précisez brièvement le problème constaté (au moins 4 caractères).");
    }
    const acceptedProp = await resolveAcceptedArtisan(offerId, uid, offer);
    await updateDoc(offerRef, {
      status: "disputed",
      issueReason: reason,
      updatedAt: now,
    });
    if (acceptedProp) {
      await createNotif(
        acceptedProp.artisanId,
        "proposal",
        `${me.name} a signalé un problème sur « ${offer.title} » : ${reason}`,
        `/messagerie?with=${encodeURIComponent(uid)}`,
        uid
      );
      await postLifecycleEvent({
        senderUid: uid,
        senderName: me.name,
        senderAvatar: me.avatar,
        receiverUid: acceptedProp.artisanId,
        content: `Problème signalé sur « ${offer.title} » : ${reason}`,
        offerId,
        offerTitle: offer.title,
        lifecycleStatus: "disputed",
      });
    }
    return { ok: true };
  }

  // ── Étape 2 client : Confirmer officiellement la fin du travail après déclaration du jobeur ──
  if (next === "completed") {
    if (offer.clientId !== uid) {
      throw new Error(
        "Seul le client peut confirmer officiellement la fin du travail. Déclarez d'abord la prestation terminée."
      );
    }
    if (offer.status !== "pending_validation") {
      throw new Error("Seul le jobeur doit d'abord déclarer le travail terminé avant votre validation.");
    }
    const acceptedProp = await resolveAcceptedArtisan(offerId, uid, offer);
    if (!acceptedProp) throw new Error("Impossible : aucune proposition acceptée pour cette demande.");

    const offerPatch: Record<string, unknown> = {
      status: "completed",
      validatedAt: now,
      updatedAt: now,
    };
    if (!offer.acceptedArtisanId) {
      offerPatch.acceptedArtisanId = acceptedProp.artisanId;
    }
    const artRef = doc(firestore, "artisanProfiles", acceptedProp.artisanId);
    const completedMarkerRef = doc(
      firestore,
      "artisanProfiles",
      acceptedProp.artisanId,
      "completedOffers",
      offerId
    );
    await runTransaction(firestore, async (tx) => {
      const [freshOfferSnap, artSnap, markerSnap] = await Promise.all([
        tx.get(offerRef),
        tx.get(artRef),
        tx.get(completedMarkerRef),
      ]);
      if (!freshOfferSnap.exists()) throw new Error("Demande introuvable.");
      if ((freshOfferSnap.data() as RawOffer).status !== "pending_validation") {
        throw new Error("Cette prestation n'est pas en attente de validation.");
      }
      tx.update(offerRef, offerPatch);
      if (artSnap.exists() && !markerSnap.exists()) {
        tx.set(completedMarkerRef, {
          offerId,
          clientId: uid,
          artisanId: acceptedProp.artisanId,
          createdAt: now,
        });
        tx.update(artRef, {
          completedJobs: increment(1),
          lastCompletedOfferId: offerId,
        });
      }
    });
    await createNotif(
      acceptedProp.artisanId,
      "completed",
      `${me.name} a confirmé la fin de « ${offer.title} » ! Prestation ajoutée à votre historique.`,
      `/messagerie?with=${encodeURIComponent(uid)}`,
      uid
    );
    await postLifecycleEvent({
      senderUid: uid,
      senderName: me.name,
      senderAvatar: me.avatar,
      receiverUid: acceptedProp.artisanId,
      content: `Prestation « ${offer.title} » confirmée et validée par le client.`,
      offerId,
      offerTitle: offer.title,
      lifecycleStatus: "completed",
    });
    return { ok: true };
  }

  // ── Annulation : Client uniquement (avant déclaration de fin par le jobeur) ──
  if (next === "cancelled") {
    if (offer.clientId !== uid) {
      throw new Error("Seul le client peut annuler cette demande.");
    }
    if (!["open", "in_progress"].includes(offer.status)) {
      throw new Error(
        offer.status === "pending_validation" || offer.status === "disputed"
          ? "Le jobeur a déjà déclaré le travail terminé : veuillez valider ou signaler un problème."
          : "Cette demande ne peut plus être annulée."
      );
    }
    await updateDoc(offerRef, { status: "cancelled", updatedAt: now });
    if (offer.status === "in_progress" && offer.acceptedArtisanId) {
      await createNotif(
        offer.acceptedArtisanId,
        "offer",
        `${me.name} a annulé la demande « ${offer.title} ».`,
        `/messagerie?with=${encodeURIComponent(uid)}`,
        uid
      );
    }
    return { ok: true };
  }

  throw new Error(`Transition invalide : « ${offer.status} » → « ${next} » impossible.`);
}

async function listMyProposals() {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) return { proposals: [] };

  const propSnap = await getDocs(
    query(collection(firestore, "proposals"), where("artisanId", "==", uid), limit(200))
  );
  const propDocs = propSnap.docs.map((d) => ({ id: d.id, ...(d.data() as RawProposal) }));
  const uniqueOfferIds = Array.from(new Set(propDocs.map((p) => p.offerId).filter(Boolean)));
  const offerSnaps = await Promise.all(
    uniqueOfferIds.map((oid) => getDoc(doc(firestore, "offers", oid)).catch(() => null))
  );
  const offerMap = new Map<string, RawOffer>();
  offerSnaps.forEach((s) => {
    if (s && s.exists()) offerMap.set(s.id, s.data() as RawOffer);
  });

  const clientUidsToResolve = Array.from(
    new Set(
      propDocs
        .filter((p) => !isValidProxyjobId(offerMap.get(p.offerId)?.clientProxyjobId))
        .map((p) => p.clientId)
    )
  );
  const clientIdMap = await fetchPublicProxyjobIds(clientUidsToResolve);

  const list = propDocs
    .map((p) => {
      const offer = offerMap.get(p.offerId);
      const clientProxyjobId = isValidProxyjobId(offer?.clientProxyjobId)
        ? offer?.clientProxyjobId
        : clientIdMap.get(p.clientId) || null;
      return {
        id: p.id,
        offerId: p.offerId,
        title: offer?.title || "Demande clôturée ou archivée",
        category: offer?.category || "",
        urgent: Boolean(offer?.urgent),
        offerStatus: (offer?.status || (p.status === "declined" ? "in_progress" : "open")) as OfferStatus,
        issueReason: offer?.issueReason || null,
        acceptedArtisanId: offer?.acceptedArtisanId || null,
        acceptedArtisanProxyjobId: offer?.acceptedArtisanProxyjobId || null,
        budget: offer?.budget ?? null,
        price: p.price ?? null,
        message: p.message || "",
        status: p.status,
        clientId: p.clientId,
        clientName: offer?.clientName || "Client",
        clientProxyjobId,
        createdAt: p.createdAt,
      };
    })
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));

  return { proposals: list };
}

async function getMissionsWithPeer(withId: string) {
  const { uid } = await requireUser();
  if (!withId || withId === uid) return { missions: [] };

  const [myOffersSnap, acceptedOffersSnap, mySentPropsSnap, peerSentPropsSnap, revSnap] = await Promise.all([
    getDocs(query(collection(firestore, "offers"), where("clientId", "==", uid))),
    getDocs(query(collection(firestore, "offers"), where("acceptedArtisanId", "==", uid))),
    getDocs(query(collection(firestore, "proposals"), where("artisanId", "==", uid), where("clientId", "==", withId))),
    getDocs(query(collection(firestore, "proposals"), where("artisanId", "==", withId), where("clientId", "==", uid))),
    getDocs(query(collection(firestore, "reviews"), where("clientId", "in", [uid, withId]))),
  ]);

  const peerOffersDocs = acceptedOffersSnap.docs.filter(
    (d) => (d.data() as RawOffer).clientId === withId
  );

  const acceptedOfferIds = new Set<string>();
  const myPropByOffer = new Map<string, RawProposal>();
  [...mySentPropsSnap.docs, ...peerSentPropsSnap.docs].forEach((d) => {
    const p = d.data() as RawProposal;
    if (p.status === "accepted") acceptedOfferIds.add(p.offerId);
    myPropByOffer.set(p.offerId, p);
  });

  const revByOffer = new Map<string, { rating: number; comment: string | null }>();
  revSnap.docs.forEach((d) => {
    const rv = d.data() as { offerId?: string; rating: number; comment?: string };
    if (rv.offerId) revByOffer.set(rv.offerId, { rating: rv.rating, comment: rv.comment || "" });
  });

  const peerIdMap = await fetchPublicProxyjobIds([uid, withId]);

  const allOffers = [...myOffersSnap.docs, ...peerOffersDocs]
    .map((d) => ({ id: d.id, ...(d.data() as RawOffer) }))
    .filter((o) => {
      if (o.status === "cancelled") return false;
      const isDirectLink =
        (o.clientId === uid && o.acceptedArtisanId === withId) ||
        (o.clientId === withId && o.acceptedArtisanId === uid);
      return isDirectLink || acceptedOfferIds.has(o.id);
    })
    .map((o) => {
      const prop = myPropByOffer.get(o.id);
      const rev = revByOffer.get(o.id) ?? null;
      const resolvedArtisanId =
        o.acceptedArtisanId || (prop?.status === "accepted" ? prop.artisanId : null);
      return {
        id: o.id,
        clientId: o.clientId,
        clientName: o.clientName || "Client",
        clientProxyjobId: isValidProxyjobId(o.clientProxyjobId)
          ? o.clientProxyjobId
          : peerIdMap.get(o.clientId) || undefined,
        title: o.title,
        description: o.description,
        category: o.category,
        budget: o.budget ?? null,
        urgent: Boolean(o.urgent),
        status: o.status,
        city: o.city || "",
        lat: null,
        lng: null,
        imageUrl: o.imageUrl || "",
        distanceKm: null,
        proposalCount: 0,
        acceptedArtisanId: resolvedArtisanId,
        acceptedArtisanName: o.acceptedArtisanName || prop?.artisanName || null,
        acceptedArtisanProxyjobId: isValidProxyjobId(o.acceptedArtisanProxyjobId)
          ? o.acceptedArtisanProxyjobId
          : (resolvedArtisanId ? peerIdMap.get(resolvedArtisanId) || null : null),
        acceptedPrice: o.acceptedPrice ?? prop?.price ?? null,
        issueReason: o.issueReason || null,
        artisanCompletedAt: o.artisanCompletedAt || null,
        validatedAt: o.validatedAt || null,
        reviewed: Boolean(rev),
        myReview: rev,
        createdAt: o.createdAt,
      } satisfies OfferItem;
    })
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));

  return { missions: allOffers };
}

// ── Profil artisan & portfolio ──────────────────────────────
async function getMyArtisanProfile() {
  const { uid } = await requireUser();
  const [artSnap, portSnap] = await Promise.all([
    getDoc(doc(firestore, "artisanProfiles", uid)),
    getDocs(query(collection(firestore, "portfolioItems"), where("artisanId", "==", uid))),
  ]);
  const profile = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
  const portfolio: PortfolioItem[] = portSnap.docs
    .map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const galleryUrls = Array.isArray(raw.galleryUrls)
        ? raw.galleryUrls.filter((u): u is string => typeof u === "string" && Boolean(u.trim()))
        : [];
      return {
        id: d.id,
        title: String(raw.title ?? "Réalisation"),
        kind: raw.kind === "gallery" ? ("gallery" as const) : ("before_after" as const),
        beforeUrl: String(raw.beforeUrl ?? ""),
        afterUrl: String(raw.afterUrl ?? ""),
        galleryUrls,
        description: raw.description ? String(raw.description) : "",
        createdAt: String(raw.createdAt ?? ""),
      };
    })
    .sort((a, b) => (String(a.createdAt ?? "") < String(b.createdAt ?? "") ? -1 : 1));
  return { profile, portfolio };
}

async function saveArtisanProfile(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) {
    throw new Error("Activez d'abord l'espace Artisan (parcours « Devenir Artisan »).");
  }
  const artRef = doc(firestore, "artisanProfiles", uid);
  const snap = await getDoc(artRef);
  const existing = snap.exists() ? (snap.data() as ArtisanProfileDoc) : null;

  const editableFields = {
    name: me.name,
    avatar: me.avatar,
    city: me.city,
    lat: typeof me.lat === "number" ? roundPublicCoord(me.lat) : null,
    lng: typeof me.lng === "number" ? roundPublicCoord(me.lng) : null,
    emailVerified: me.emailVerified,
    activity: sanitizeText(body.activity || "Bricolage", 80) || "Bricolage",
    entityType: body.entityType === "entreprise" ? ("entreprise" as const) : ("particulier" as const),
    companyName: sanitizeText(body.companyName, 120),
    description: sanitizeText(body.description, 2000),
    skills: Array.isArray(body.skills)
      ? body.skills.filter((s): s is string => typeof s === "string").map((s) => sanitizeText(s, 50)).filter(Boolean).slice(0, 20)
      : [],
    availability: {
      days:
        body.availability &&
        typeof body.availability === "object" &&
        Array.isArray((body.availability as { days?: unknown }).days)
          ? (body.availability as { days: unknown[] }).days
              .filter((d): d is string => typeof d === "string")
              .map((d) => sanitizeText(d, 20))
              .filter(Boolean)
              .slice(0, 7)
          : [],
      hours:
        body.availability &&
        typeof body.availability === "object" &&
        typeof (body.availability as { hours?: unknown }).hours === "string"
          ? sanitizeText((body.availability as { hours: string }).hours, 80) || "9h - 18h"
          : "9h - 18h",
    },
  };

  if (existing) {
    await updateDoc(artRef, editableFields);
    return { profile: { ...existing, ...editableFields } };
  }

  const next: ArtisanProfileDoc = {
    id: uid,
    userId: uid,
    ...(isValidProxyjobId(me.proxyjob_id) ? { proxyjob_id: me.proxyjob_id } : {}),
    ...editableFields,
    views: 0,
    completedJobs: 0,
    createdAt: new Date().toISOString(),
  };
  await setDoc(artRef, next);
  return { profile: next };
}

async function handlePortfolioAction(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) throw new Error("Accès réservé aux artisans.");

  if (body.action === "portfolio") {
    const title = sanitizeText(body.title, 120) || "Réalisation";
    const kind = body.kind === "gallery" ? "gallery" : "before_after";

    if (kind === "gallery") {
      const rawGallery = Array.isArray(body.galleryUrls) ? body.galleryUrls : [];
      if (rawGallery.length === 0) {
        throw new Error("Ajoutez au moins 1 image à votre dossier galerie.");
      }
      if (rawGallery.length > 10) {
        throw new Error("Un dossier galerie peut contenir 10 images au maximum.");
      }
      const validUrls: string[] = [];
      let totalSize = 0;
      for (const raw of rawGallery) {
        const check = validateImageUrl(raw);
        if (!check.ok || !check.value) {
          throw new Error(check.ok ? "Image invalide dans le dossier." : check.error);
        }
        totalSize += check.value.length;
        validUrls.push(check.value);
      }
      if (totalSize > 920_000) {
        throw new Error("Les images sélectionnées dépassent la capacité d'un dossier. Réduisez légèrement leur nombre.");
      }

      const payload = {
        artisanId: uid,
        title,
        kind: "gallery" as const,
        beforeUrl: "",
        afterUrl: "",
        galleryUrls: validUrls,
        description: sanitizeText(body.description, 1000),
        createdAt: new Date().toISOString(),
      };
      if (JSON.stringify(payload).length > 940_000) {
        throw new Error("Les images sélectionnées dépassent la capacité d'un dossier. Réduisez légèrement leur nombre.");
      }
      const ref = await addDoc(collection(firestore, "portfolioItems"), payload);
      return { item: { id: ref.id, ...payload } };
    }

    const beforeCheck = validateImageUrl(body.beforeUrl);
    if (!beforeCheck.ok) throw new Error(`Photo avant : ${beforeCheck.error}`);
    const afterCheck = validateImageUrl(body.afterUrl);
    if (!afterCheck.ok) throw new Error(`Photo après : ${afterCheck.error}`);
    if (!beforeCheck.value || !afterCheck.value) {
      throw new Error("Ajoutez les deux photos (Avant et Après) pour activer le comparateur.");
    }

    const payload = {
      artisanId: uid,
      title,
      kind: "before_after" as const,
      beforeUrl: beforeCheck.value,
      afterUrl: afterCheck.value,
      galleryUrls: [],
      description: sanitizeText(body.description, 1000),
      createdAt: new Date().toISOString(),
    };
    const ref = await addDoc(collection(firestore, "portfolioItems"), payload);
    return { item: { id: ref.id, ...payload } };
  }

  if (body.action === "delete-portfolio") {
    const itemId = String(body.itemId ?? "").trim();
    if (!itemId) throw new Error("Identifiant invalide.");
    const itemRef = doc(firestore, "portfolioItems", itemId);
    const snap = await getDoc(itemRef);
    if (!snap.exists() || (snap.data() as { artisanId?: string }).artisanId !== uid) {
      throw new Error("Réalisation introuvable ou accès refusé.");
    }
    await deleteDoc(itemRef);
    return { ok: true };
  }

  throw new Error("Action inconnue");
}

// ── Avis & Signalements ─────────────────────────────────────
async function getMyReviewsStats() {
  const { uid } = await requireUser();
  const snap = await getDocs(query(collection(firestore, "reviews"), where("artisanId", "==", uid)));
  const reviews = snap.docs.map((d) => ({ id: d.id, ...(d.data() as { clientName?: string; rating: number; comment?: string; createdAt: string }) }));
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  return { reviews, count: reviews.length, avg };
}

async function createReview(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("client")) throw new Error("Seul un client peut déposer un avis.");
  const artisanId = String(body.artisanId ?? "").trim();
  const rating = Number(body.rating);
  if (!artisanId || artisanId === uid) throw new Error("Artisan invalide.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error("La note doit être comprise entre 1 et 5.");
  }

  // Vérifier qu'une prestation terminée existe avec cet artisan
  const myOffers = await getDocs(
    query(collection(firestore, "offers"), where("clientId", "==", uid), where("status", "==", "completed"))
  );
  const completedIds = new Set(myOffers.docs.map((d) => d.id));
  if (completedIds.size === 0) {
    throw new Error("Vous ne pouvez noter un artisan qu'après une prestation terminée ensemble.");
  }
  const [acceptedProps, existingReviewsSnap] = await Promise.all([
    getDocs(
      query(
        collection(firestore, "proposals"),
        where("clientId", "==", uid),
        where("artisanId", "==", artisanId),
        where("status", "==", "accepted")
      )
    ),
    getDocs(
      query(
        collection(firestore, "reviews"),
        where("clientId", "==", uid),
        where("artisanId", "==", artisanId)
      )
    ),
  ]);
  const reviewedOfferIds = new Set(
    existingReviewsSnap.docs
      .map((d) => (d.data() as { offerId?: string }).offerId)
      .filter((x): x is string => Boolean(x))
  );
  const requestedOfferId = typeof body.offerId === "string" ? body.offerId.trim() : "";
  const matchingProp = acceptedProps.docs.find((d) => {
    const oid = (d.data() as RawProposal).offerId;
    if (!completedIds.has(oid)) return false;
    if (requestedOfferId) return oid === requestedOfferId;
    return !reviewedOfferIds.has(oid);
  });
  if (!matchingProp) {
    throw new Error(
      requestedOfferId
        ? "Aucune prestation terminée validée avec cet artisan pour cette demande."
        : "Toutes vos prestations terminées avec cet artisan ont déjà été évaluées."
    );
  }
  const offerId = (matchingProp.data() as RawProposal).offerId;
  const matchedOfferDoc = myOffers.docs.find((d) => d.id === offerId)?.data() as RawOffer | undefined;

  const reviewDocId = `${offerId}_${uid}`;
  const reviewRef = doc(firestore, "reviews", reviewDocId);
  const existingReviewSnap = await getDoc(reviewRef);
  if (existingReviewSnap.exists() || reviewedOfferIds.has(offerId)) {
    throw new Error("Vous avez déjà déposé un avis pour cette prestation.");
  }

  const commentText = sanitizeText(body.comment, 1000);
  const review = {
    clientId: uid,
    clientName: me.name,
    artisanId,
    offerId,
    rating,
    comment: commentText,
    createdAt: new Date().toISOString(),
  };
  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(reviewRef);
    if (snap.exists()) {
      throw new Error("Vous avez déjà déposé un avis pour cette prestation.");
    }
    tx.set(reviewRef, review);
  });
  await createNotif(artisanId, "review", `${me.name} vous a attribué ${rating}/5.`, "/artisan", uid);
  await postLifecycleEvent({
    senderUid: uid,
    senderName: me.name,
    senderAvatar: me.avatar,
    receiverUid: artisanId,
    content: `Évaluation publiée : ${rating}/5${commentText ? ` — « ${commentText} »` : ""}`,
    offerId,
    offerTitle: matchedOfferDoc?.title || "Prestation",
    lifecycleStatus: "reviewed",
  });
  return { review: { id: reviewDocId, ...review } };
}

async function createReport(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const reportedId = String(body.reportedId ?? "").trim();
  const reason = sanitizeText(body.reason, 1000);
  if (!reportedId || reportedId === uid) throw new Error("Utilisateur signalé invalide.");
  if (reason.length < 10) {
    throw new Error("Décrivez le motif du signalement (10 caractères minimum).");
  }
  const idMap = await fetchPublicProxyjobIds([reportedId]);
  await addDoc(collection(firestore, "reports"), {
    reporterId: uid,
    reporterProxyjobId: isValidProxyjobId(me.proxyjob_id) ? me.proxyjob_id : "",
    reportedId,
    reportedProxyjobId: idMap.get(reportedId) || "",
    reason,
    status: "new",
    createdAt: new Date().toISOString(),
  });
  return { ok: true };
}

async function submitAppFeedback(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const kind = String(body.kind ?? "").trim();
  if (kind !== "avis" && kind !== "recommandation" && kind !== "bug") {
    throw new Error("Type de retour invalide.");
  }
  const title = sanitizeText(body.title, 120);
  const message = sanitizeText(body.message, 2000);
  if (title.length < 3) throw new Error("Le titre doit contenir au moins 3 caractères.");
  if (message.length < 10) throw new Error("Le message doit contenir au moins 10 caractères.");

  let rating: number | null = null;
  if (kind === "avis") {
    const r = Number(body.rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      throw new Error("Veuillez sélectionner une note entre 1 et 5 étoiles.");
    }
    rating = r;
  }

  const page = typeof body.page === "string" && body.page.trim() ? sanitizeText(body.page, 160) : null;
  const deviceInfo =
    typeof body.deviceInfo === "string" && body.deviceInfo.trim()
      ? sanitizeText(body.deviceInfo, 160)
      : null;

  const ref = doc(collection(firestore, "appFeedback"));
  await setDoc(ref, {
    id: ref.id,
    userId: uid,
    userName: sanitizeText(me.name || "Utilisateur", 150) || "Utilisateur",
    userProxyjobId: isValidProxyjobId(me.proxyjob_id) ? me.proxyjob_id : "",
    kind,
    rating,
    title,
    message,
    page,
    deviceInfo,
    status: "nouveau",
    createdAt: new Date().toISOString(),
  });
  return { ok: true, id: ref.id };
}

// ── Messagerie & Notifications ──────────────────────────────
type RawMessage = {
  senderId: string;
  senderName?: string;
  senderAvatar?: string;
  receiverId: string;
  receiverName?: string;
  receiverAvatar?: string;
  content: string;
  imageUrl?: string;
  location?: { lat: number; lng: number; label?: string } | null;
  document?: { name: string; mimeType: string; size: number; dataUrl: string } | null;
  kind?: ChatMessageKind;
  offerId?: string | null;
  offerTitle?: string | null;
  lifecycleStatus?: OfferStatus | "reviewed" | null;
  read: boolean;
  createdAt: string;
};

async function getMessages(searchParams: URLSearchParams) {
  const { uid } = await requireUser();
  const withId = searchParams.get("with");

  const [sentSnap, recvSnap] = await Promise.all([
    getDocs(
      query(
        collection(firestore, "messages"),
        where("senderId", "==", uid),
        orderBy("createdAt", "desc"),
        limit(300)
      )
    ),
    getDocs(
      query(
        collection(firestore, "messages"),
        where("receiverId", "==", uid),
        orderBy("createdAt", "desc"),
        limit(300)
      )
    ),
  ]);

  const all = [...sentSnap.docs, ...recvSnap.docs].map((d) => ({
    id: d.id,
    ...(d.data() as RawMessage),
  }));

  if (withId) {
    const thread = all
      .filter((m) => (m.senderId === uid && m.receiverId === withId) || (m.senderId === withId && m.receiverId === uid))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

    // Marquer reçus comme lus
    const unread = recvSnap.docs.filter((d) => {
      const m = d.data() as RawMessage;
      return m.senderId === withId && !m.read;
    });
    if (unread.length > 0) {
      await Promise.all(unread.map((d) => updateDoc(d.ref, { read: true }))).catch(() => {});
    }

    const peerMap = await fetchPublicPeersMap([withId]);
    const peer = peerMap.get(withId);
    const sample = thread[0];
    const fallbackName = sample
      ? (sample.senderId === withId ? sample.senderName : sample.receiverName) || "Utilisateur"
      : "Utilisateur";
    const fallbackAvatar = sample
      ? (sample.senderId === withId ? sample.senderAvatar : sample.receiverAvatar) || ""
      : "";
    return {
      thread,
      other: {
        id: withId,
        proxyjob_id: peer?.proxyjob_id || "",
        name: peer && peer.name !== "Utilisateur ProxyJob" ? peer.name : fallbackName,
        avatar: peer?.avatar || fallbackAvatar,
        isArtisan: Boolean(peer?.isArtisan),
      },
    };
  }

  const map = new Map<string, Conversation>();
  all
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .forEach((m) => {
      const otherId = m.senderId === uid ? m.receiverId : m.senderId;
      const fallbackName = m.senderId === uid ? m.receiverName || "Utilisateur" : m.senderName || "Utilisateur";
      const fallbackAvatar = m.senderId === uid ? m.receiverAvatar || "" : m.senderAvatar || "";
      const existing = map.get(otherId);
      map.set(otherId, {
        otherId,
        otherName: fallbackName,
        otherAvatar: fallbackAvatar,
        lastContent:
          m.content ||
          (m.kind === "location" || m.location
            ? `Position partagée${m.location?.label ? ` · ${m.location.label}` : ""}`
            : m.kind === "document" || m.document
              ? `Document : ${m.document?.name || "fichier"}`
              : m.imageUrl
                ? "Photo jointe"
                : ""),
        lastAt: m.createdAt,
        unread: (existing?.unread ?? 0) + (m.receiverId === uid && !m.read ? 1 : 0),
      });
    });

  const convIds = [...map.keys()];
  const convPeersMap = await fetchPublicPeersMap(convIds);
  const conversations = [...map.values()]
    .map((c) => {
      const peer = convPeersMap.get(c.otherId);
      return {
        ...c,
        otherName: peer && peer.name !== "Utilisateur ProxyJob" ? peer.name : c.otherName,
        otherAvatar: peer?.avatar || c.otherAvatar,
        otherProxyjobId: peer?.proxyjob_id || undefined,
      };
    })
    .sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  return { conversations };
}

async function sendMessage(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const to = String(body.to ?? "").trim();
  const content = sanitizeText(body.content, 2000);
  const imgCheck = validateImageUrl(body.imageUrl);
  if (!imgCheck.ok) throw new Error(imgCheck.error);

  let locationPayload: { lat: number; lng: number; label?: string } | null = null;
  if (body.location && typeof body.location === "object") {
    const rawLoc = body.location as Record<string, unknown>;
    const lat = Number(rawLoc.lat);
    const lng = Number(rawLoc.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isValidGeoPoint(lat, lng)) {
      throw new Error("Coordonnées de localisation invalides.");
    }
    const label = typeof rawLoc.label === "string" ? sanitizeText(rawLoc.label, 200) : "";
    locationPayload = label ? { lat, lng, label } : { lat, lng };
  }

  let documentPayload: { name: string; mimeType: string; size: number; dataUrl: string } | null = null;
  if (body.document !== undefined && body.document !== null) {
    const docCheck = validateDocumentAttachment(body.document);
    if (!docCheck.ok) throw new Error(docCheck.error);
    documentPayload = docCheck.value;
  }

  if (!to || to === uid || (!content && !imgCheck.value && !locationPayload && !documentPayload)) {
    throw new Error("Message invalide");
  }

  const kind: ChatMessageKind = locationPayload
    ? "location"
    : documentPayload
      ? "document"
      : "text";

  const peerMap = await fetchPublicPeersMap([to]);
  const peer = peerMap.get(to);
  const receiverName = peer?.name || "Utilisateur";
  const receiverAvatar = peer?.avatar || "";

  const msg: RawMessage = {
    senderId: uid,
    senderName: me.name,
    senderAvatar: me.avatar || "",
    receiverId: to,
    receiverName,
    receiverAvatar,
    content,
    imageUrl: imgCheck.value,
    kind,
    ...(locationPayload ? { location: locationPayload } : {}),
    ...(documentPayload ? { document: documentPayload } : {}),
    read: false,
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(firestore, "messages"), msg);
  const previewText = content
    ? `${me.name} : ${content.slice(0, 120)}${content.length > 120 ? "…" : ""}`
    : locationPayload
      ? `${me.name} vous a envoyé sa localisation.`
      : documentPayload
        ? `${me.name} vous a envoyé un document (${documentPayload.name}).`
        : `${me.name} vous a envoyé une photo.`;
  void createNotif(
    to,
    "message",
    previewText,
    `/messagerie?with=${encodeURIComponent(uid)}`,
    uid
  );
  return { message: { id: ref.id, ...msg } };
}

async function listNotifications() {
  const { uid } = await requireUser();
  const snap = await getDocs(
    query(collection(firestore, "notifications"), where("userId", "==", uid), limit(100))
  );
  const notifications = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as { type: string; content: string; link: string; read: boolean; createdAt: string }) }))
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
  return { notifications };
}

async function markNotificationsRead(body: JsonBody) {
  const { uid } = await requireUser();
  if (body.action === "readOne" && typeof body.id === "string" && body.id.trim()) {
    const notifRef = doc(firestore, "notifications", body.id.trim());
    const snap = await getDoc(notifRef);
    if (snap.exists() && (snap.data() as { userId?: string }).userId === uid) {
      await updateDoc(notifRef, { read: true });
    }
    return { ok: true };
  }
  const snap = await getDocs(
    query(collection(firestore, "notifications"), where("userId", "==", uid), where("read", "==", false))
  );
  if (snap.empty) return { ok: true };
  // Découpe en tranches de 450 opérations (limite Firestore writeBatch = 500)
  for (let i = 0; i < snap.docs.length; i += 450) {
    const chunk = snap.docs.slice(i, i + 450);
    const batch = writeBatch(firestore);
    chunk.forEach((d) => batch.update(d.ref, { read: true }));
    await batch.commit();
  }
  return { ok: true };
}

async function getPublicUserProfile(targetId: string) {
  const { uid } = await requireUser();
  if (!targetId) throw new Error("Utilisateur introuvable.");
  const [pubSnap, artSnap, openSnap] = await Promise.all([
    getDoc(doc(firestore, "publicUsers", targetId)).catch(() => null),
    getDoc(doc(firestore, "artisanProfiles", targetId)).catch(() => null),
    getDocs(query(collection(firestore, "offers"), where("status", "==", "open"), limit(300))).catch(() => null),
  ]);
  const pubData =
    pubSnap && pubSnap.exists()
      ? (pubSnap.data() as {
          proxyjob_id?: string;
          name?: string;
          avatar?: string | null;
          city?: string | null;
          visible?: boolean;
        })
      : null;
  if (pubData?.visible === false && targetId !== uid) {
    throw new Error("Utilisateur introuvable.");
  }

  if (artSnap && artSnap.exists()) {
    const a = artSnap.data() as ArtisanProfileDoc;
    if (a.visible === false && targetId !== uid) {
      throw new Error("Utilisateur introuvable.");
    }
    return {
      user: {
        id: targetId,
        proxyjob_id: isValidProxyjobId(a.proxyjob_id)
          ? a.proxyjob_id
          : isValidProxyjobId(pubData?.proxyjob_id)
            ? pubData.proxyjob_id
            : "",
        name: a.name || a.companyName || pubData?.name || "Jobeur",
        avatar: a.avatar || pubData?.avatar || "",
        city: a.city || pubData?.city || "",
        isArtisan: true,
        activity: a.activity,
        openOffersCount: 0,
        completedOffersCount: a.completedJobs ?? 0,
      },
    };
  }
  const [mySentSnap, myRecvSnap] = await Promise.all([
    getDocs(query(collection(firestore, "messages"), where("senderId", "==", uid), limit(100))).catch(() => null),
    getDocs(query(collection(firestore, "messages"), where("receiverId", "==", uid), limit(100))).catch(() => null),
  ]);
  const openOffers = (openSnap ? openSnap.docs.map((d) => d.data() as RawOffer) : []).filter(
    (o) => o.clientId === targetId
  );
  const sentToTarget = mySentSnap?.docs
    .map((d) => d.data() as RawMessage)
    .find((m) => m.receiverId === targetId);
  const recvFromTarget = myRecvSnap?.docs
    .map((d) => d.data() as RawMessage)
    .find((m) => m.senderId === targetId);
  const name =
    pubData?.name ||
    openOffers.find((o) => o.clientName)?.clientName ||
    recvFromTarget?.senderName ||
    sentToTarget?.receiverName ||
    "Utilisateur ProxyJob";
  const avatar = pubData?.avatar || recvFromTarget?.senderAvatar || sentToTarget?.receiverAvatar || "";
  const city = pubData?.city || openOffers.find((o) => o.city)?.city || "";

  return {
    user: {
      id: targetId,
      proxyjob_id: isValidProxyjobId(pubData?.proxyjob_id) ? pubData.proxyjob_id : "",
      name,
      avatar,
      city,
      isArtisan: false,
      activity: "",
      openOffersCount: openOffers.length,
      completedOffersCount: 0,
    },
  };
}

// ── Routeur Firebase unifié + micro-cache SWR ultra-rapide ────
const READ_CACHE_TTL_MS = 10_000;
const apiReadCache = new Map<string, { data: unknown; ts: number }>();
const inFlightReads = new Map<string, Promise<unknown>>();
let lastCacheUid: string | null = null;

function canonicalizeApiPath(rawPath: string): string {
  const url = new URL(rawPath, "https://proxijob.local");
  url.searchParams.sort();
  const qs = url.searchParams.toString();
  return qs ? `${url.pathname}?${qs}` : url.pathname;
}

export function invalidateApiReadCache(): void {
  apiReadCache.clear();
  inFlightReads.clear();
}

export function peekApiReadCache<T = unknown>(rawPath: string): T | null {
  const uid = auth.currentUser?.uid ?? null;
  if (!uid || (lastCacheUid && lastCacheUid !== uid)) return null;
  const entry = apiReadCache.get(`${uid}::${canonicalizeApiPath(rawPath)}`);
  if (!entry) return null;
  if (Date.now() - entry.ts > 60_000) return null;
  return entry.data as T;
}

function safeDecodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    throw new Error("Identifiant invalide dans la requête.");
  }
}

export async function dispatchFirebaseApi<T = unknown>(
  rawPath: string,
  opts?: RequestInit
): Promise<T> {
  const method = (opts?.method || "GET").toUpperCase();
  const url = new URL(rawPath, "https://proxijob.local");
  const pathname = url.pathname;
  let body: JsonBody = {};
  if (typeof opts?.body === "string" && opts.body) {
    try {
      body = JSON.parse(opts.body) as JsonBody;
    } catch {
      throw new Error("Corps de requête JSON invalide.");
    }
  }

  // Toute mutation invalide immédiatement le cache lecture et le profil caché
  if (method !== "GET") {
    invalidateApiReadCache();
    invalidateUserSessionCache();
  } else {
    const uid = auth.currentUser?.uid ?? null;
    if (lastCacheUid && uid && lastCacheUid !== uid) {
      invalidateApiReadCache();
    }
    if (uid) {
      lastCacheUid = uid;
      const cacheKey = `${uid}::${canonicalizeApiPath(rawPath)}`;
      const isDetailIncrement = pathname.startsWith("/api/artisans/") || pathname === "/api/messages";
      if (!isDetailIncrement) {
        const hit = apiReadCache.get(cacheKey);
        if (hit && Date.now() - hit.ts < READ_CACHE_TTL_MS) {
          return hit.data as T;
        }
        const pending = inFlightReads.get(cacheKey);
        if (pending) return pending as Promise<T>;
      }
    }
  }

  const run = async (): Promise<unknown> => {
    if (pathname === "/api/auth/me" && method === "GET") {
      const me = await getCurrentUserFirebase();
      if (!me) throw new Error("Non connecté");
      return me;
    }
    if (pathname === "/api/auth/logout" && method === "POST") {
      await logoutFirebase();
      invalidateApiReadCache();
      return { ok: true };
    }
    if (pathname === "/api/auth/update" && method === "POST") {
      const user = await updateUserProfileFirebase(body as Parameters<typeof updateUserProfileFirebase>[0]);
      return { user };
    }
    if (pathname === "/api/auth/email" && method === "POST") {
      return await updateEmailFirebase(
        String(body.email ?? ""),
        typeof body.password === "string" ? body.password : undefined
      );
    }
    if (pathname === "/api/auth/reset-password" && method === "POST") {
      await resetPasswordFirebase(String(body.contact ?? ""));
      return { ok: true };
    }
    if (pathname === "/api/spaces" && method === "POST") {
      return await activateSpaceFirebase(
        body.space as "client" | "artisan",
        body.profile as Parameters<typeof activateSpaceFirebase>[1]
      );
    }
    if (pathname === "/api/geo" && method === "POST") {
      return await updateGeoFirebase({
        lat: Number(body.lat),
        lng: Number(body.lng),
        city: typeof body.city === "string" ? body.city : undefined,
        accuracy: typeof body.accuracy === "number" ? body.accuracy : undefined,
        source: body.source === "city" ? "city" : "gps",
      });
    }
    if (pathname === "/api/artisans" && method === "GET") {
      return await listArtisans(url.searchParams);
    }
    if (pathname.startsWith("/api/artisans/") && method === "GET") {
      const id = safeDecodeSegment(pathname.slice("/api/artisans/".length));
      return await getArtisanDetail(id, url.searchParams);
    }
    if (pathname.startsWith("/api/users/") && method === "GET") {
      const id = safeDecodeSegment(pathname.slice("/api/users/".length));
      return await getPublicUserProfile(id);
    }
    if (pathname === "/api/favorites") {
      if (method === "GET") return await listFavorites();
      if (method === "POST") return await toggleFavorite(body);
    }
    if (pathname === "/api/offers") {
      if (method === "GET") return await listOffers(url.searchParams);
      if (method === "POST") return await createOffer(body);
    }
    if (pathname.startsWith("/api/offers/") && pathname.endsWith("/apply") && method === "POST") {
      const offerId = safeDecodeSegment(pathname.slice("/api/offers/".length, -"/apply".length));
      return await applyToOffer(offerId, body);
    }
    if (pathname.startsWith("/api/offers/") && !pathname.endsWith("/apply") && method === "PATCH") {
      const offerId = safeDecodeSegment(pathname.slice("/api/offers/".length));
      return await updateOffer(offerId, body);
    }
    if (pathname === "/api/proposals" && method === "GET") {
      return await listMyProposals();
    }
    if (pathname === "/api/missions" && method === "GET") {
      return await getMissionsWithPeer(url.searchParams.get("with") || "");
    }
    if (pathname === "/api/profile") {
      if (method === "GET") return await getMyArtisanProfile();
      if (method === "PUT") return await saveArtisanProfile(body);
      if (method === "POST") return await handlePortfolioAction(body);
    }
    if (pathname === "/api/reviews") {
      if (method === "GET") return await getMyReviewsStats();
      if (method === "POST") return await createReview(body);
    }
    if (pathname === "/api/messages") {
      if (method === "GET") return await getMessages(url.searchParams);
      if (method === "POST") return await sendMessage(body);
    }
    if (pathname === "/api/notifications") {
      if (method === "GET") return await listNotifications();
      if (method === "POST") return await markNotificationsRead(body);
    }
    if (pathname === "/api/report" && method === "POST") {
      return await createReport(body);
    }
    if (pathname === "/api/feedback" && method === "POST") {
      return await submitAppFeedback(body);
    }

    throw new Error(`Endpoint non supporté : ${pathname}`);
  };

  const fbUser = await waitForAuthUser();
  const uid = fbUser?.uid ?? null;
  if (method === "GET" && uid && pathname !== "/api/messages" && !pathname.startsWith("/api/artisans/")) {
    const cacheKey = `${uid}::${canonicalizeApiPath(rawPath)}`;
    const promise = run()
      .then((res) => {
        apiReadCache.set(cacheKey, { data: res, ts: Date.now() });
        return res;
      })
      .finally(() => {
        inFlightReads.delete(cacheKey);
      });
    inFlightReads.set(cacheKey, promise);
    return promise as Promise<T>;
  }

  return (await run()) as T;
}
