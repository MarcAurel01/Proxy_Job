import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  jsonb,
  uuid,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { randomUUID } from "crypto";

export const entityTypeEnum = pgEnum("entity_type", ["particulier", "entreprise"]);

/**
 * Espaces d'activité de la plateforme. Architecture évolutive : ajouter un
 * nouvel espace = ajouter une valeur ici (ex. "prestataire pro"), sans
 * toucher au système d'authentification.
 */
export const spaceEnum = pgEnum("user_space", ["client", "artisan"]);
export const offerStatusEnum = pgEnum("offer_status", [
  "open",
  "in_progress",
  "pending_validation",
  "disputed",
  "completed",
  "cancelled",
]);
export const proposalStatusEnum = pgEnum("proposal_status", ["pending", "accepted", "declined"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  proxyjobId: text("proxyjob_id").notNull().unique(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default("member"),
  bio: text("bio").default(""),
  avatar: text("avatar").default(""),
  city: text("city").default(""),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  currency: text("currency").notNull().default("XOF"),
  emailVerified: boolean("email_verified").notNull().default(false),
  phoneVerified: boolean("phone_verified").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Espaces activés pour un utilisateur. Un utilisateur = une seule identité,
 * mais plusieurs espaces peuvent être activés indépendamment (ex. Client puis
 * Artisan). C'est cette table qui pilote la navigation et le sélecteur.
 */
export const userSpaces = pgTable(
  "user_spaces",
  {
    id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    space: spaceEnum("space").notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_space_unique").on(t.userId, t.space)]
);

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true })
    .notNull()
    .$defaultFn(() => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const artisanProfiles = pgTable("artisan_profiles", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  activity: text("activity").notNull().default("Bricolage"),
  entityType: entityTypeEnum("entity_type").notNull().default("particulier"),
  companyName: text("company_name").default(""),
  description: text("description").default(""),
  skills: jsonb("skills")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  availability: jsonb("availability")
    .$type<{ days: string[]; hours: string }>()
    .notNull()
    .default(sql`'{"days":[],"hours":"9h - 18h"}'::jsonb`),
  views: integer("views").notNull().default(0),
  completedJobs: integer("completed_jobs").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const portfolioItems = pgTable("portfolio_items", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  artisanId: uuid("artisan_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("before_after"),
  beforeUrl: text("before_url").default(""),
  afterUrl: text("after_url").default(""),
  galleryUrls: jsonb("gallery_urls")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  description: text("description").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const offers = pgTable("offers", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  clientId: uuid("client_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  budget: integer("budget"),
  urgent: boolean("urgent").notNull().default(false),
  status: offerStatusEnum("status").notNull().default("open"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  imageUrl: text("image_url").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
    offerId: uuid("offer_id").notNull().references(() => offers.id, { onDelete: "cascade" }),
    artisanId: uuid("artisan_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    message: text("message").default(""),
    price: integer("price"),
    status: proposalStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("proposals_offer_artisan_unique").on(t.offerId, t.artisanId)]
);

export const favorites = pgTable(
  "favorites",
  {
    id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    artisanId: uuid("artisan_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("favorites_unique").on(t.userId, t.artisanId)]
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
    clientId: uuid("client_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    artisanId: uuid("artisan_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id").references(() => offers.id, { onDelete: "set null" }),
    rating: integer("rating").notNull(),
    comment: text("comment").default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reviews_offer_client_unique").on(t.offerId, t.clientId)]
);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  senderId: uuid("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: uuid("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  imageUrl: text("image_url").default(""),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  content: text("content").notNull(),
  link: text("link").default(""),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  reporterId: uuid("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reportedId: uuid("reported_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reporterProxyjobId: text("reporter_proxyjob_id").notNull().default(""),
  reportedProxyjobId: text("reported_proxyjob_id").notNull().default(""),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Codes de vérification OTP (email / téléphone). Code temporaire, expiration,
 * usage unique et compteur de tentatives anti-force-brute.
 */
export const verificationCodes = pgTable("verification_codes", {
  id: uuid("id").primaryKey().$defaultFn(() => randomUUID()),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // "email" | "phone"
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  used: boolean("used").notNull().default(false),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type ArtisanProfile = typeof artisanProfiles.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
