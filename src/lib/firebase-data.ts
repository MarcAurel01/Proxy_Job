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
  increment,
  query,
  where,
} from "firebase/firestore";
import { auth, firestore } from "./firebase";
import {
  waitForAuthUser,
  getCurrentUserFirebase,
  getCachedUserDoc,
  invalidateUserSessionCache,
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
import { sanitizeText, validateImageUrl } from "./validation";
import type {
  ArtisanListItem,
  Conversation,
  OfferItem,
  ProposalItem,
  ReviewItem,
} from "./types";

type JsonBody = Record<string, unknown>;

async function requireUser(): Promise<{ uid: string; doc: UserDoc }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");
  const userDoc = await getCachedUserDoc(fbUser.uid);
  if (!userDoc) throw new Error("Profil utilisateur introuvable.");
  return { uid: fbUser.uid, doc: userDoc };
}

async function createNotif(userId: string, type: string, content: string, link: string) {
  try {
    await addDoc(collection(firestore, "notifications"), {
      userId,
      type,
      content: sanitizeText(content, 400),
      link,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Notification non bloquante
  }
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

function toArtisanListItem(
  p: ArtisanProfileDoc,
  reviews: Array<{ artisanId: string; rating: number }>,
  favSet: Set<string>,
  viewerLat: number | null,
  viewerLng: number | null,
  opts?: { allowUnlocated?: boolean }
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

  return {
    id: p.userId,
    name: p.name || p.companyName || "Artisan",
    avatar: p.avatar || "",
    activity: p.activity || "Bricolage",
    entityType: p.entityType || "particulier",
    companyName: p.companyName || "",
    description: p.description || "",
    skills: p.skills || [],
    city: resolvedCity,
    lat: artCoords?.lat ?? null,
    lng: artCoords?.lng ?? null,
    distanceKm:
      viewerLat !== null && viewerLng !== null && artCoords
        ? haversineKm(viewerLat, viewerLng, artCoords.lat, artCoords.lng)
        : null,
    rating,
    reviewCount: revs.length,
    completedJobs: p.completedJobs ?? 0,
    views: p.views ?? 0,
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
  const q = (searchParams.get("q") || "").toLowerCase();
  const viewer = resolveOptionalCoords(
    searchParams.get("lat"),
    searchParams.get("lng"),
    me.lat,
    me.lng
  );
  if (!viewer) {
    return { artisans: [], count: 0, locationRequired: true };
  }
  const sort = searchParams.get("sort") || "distance";

  const [artSnap, revSnap, favSet] = await Promise.all([
    getDocs(collection(firestore, "artisanProfiles")),
    getDocs(collection(firestore, "reviews")),
    getFavoriteIds(uid),
  ]);

  const revs = revSnap.docs.map((d) => d.data() as { artisanId: string; rating: number });
  const list = artSnap.docs
    .map((d) => toArtisanListItem(d.data() as ArtisanProfileDoc, revs, favSet, viewer.lat, viewer.lng))
    .filter((a): a is ArtisanListItem => a !== null)
    .filter((a) => a.distanceKm !== null && a.distanceKm <= radius)
    .filter((a) => {
      if (!category || category === "Tous") return true;
      if (category === AUTRES) return !isStandardCategory(a.activity);
      return a.activity.toLowerCase() === category.toLowerCase();
    })
    .filter((a) =>
      q ? `${a.name} ${a.activity} ${(a.skills || []).join(" ")}`.toLowerCase().includes(q) : true
    );

  list.sort((a, b) =>
    sort === "rating"
      ? b.rating - a.rating || (a.distanceKm ?? 0) - (b.distanceKm ?? 0)
      : (a.distanceKm ?? 0) - (b.distanceKm ?? 0)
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
        await updateDoc(artRef, { views: increment(1) });
        addedView = 1;
        invalidateApiReadCache();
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

  const [portSnap, revSnap, favSet] = await Promise.all([
    getDocs(query(collection(firestore, "portfolioItems"), where("artisanId", "==", artisanId))),
    getDocs(query(collection(firestore, "reviews"), where("artisanId", "==", artisanId))),
    getFavoriteIds(uid),
  ]);

  const portfolio = portSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
    .sort((a, b) => String((a as { createdAt?: string }).createdAt ?? "") < String((b as { createdAt?: string }).createdAt ?? "") ? -1 : 1);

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
      views: (p.views ?? 0) + addedView,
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
    getDocs(collection(firestore, "artisanProfiles")),
    getDocs(collection(firestore, "reviews")),
  ]);
  const revs = revSnap.docs.map((d) => d.data() as { artisanId: string; rating: number });
  const viewer = resolveOptionalCoords(me.lat, me.lng);

  const artisans = artSnap.docs
    .map((d) => d.data() as ArtisanProfileDoc)
    .filter((p) => favSet.has(p.userId))
    .map((p) =>
      toArtisanListItem(p, revs, favSet, viewer?.lat ?? null, viewer?.lng ?? null, {
        allowUnlocated: true,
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
  title: string;
  description: string;
  category: string;
  budget: number | null;
  urgent: boolean;
  status: "open" | "in_progress" | "completed" | "cancelled";
  city?: string;
  lat: number | null;
  lng: number | null;
  imageUrl?: string;
  createdAt: string;
};

type RawProposal = {
  offerId: string;
  clientId: string;
  artisanId: string;
  artisanName?: string;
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
  const viewer = resolveOptionalCoords(
    searchParams.get("lat"),
    searchParams.get("lng"),
    me.lat,
    me.lng
  );

  if (mine) {
    const [offSnap, propSnap] = await Promise.all([
      getDocs(query(collection(firestore, "offers"), where("clientId", "==", uid))),
      getDocs(query(collection(firestore, "proposals"), where("clientId", "==", uid))),
    ]);
    const allProps = propSnap.docs.map((d) => ({ id: d.id, ...(d.data() as RawProposal) }));
    const list: OfferItem[] = offSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as RawOffer) }))
      .filter((r) => !status || r.status === status)
      .map((r) => {
        const props: ProposalItem[] = allProps
          .filter((p) => p.offerId === r.id)
          .map((p) => ({
            id: p.id,
            offerId: p.offerId,
            artisanId: p.artisanId,
            artisanName: p.artisanName || "Artisan",
            activity: p.activity || "Bricolage",
            message: p.message || "",
            price: p.price ?? null,
            status: p.status,
            createdAt: p.createdAt,
          }));
        return {
          id: r.id,
          clientId: r.clientId,
          clientName: r.clientName || me.name,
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
          proposals: props,
          createdAt: r.createdAt,
        };
      })
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    return { offers: list };
  }

  if (!viewer) {
    return { offers: [], locationRequired: true };
  }

  const [offSnap, myPropSnap] = await Promise.all([
    getDocs(query(collection(firestore, "offers"), where("status", "==", "open"))),
    getDocs(query(collection(firestore, "proposals"), where("artisanId", "==", uid))),
  ]);

  const myPropsByOffer = new Map<string, { id: string; price: number | null; status: string }>();
  myPropSnap.docs.forEach((d) => {
    const p = d.data() as RawProposal;
    myPropsByOffer.set(p.offerId, { id: d.id, price: p.price ?? null, status: p.status });
  });

  const list: OfferItem[] = offSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as RawOffer) }))
    .filter((r) => r.clientId !== uid)
    .map((r) => {
      const oCoords = resolveOptionalCoords(r.lat, r.lng);
      if (!oCoords) return null;
      const distanceKm = haversineKm(viewer.lat, viewer.lng, oCoords.lat, oCoords.lng);
      const city =
        (r.city || "").trim() ||
        nearestKnownCity(oCoords.lat, oCoords.lng, 30)?.city ||
        "";
      return {
        id: r.id,
        clientId: r.clientId,
        clientName: r.clientName || "Client",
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
    .filter((o) => (o.distanceKm ?? 0) <= radius)
    .filter((o) => {
      if (!category || category === "Tous") return true;
      if (category === AUTRES) return !isStandardCategory(o.category);
      return o.category.toLowerCase() === category.toLowerCase();
    });

  list.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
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
    title,
    description,
    category,
    budget:
      typeof body.budget === "number" && Number.isFinite(body.budget) && body.budget > 0 && body.budget < 1_000_000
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
  return { offer: { id: ref.id, ...payload } };
}

async function applyToOffer(offerId: string, body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) {
    throw new Error("Activez d'abord votre espace Artisan pour postuler.");
  }
  const offerSnap = await getDoc(doc(firestore, "offers", offerId));
  if (!offerSnap.exists()) throw new Error("Demande introuvable.");
  const offer = offerSnap.data() as RawOffer;
  if (offer.status !== "open") throw new Error("Cette demande n'est plus ouverte.");
  if (offer.clientId === uid) throw new Error("Vous ne pouvez pas postuler à votre propre demande.");

  const existing = await getDocs(
    query(collection(firestore, "proposals"), where("offerId", "==", offerId), where("artisanId", "==", uid))
  );
  if (!existing.empty) throw new Error("Vous avez déjà postulé à cette demande.");

  const artSnap = await getDoc(doc(firestore, "artisanProfiles", uid));
  const activity = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc).activity : "Bricolage";

  const proposal: RawProposal = {
    offerId,
    clientId: offer.clientId,
    artisanId: uid,
    artisanName: me.name,
    activity,
    message: sanitizeText(body.message, 500),
    price: typeof body.price === "number" && body.price > 0 && body.price < 1000000 ? Math.round(body.price) : null,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(firestore, "proposals"), proposal);
  await createNotif(offer.clientId, "proposal", `${me.name} a répondu à votre demande « ${offer.title} ».`, "/client/offres");
  return { proposal: { id: ref.id, ...proposal } };
}

