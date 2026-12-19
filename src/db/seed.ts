import { db } from "@/db";
import {
  users,
  userSpaces,
  artisanProfiles,
  portfolioItems,
  offers,
  proposals,
  reviews,
  favorites,
  messages,
  notifications,
} from "@/db/schema";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { insertUserWithUniqueProxyjobId } from "@/lib/proxyjob-id.server";

const BASE = { lat: 48.8566, lng: 2.3522 };

function offset(latKm: number, lngKm: number) {
  const dLat = latKm / 111.32;
  const dLng = lngKm / (111.32 * Math.cos((BASE.lat * Math.PI) / 180));
  return { lat: BASE.lat + dLat, lng: BASE.lng + dLng };
}

const IMG = {
  kitchen: "https://images.pexels.com/photos/36035073/pexels-photo-36035073.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  renov: "https://images.pexels.com/photos/36035072/pexels-photo-36035072.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  painting: "https://images.pexels.com/photos/6474133/pexels-photo-6474133.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  coupleBw: "https://images.pexels.com/photos/6474477/pexels-photo-6474477.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  couple: "https://images.pexels.com/photos/6474482/pexels-photo-6474482.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  basement: "https://images.pexels.com/photos/35539075/pexels-photo-35539075.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  plans: "https://images.pexels.com/photos/6568691/pexels-photo-6568691.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  beams: "https://images.pexels.com/photos/4756489/pexels-photo-4756489.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
};

