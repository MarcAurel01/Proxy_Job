import type { CurrencyCode } from "./currency";

export type Space = "client" | "artisan";

export type MeUser = {
  id: string;
  proxyjob_id: string;
  email: string;
  phone: string;
  name: string;
  bio: string | null;
  avatar: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  geoUpdatedAt?: string | null;
  geoSource?: "gps" | "city" | "unset";
  currency?: CurrencyCode;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
};

export type MeArtisan = {
  id: string;
  userId: string;
  proxyjob_id?: string;
  activity: string;
  entityType: "particulier" | "entreprise";
  companyName: string | null;
  description: string | null;
  skills: string[];
  availability: { days: string[]; hours: string };
  views: number;
  completedJobs: number;
  createdAt: string;
};

export type MeResponse = {
  user: MeUser;
  /** Espaces activés pour cet utilisateur (ex. ["client"] ou ["client","artisan"]). */
  spaces: Space[];
  artisanProfile: MeArtisan | null;
  counts: { notifications: number; messages: number; favorites: number };
  isAdmin?: boolean;
  emailVerificationRequired?: boolean;
};

export type AuthResult = {
  user: MeUser;
  token: string;
  spaces: Space[];
  isNewUser?: boolean;
  needsProfileCompletion?: boolean;
  emailVerificationRequired?: boolean;
  verificationEmailSent?: boolean;
};

export type ArtisanListItem = {
  id: string;
  proxyjob_id: string;
  name: string;
  avatar: string | null;
  activity: string;
  entityType: "particulier" | "entreprise";
  companyName: string | null;
  description: string | null;
  skills: string[];
  city: string | null;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
  rating: number;
  reviewCount: number;
  completedJobs: number;
  views: number;
  isFavorite: boolean;
  availability: { days: string[]; hours: string };
};

export type ReviewItem = {
  id: string;
  clientId: string;
  clientName: string;
  rating: number;
  comment: string | null;
  createdAt: string;
};

export type OfferStatus =
  | "open"
  | "in_progress"
  | "pending_validation"
  | "disputed"
  | "completed"
  | "cancelled"
  | "cancelled_by_admin";

export type OfferItem = {
  id: string;
  clientId: string;
  clientName: string;
  clientProxyjobId?: string;
  title: string;
  description: string;
  category: string;
  budget: number | null;
  urgent: boolean;
  status: OfferStatus;
  city?: string | null;
  lat: number | null;
  lng: number | null;
  imageUrl: string | null;
  distanceKm: number | null;
  proposalCount: number;
  acceptedArtisanId?: string | null;
  acceptedArtisanName?: string | null;
  acceptedArtisanProxyjobId?: string | null;
  acceptedPrice?: number | null;
  issueReason?: string | null;
  artisanCompletedAt?: string | null;
  validatedAt?: string | null;
  reviewed?: boolean;
  myReview?: { rating: number; comment: string | null } | null;
  myProposal?: { id: string; price: number | null; status: string } | null;
  proposals?: ProposalItem[];
  createdAt: string;
};

export type ChatMessageKind = "text" | "lifecycle" | "location" | "document";

export type ChatLocationAttachment = {
  lat: number;
  lng: number;
  label?: string;
};

export type ChatDocumentAttachment = {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  imageUrl: string | null;
  location?: ChatLocationAttachment | null;
  document?: ChatDocumentAttachment | null;
  read?: boolean;
  kind?: ChatMessageKind;
  offerId?: string | null;
  offerTitle?: string | null;
  lifecycleStatus?: OfferStatus | "reviewed" | null;
  createdAt: string;
};

export type ProposalItem = {
  id: string;
  offerId: string;
  artisanId: string;
  artisanName: string;
  artisanProxyjobId?: string;
  activity: string;
  message: string | null;
  price: number | null;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
};

export type PortfolioItemKind = "before_after" | "gallery";

export type PortfolioItem = {
  id: string;
  title: string;
  kind?: PortfolioItemKind;
  beforeUrl: string;
  afterUrl: string;
  galleryUrls?: string[];
  description: string | null;
  createdAt?: string;
};

export type Conversation = {
  otherId: string;
  otherName: string;
  otherProxyjobId?: string;
  otherAvatar: string | null;
  lastContent: string;
  lastAt: string;
  unread: number;
};