async function updateOffer(offerId: string, body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const offerRef = doc(firestore, "offers", offerId);
  const offerSnap = await getDoc(offerRef);
  if (!offerSnap.exists()) throw new Error("Demande introuvable.");
  const offer = offerSnap.data() as RawOffer;
  if (offer.clientId !== uid) throw new Error("Seul le client peut modifier cette demande.");

  const next = String(body.status ?? "");
  const allowed: Record<string, string[]> = {
    open: ["in_progress", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };
  if (!(allowed[offer.status] ?? []).includes(next)) {
    throw new Error(`Transition invalide : « ${offer.status} » → « ${next} » impossible.`);
  }

  if (next === "in_progress") {
    const proposalId = String(body.proposalId ?? "");
    if (!proposalId) throw new Error("Une proposition est requise pour démarrer la prestation.");
    const propRef = doc(firestore, "proposals", proposalId);
    const propSnap = await getDoc(propRef);
    if (!propSnap.exists()) throw new Error("Proposition invalide.");
    const prop = propSnap.data() as RawProposal;
    if (prop.offerId !== offerId) throw new Error("Proposition appartenant à une autre demande.");

    const allOfferProps = await getDocs(
      query(collection(firestore, "proposals"), where("offerId", "==", offerId), where("clientId", "==", uid))
    );
    const batch = writeBatch(firestore);
    allOfferProps.docs.forEach((d) => {
      batch.update(d.ref, { status: d.id === proposalId ? "accepted" : "declined" });
    });
    batch.update(offerRef, { status: "in_progress" });
    await batch.commit();
    await createNotif(
      prop.artisanId,
      "proposal",
      `${me.name} a accepté votre proposition pour « ${offer.title} ».`,
      "/artisan/offres"
    );
    return { ok: true };
  }

  if (next === "completed") {
    const accepted = await getDocs(
      query(
        collection(firestore, "proposals"),
        where("offerId", "==", offerId),
        where("clientId", "==", uid),
        where("status", "==", "accepted")
      )
    );
    if (accepted.empty) throw new Error("Impossible : aucune proposition acceptée pour cette demande.");
    const acceptedProp = accepted.docs[0]!.data() as RawProposal;
    await updateDoc(offerRef, { status: "completed" });
    try {
      const artRef = doc(firestore, "artisanProfiles", acceptedProp.artisanId);
      const artSnap = await getDoc(artRef);
      if (
        artSnap.exists() &&
        (artSnap.data() as { lastCompletedOfferId?: string }).lastCompletedOfferId !== offerId
      ) {
        await updateDoc(artRef, {
          completedJobs: increment(1),
          lastCompletedOfferId: offerId,
        });
      }
    } catch {
      // Non bloquant si déjà comptabilisé
    }
    await createNotif(acceptedProp.artisanId, "completed", `La prestation « ${offer.title} » est terminée. Merci !`, "/artisan");
    return { ok: true };
  }

  await updateDoc(offerRef, { status: "cancelled" });
  return { ok: true };
}

async function listMyProposals() {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) return { proposals: [] };

  const [propSnap, offSnap] = await Promise.all([
    getDocs(query(collection(firestore, "proposals"), where("artisanId", "==", uid))),
    getDocs(collection(firestore, "offers")),
  ]);
  const offerMap = new Map(offSnap.docs.map((d) => [d.id, d.data() as RawOffer]));

  const list = propSnap.docs
    .map((d) => {
      const p = d.data() as RawProposal;
      const offer = offerMap.get(p.offerId);
      return {
        id: d.id,
        offerId: p.offerId,
        title: offer?.title || "Demande supprimée",
        category: offer?.category || "",
        urgent: Boolean(offer?.urgent),
        offerStatus: offer?.status || "open",
        budget: offer?.budget ?? null,
        price: p.price ?? null,
        message: p.message || "",
        status: p.status,
        clientId: p.clientId,
        clientName: offer?.clientName || "Client",
        createdAt: p.createdAt,
      };
    })
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));

  return { proposals: list };
}