export async function ensureSeed(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    throw new Error("ensureSeed est strictement interdit en production.");
  }
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length > 0) return;

  const hash = await bcrypt.hash("demo123", 10);

  const mkUser = async (data: {
    name: string;
    email: string;
    spaces: ("client" | "artisan")[];
    phone: string;
    city: string;
    bio?: string;
    lat?: number;
    lng?: number;
  }) => {
    const u = await insertUserWithUniqueProxyjobId({
      name: data.name,
      email: data.email,
      phone: data.phone,
      passwordHash: hash,
      city: data.city,
      bio: data.bio ?? "",
      lat: data.lat,
      lng: data.lng,
      emailVerified: true,
      phoneVerified: true,
    });
    for (const s of data.spaces) {
      await db.insert(userSpaces).values({ userId: u.id, space: s });
    }
    return u;
  };

  const jean = await mkUser({
    name: "Jean Martin",
    email: "artisan@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 01",
    city: "Paris 11e",
    bio: "Plombier-chauffagiste depuis 15 ans, interventions rapides et garanties.",
    ...offset(1.2, 0.8),
  });
  const sophie = await mkUser({
    name: "Sophie Bernard",
    email: "sophie@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 02",
    city: "Paris 15e",
    bio: "Électricienne indépendante, spécialiste de la mise aux normes.",
    ...offset(-2.5, 1.5),
  });
  const karim = await mkUser({
    name: "Karim Haddad",
    email: "karim@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 03",
    city: "Paris 19e",
    bio: "Tout travaux de bricolage : montage, réparation, petit dépannage.",
    ...offset(4.0, 2.0),
  });
  const claire = await mkUser({
    name: "Claire Dubois",
    email: "claire@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 04",
    city: "Boulogne-Billancourt",
    bio: "Peintre en bâtiment, finitions soignées, chantiers propres.",
    ...offset(-3.0, -4.0),
  });
  const marc = await mkUser({
    name: "Marc Lefèvre",
    email: "marc@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 05",
    city: "Montreuil",
    bio: "Jardinier paysagiste, entretien de jardins et espaces verts.",
    ...offset(8.0, 3.0),
  });
  const amina = await mkUser({
    name: "Amina Benali",
    email: "amina@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 06",
    city: "Paris 18e",
    bio: "Couturière experte, retouches et créations sur-mesure.",
    ...offset(-6.0, 2.0),
  });
  const thomas = await mkUser({
    name: "Thomas Petit",
    email: "thomas@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 07",
    city: "Vincennes",
    bio: "Menuisier, fabrication de meubles et pose de parquet.",
    ...offset(12.0, 5.0),
  });
  const lucie = await mkUser({
    name: "Lucie Moreau",
    email: "lucie@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 08",
    city: "Levallois-Perret",
    bio: "Ménage et repassage à domicile, très bonnes références.",
    ...offset(5.0, -6.0),
  });
  const david = await mkUser({
    name: "David Fontaine",
    email: "david@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 09",
    city: "Créteil",
    bio: "Informaticien, dépannage PC/Mac, installation et sécurité.",
    ...offset(20.0, 8.0),
  });
  const nadia = await mkUser({
    name: "Nadia Rousseau",
    email: "nadia@proxijob.fr",
    spaces: ["artisan"],
    phone: "06 12 34 56 10",
    city: "Saint-Denis",
    bio: "Société de déménagement, équipe réactive et soigneuse.",
    ...offset(-15.0, 10.0),
  });

  const marie = await mkUser({
    name: "Marie Dupont",
    email: "client@proxijob.fr",
    spaces: ["client"],
    phone: "06 98 76 54 32",
    city: "Paris 11e",
    bio: "Propriétaire d'un appartement à Paris.",
    lat: BASE.lat,
    lng: BASE.lng,
  });
  const paul = await mkUser({
    name: "Paul Bernard",
    email: "paul@proxijob.fr",
    spaces: ["client", "artisan"],
    phone: "06 22 33 44 55",
    city: "Paris 20e",
    bio: "Couturier indépendant — et client de ProxiJob quand j'ai besoin d'un électricien !",
    ...offset(-1.0, 1.2),
  });

  const mkProfile = async (u: typeof jean, data: {
    activity: string;
    entityType?: "particulier" | "entreprise";
    company?: string;
    description: string;
    skills: string[];
    days?: string[];
    hours?: string;
    completedJobs?: number;
  }) => {
    const [p] = await db
      .insert(artisanProfiles)
      .values({
        userId: u.id,
        activity: data.activity,
        entityType: data.entityType ?? "particulier",
        companyName: data.company ?? "",
        description: data.description,
        skills: data.skills,
        availability: { days: data.days ?? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"], hours: data.hours ?? "9h - 18h" },
        views: 20 + Math.floor(Math.random() * 200),
        completedJobs: data.completedJobs ?? 5,
      })
      .returning();
    return p;
  };

  await mkProfile(jean, { activity: "Plomberie", entityType: "entreprise", company: "Martin Plomberie", description: "Dépannage plomberie, installation sanitaire, chauffage. Intervention sous 24h en urgence.", skills: ["Dépannage", "Installation", "Chauffage", "Fuite"], completedJobs: 87 });
  await mkProfile(sophie, { activity: "Électricité", description: "Électricité générale, mise aux normes, domotique. Devis gratuit.", skills: ["Mise aux normes", "Domotique", "Prise / éclairage"], completedJobs: 64 });
  await mkProfile(karim, { activity: "Bricolage", entityType: "entreprise", company: "KH Rénovation", description: "Montage de meubles, petites réparations, perçage, pose d'étagères.", skills: ["Montage meubles", "Réparations", "Perçage"], completedJobs: 112 });
  await mkProfile(claire, { activity: "Peinture", entityType: "entreprise", company: "Dubois Peinture", description: "Peinture intérieure, papier peint, enduits. Travail soigné et propre.", skills: ["Peinture", "Papier peint", "Enduits"], completedJobs: 48 });
  await mkProfile(marc, { activity: "Jardinage", description: "Tonte, taille, élagage, entretien régulier de jardins.", skills: ["Tonte", "Taille", "Élagage"], completedJobs: 39 });
  await mkProfile(amina, { activity: "Couture", entityType: "entreprise", company: "Atelier Benali", description: "Retouches, sur-mesure, robes de mariée. Atelier à Paris 18e.", skills: ["Retouches", "Sur-mesure", "Mariée"], completedJobs: 156 });
  await mkProfile(thomas, { activity: "Menuiserie", entityType: "entreprise", company: "Petit Menuiserie", description: "Meubles sur-mesure, parquet, escaliers.", skills: ["Sur-mesure", "Parquet", "Agencement"], completedJobs: 73 });
  await mkProfile(lucie, { activity: "Ménage", description: "Ménage, repassage, grands nettoyages. Intervient à domicile.", skills: ["Ménage", "Repassage", "Vitres"], completedJobs: 210 });
  await mkProfile(david, { activity: "Informatique", description: "Dépannage PC et Mac, installation logiciels, sécurisation.", skills: ["Dépannage", "Réseau", "Sécurité"], completedJobs: 95 });
  await mkProfile(nadia, { activity: "Déménagement", entityType: "entreprise", company: "Rousseau Déménagement", description: "Déménagement complet avec emballage et montage.", skills: ["Déménagement", "Emballage", "Montage"], completedJobs: 130 });
  await mkProfile(paul, { activity: "Couture", description: "Retouches rapides et créations. Disponible le soir et le week-end.", skills: ["Retouches", "Création"], days: ["Mar", "Jeu", "Sam"], hours: "17h - 21h", completedJobs: 23 });

  const mkPortfolio = async (artisanId: string, title: string, beforeUrl: string, afterUrl: string, description: string) => {
    await db.insert(portfolioItems).values({ artisanId, title, beforeUrl, afterUrl, description });
  };
  await mkPortfolio(jean.id, "Remplacement salle de bain", IMG.renov, IMG.kitchen, "Salle de bain refaite à neuf en 4 jours.");
  await mkPortfolio(jean.id, "Rénovation cuisine", IMG.beams, IMG.kitchen, "Cuisine entièrement rénovée.");
  await mkPortfolio(claire.id, "Chambre avant/après", IMG.coupleBw, IMG.couple, "Rafraîchissement complet d'une chambre.");
  await mkPortfolio(claire.id, "Rénovation d'un salon", IMG.renov, IMG.painting, "Peinture et enduits d'un salon haussmannien.");
  await mkPortfolio(thomas.id, "Sous-sol aménagé", IMG.beams, IMG.basement, "Aménagement complet d'un sous-sol.");
  await mkPortfolio(karim.id, "Projet en cours", IMG.plans, IMG.renov, "Suivi de chantier de rénovation.");

  const mkOffer = async (clientId: string, data: {
    title: string;
    description: string;
    category: string;
    budget?: number;
    urgent?: boolean;
    status?: "open" | "in_progress" | "completed" | "cancelled";
    imageUrl?: string;
  }) => {
    const [o] = await db
      .insert(offers)
      .values({
        clientId,
        title: data.title,
        description: data.description,
        category: data.category,
        budget: data.budget,
        urgent: data.urgent ?? false,
        status: data.status ?? "open",
        lat: BASE.lat,
        lng: BASE.lng,
        imageUrl: data.imageUrl ?? "",
      })
      .returning();
    return o;
  };

  const offerFuite = await mkOffer(marie.id, {
    title: "Fuite d'eau sous l'évier",
    description: "Fuite importante sous l'évier de la cuisine, ça coule en continu. Intervention rapide souhaitée.",
    category: "Plomberie",
    budget: 150,
    urgent: true,
  });
  const offerElec = await mkOffer(marie.id, {
    title: "Installation prise électrique + détecteur",
    description: "Installer 2 prises supplémentaires dans le salon et un détecteur de fumée.",
    category: "Électricité",
    budget: 100,
  });
  const offerNormes = await mkOffer(paul.id, {
    title: "Mise aux normes tableau électrique",
    description: "Mon atelier de couture a besoin d'une mise aux normes du tableau électrique (appareils pro).",
    category: "Électricité",
    budget: 400,
    urgent: true,
  });
  const offerPeinture = await mkOffer(marie.id, {
    title: "Rafraîchissement chambre 12 m²",
    description: "Peinture d'une chambre de 12 m², murs blanc cassé.",
    category: "Peinture",
    budget: 250,
    status: "completed",
    imageUrl: IMG.couple,
  });
  const offerTonte = await mkOffer(marie.id, {
    title: "Tonte de pelouse + taille haies",
    description: "Jardin de 80 m², tonte et taille des haies. Matériel fourni.",
    category: "Jardinage",
    budget: 60,
    status: "completed",
  });

  const mkProposal = async (offerId: string, artisanId: string, message: string, price: number, status: "pending" | "accepted" | "declined" = "pending") => {
    const [p] = await db.insert(proposals).values({ offerId, artisanId, message, price, status }).returning();
    return p;
  };
  const propFuite = await mkProposal(offerFuite.id, jean.id, "Je peux intervenir dès aujourd'hui en fin de journée. Tarif : 15 000 FCFA forfait + pièces si besoin.", 15000);
  await mkProposal(offerFuite.id, karim.id, "Disponible demain matin, je regarde la fuite et je vous fais un devis.", 12000);
  const propElec = await mkProposal(offerElec.id, sophie.id, "Devis accepté : 2 prises + détecteur posés en 2h, 12 500 FCFA TTC.", 12500, "accepted");
  await mkProposal(offerNormes.id, sophie.id, "Je peux faire la mise aux normes, je m'y rends cette semaine.", 380);

  await db.update(offers).set({ status: "in_progress" }).where(eq(offers.id, offerElec.id));

  const mkReview = async (clientId: string, artisanId: string, rating: number, comment: string, offerId?: string) => {
    await db.insert(reviews).values({ clientId, artisanId, offerId, rating, comment });
  };
  await mkReview(marie.id, claire.id, 5, "Travail impeccable, chantier propre, je recommande vivement.", offerPeinture.id);
  await mkReview(marie.id, marc.id, 4, "Sérieux et ponctuel. La haie est très bien taillée.", offerTonte.id);
  await mkReview(paul.id, jean.id, 5, "Intervention rapide et efficace pour une fuite. Merci !");
  await mkReview(marie.id, sophie.id, 5, "Très professionnelle, elle m'a expliqué chaque étape.");
  await mkReview(marie.id, jean.id, 4, "Bon travail, un peu de retard mais résultat au top.");

  await db.insert(favorites).values({ userId: marie.id, artisanId: jean.id });
  await db.insert(favorites).values({ userId: marie.id, artisanId: amina.id });
  await db.insert(favorites).values({ userId: paul.id, artisanId: sophie.id });

  const mkMessage = async (senderId: string, receiverId: string, content: string, read = true) => {
    await db.insert(messages).values({ senderId, receiverId, content, read });
  };
  await mkMessage(jean.id, marie.id, "Bonjour Marie, je suis disponible ce soir pour la fuite d'eau. Vous souhaitez que je passe ?");
  await mkMessage(marie.id, jean.id, "Bonjour Jean, oui parfait ! Vers 18h30 ça vous va ?");
  await mkMessage(claire.id, marie.id, "Merci pour votre confiance pour la chambre, j'espère que le résultat vous plaît !");
  await mkMessage(sophie.id, marie.id, "Bonjour, j'ai bien noté votre demande de prises supplémentaires. Je passe jeudi matin.");
  await mkMessage(marie.id, jean.id, "Super, à ce soir !", false);

  const mkNotif = async (userId: string, type: string, content: string, link: string, read = true) => {
    await db.insert(notifications).values({ userId, type, content, link, read });
  };
  await mkNotif(marie.id, "proposal", "Jean Martin a répondu à votre demande « Fuite d'eau sous l'évier ».", "/client/offres");
  await mkNotif(marie.id, "proposal", "Karim Haddad a répondu à votre demande « Fuite d'eau sous l'évier ».", "/client/offres");
  await mkNotif(marie.id, "system", "Bienvenue sur ProxiJob ! Complétez votre profil pour de meilleures mises en relation.", "/profil", false);
  await mkNotif(jean.id, "offer", "Marie Dupont a publié une demande urgente : « Fuite d'eau sous l'évier ».", "/artisan/offres");
  await mkNotif(jean.id, "review", "Vous avez reçu un avis 4/5 de la part de Marie Dupont.", "/artisan", false);
  await mkNotif(paul.id, "offer", "Une demande « Mise aux normes tableau électrique » correspond à votre activité.", "/artisan/offres", false);

  console.log("✅ ProxiJob seed data created");
}