// ── Profil artisan & portfolio ──────────────────────────────
async function getMyArtisanProfile() {
  const { uid } = await requireUser();
  const [artSnap, portSnap] = await Promise.all([
    getDoc(doc(firestore, "artisanProfiles", uid)),
    getDocs(query(collection(firestore, "portfolioItems"), where("artisanId", "==", uid))),
  ]);
  const profile = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
  const portfolio = portSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
    .sort((a, b) => (String((a as { createdAt?: string }).createdAt ?? "") < String((b as { createdAt?: string }).createdAt ?? "") ? -1 : 1));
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

  const next: ArtisanProfileDoc = {
    id: uid,
    userId: uid,
    name: me.name,
    avatar: me.avatar,
    city: me.city,
    lat: me.lat,
    lng: me.lng,
    emailVerified: me.emailVerified,
    activity: sanitizeText(body.activity || "Bricolage", 80) || "Bricolage",
    entityType: body.entityType === "entreprise" ? "entreprise" : "particulier",
    companyName: sanitizeText(body.companyName, 120),
    description: sanitizeText(body.description, 2000),
    skills: Array.isArray(body.skills)
      ? body.skills.filter((s): s is string => typeof s === "string").map((s) => sanitizeText(s, 50)).filter(Boolean).slice(0, 20)
      : [],
    availability:
      body.availability && typeof body.availability === "object"
        ? (body.availability as { days: string[]; hours: string })
        : { days: [], hours: "9h - 18h" },
    views: existing?.views ?? 0,
    completedJobs: existing?.completedJobs ?? 0,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  await setDoc(artRef, next, { merge: true });
  return { profile: next };
}

async function handlePortfolioAction(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  if (!me.spaces?.includes("artisan")) throw new Error("Accès réservé aux artisans.");

  if (body.action === "portfolio") {
    const title = sanitizeText(body.title, 120) || "Réalisation";
    const beforeCheck = validateImageUrl(body.beforeUrl);
    if (!beforeCheck.ok) throw new Error(`Photo avant : ${beforeCheck.error}`);
    const afterCheck = validateImageUrl(body.afterUrl);
    if (!afterCheck.ok) throw new Error(`Photo après : ${afterCheck.error}`);

    const payload = {
      artisanId: uid,
      title,
      beforeUrl: beforeCheck.value,
      afterUrl: afterCheck.value,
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
  const acceptedProps = await getDocs(
    query(
      collection(firestore, "proposals"),
      where("clientId", "==", uid),
      where("artisanId", "==", artisanId),
      where("status", "==", "accepted")
    )
  );
  const matchingProp = acceptedProps.docs.find((d) =>
    completedIds.has((d.data() as RawProposal).offerId)
  );
  if (!matchingProp) {
    throw new Error("Aucune prestation terminée validée avec cet artisan.");
  }
  const offerId = (matchingProp.data() as RawProposal).offerId;

  const dup = await getDocs(
    query(
      collection(firestore, "reviews"),
      where("clientId", "==", uid),
      where("artisanId", "==", artisanId),
      where("offerId", "==", offerId)
    )
  );
  if (!dup.empty) throw new Error("Vous avez déjà déposé un avis pour cette prestation.");

  const review = {
    clientId: uid,
    clientName: me.name,
    artisanId,
    offerId,
    rating,
    comment: sanitizeText(body.comment, 1000),
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(firestore, "reviews"), review);
  await createNotif(artisanId, "review", `${me.name} vous a attribué ${rating}/5.`, "/artisan");
  return { review: { id: ref.id, ...review } };
}

async function createReport(body: JsonBody) {
  const { uid } = await requireUser();
  const reportedId = String(body.reportedId ?? "").trim();
  const reason = sanitizeText(body.reason, 1000);
  if (!reportedId || reportedId === uid || !reason) throw new Error("Signalement invalide.");
  await addDoc(collection(firestore, "reports"), {
    reporterId: uid,
    reportedId,
    reason,
    createdAt: new Date().toISOString(),
  });
  return { ok: true };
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
  read: boolean;
  createdAt: string;
};

async function getMessages(searchParams: URLSearchParams) {
  const { uid } = await requireUser();
  const withId = searchParams.get("with");

  const [sentSnap, recvSnap] = await Promise.all([
    getDocs(query(collection(firestore, "messages"), where("senderId", "==", uid))),
    getDocs(query(collection(firestore, "messages"), where("receiverId", "==", uid))),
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

    let otherName = "Utilisateur";
    let otherAvatar = "";
    const sample = thread[0];
    if (sample) {
      if (sample.senderId === withId) {
        otherName = sample.senderName || otherName;
        otherAvatar = sample.senderAvatar || "";
      } else {
        otherName = sample.receiverName || otherName;
        otherAvatar = sample.receiverAvatar || "";
      }
    } else {
      const artSnap = await getDoc(doc(firestore, "artisanProfiles", withId));
      if (artSnap.exists()) {
        const a = artSnap.data() as ArtisanProfileDoc;
        otherName = a.name || a.companyName || otherName;
        otherAvatar = a.avatar || "";
      } else {
        const clientOffers = await getDocs(query(collection(firestore, "offers"), where("clientId", "==", withId)));
        const firstOffer = clientOffers.docs[0]?.data() as RawOffer | undefined;
        if (firstOffer?.clientName) otherName = firstOffer.clientName;
      }
    }
    return { thread, other: { id: withId, name: otherName, avatar: otherAvatar } };
  }

  const map = new Map<string, Conversation>();
  all
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .forEach((m) => {
      const otherId = m.senderId === uid ? m.receiverId : m.senderId;
      const otherName = m.senderId === uid ? m.receiverName || "Utilisateur" : m.senderName || "Utilisateur";
      const otherAvatar = m.senderId === uid ? m.receiverAvatar || "" : m.senderAvatar || "";
      const existing = map.get(otherId);
      map.set(otherId, {
        otherId,
        otherName,
        otherAvatar,
        lastContent: m.content || (m.imageUrl ? "Photo jointe" : ""),
        lastAt: m.createdAt,
        unread: (existing?.unread ?? 0) + (m.receiverId === uid && !m.read ? 1 : 0),
      });
    });

  const conversations = [...map.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  return { conversations };
}

async function sendMessage(body: JsonBody) {
  const { uid, doc: me } = await requireUser();
  const to = String(body.to ?? "").trim();
  const content = sanitizeText(body.content, 2000);
  const imgCheck = validateImageUrl(body.imageUrl);
  if (!imgCheck.ok) throw new Error(imgCheck.error);
  if (!to || to === uid || (!content && !imgCheck.value)) {
    throw new Error("Message invalide");
  }

  let receiverName = "Utilisateur";
  let receiverAvatar = "";
  const artSnap = await getDoc(doc(firestore, "artisanProfiles", to));
  if (artSnap.exists()) {
    const a = artSnap.data() as ArtisanProfileDoc;
    receiverName = a.name || a.companyName || receiverName;
    receiverAvatar = a.avatar || "";
  } else {
    const clientOffers = await getDocs(query(collection(firestore, "offers"), where("clientId", "==", to)));
    const firstOffer = clientOffers.docs[0]?.data() as RawOffer | undefined;
    if (firstOffer?.clientName) receiverName = firstOffer.clientName;
  }

  const msg: RawMessage = {
    senderId: uid,
    senderName: me.name,
    senderAvatar: me.avatar || "",
    receiverId: to,
    receiverName,
    receiverAvatar,
    content,
    imageUrl: imgCheck.value,
    read: false,
    createdAt: new Date().toISOString(),
  };
  const ref = await addDoc(collection(firestore, "messages"), msg);
  return { message: { id: ref.id, ...msg } };
}

async function listNotifications() {
  const { uid } = await requireUser();
  const snap = await getDocs(query(collection(firestore, "notifications"), where("userId", "==", uid)));
  const notifications = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as { type: string; content: string; link: string; read: boolean; createdAt: string }) }))
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
  return { notifications };
}

async function markAllNotificationsRead() {
  const { uid } = await requireUser();
  const snap = await getDocs(
    query(collection(firestore, "notifications"), where("userId", "==", uid), where("read", "==", false))
  );
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { read: true })));
  return { ok: true };
}

// ── Routeur Firebase unifié + micro-cache SWR ultra-rapide ────
const READ_CACHE_TTL_MS = 10_000;
const apiReadCache = new Map<string, { data: unknown; ts: number }>();
const inFlightReads = new Map<string, Promise<unknown>>();
let lastCacheUid: string | null = null;

export function invalidateApiReadCache(): void {
  apiReadCache.clear();
  inFlightReads.clear();
}

export function peekApiReadCache<T = unknown>(rawPath: string): T | null {
  const uid = auth.currentUser?.uid ?? null;
  if (!uid || (lastCacheUid && lastCacheUid !== uid)) return null;
  const entry = apiReadCache.get(`${uid}::${rawPath}`);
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
      const cacheKey = `${uid}::${rawPath}`;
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
      if (method === "POST") return await markAllNotificationsRead();
    }
    if (pathname === "/api/report" && method === "POST") {
      return await createReport(body);
    }

    throw new Error(`Endpoint non supporté : ${pathname}`);
  };

  const uid = auth.currentUser?.uid ?? null;
  if (method === "GET" && uid && pathname !== "/api/messages" && !pathname.startsWith("/api/artisans/")) {
    const cacheKey = `${uid}::${rawPath}`;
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
