import type { ValueHistory } from './valueHistory'
import type { PriceAlerts } from './priceAlerts'
import type { PackOpening } from './packOpenings'
import type { TierList } from './tierLists'
import type { CardPackage } from './cardPackages'
import type { CollectionDetails } from './copyDetails'
import type { CollectionBatch } from './collectionBatches'
import type { CollectionGoal } from './goals'

export type GameId = 'pokemon' | 'onepiece' | 'riftbound' | 'mtg' | 'yugioh'

/** A card normalized into a common shape, regardless of source game/API. */
export interface Card {
  /** Globally unique id: `${gameId}:${sourceId}` */
  id: string
  gameId: GameId
  /** The id used by the source API/game to identify this exact printing. */
  sourceId: string
  name: string
  imageUrl: string | null
  imageUrlSmall: string | null
  /** Real aspect orientation of the card image — most cards are portrait, but some (e.g. Riftbound Battlefields) are landscape. */
  orientation: 'portrait' | 'landscape'
  setId: string
  setName: string
  /** Short human-facing set code used in decklist exports (e.g. "SVI", "OP-01", "UNL"). */
  setCode: string
  /** Collector number within the set, as printed (string to allow things like "SP-01"). */
  number: string
  rarity: string | null
  /** e.g. Pokemon/Trainer/Energy, Leader/Character/Event/Stage, Unit/Spell/Gear/Legend/Battlefield */
  category: string
  /** Secondary tag, e.g. Riftbound "Champion" supertype, Pokemon subtypes joined. */
  subtypes: string[]
  /** The card's own colors/domains. Empty for colorless/neutral cards. */
  colors: string[]
  /**
   * Color identity, for games where it differs from `colors` (Magic: a land's
   * mana abilities, or a hybrid symbol in rules text, count toward identity but
   * not toward the card's color). Deck color-locking and the browser's color
   * filter use this when present, else `colors`.
   */
  colorIdentity?: string[]
  cost: string | null
  /** Riftbound units' Might (combat strength and toughness), when the card data has it. */
  might?: number
  /** Riftbound: how much Power of the card's domain it costs on top of its Energy. */
  powerCost?: number
  text: string | null
  /**
   * When this printing (or, for Yu-Gi-Oh, the card) was first released, as "YYYY-MM-DD". Used by the
   * card browser's Newest/Oldest sorts. Missing for One Piece, whose card source has no dates, and
   * for card data synced before the field existed.
   */
  released?: string
  /**
   * When the card's set came out ("YYYY-MM-DD"), for games where `released` isn't already that: Yu-Gi-Oh
   * (YGOPRODeck's set list) and One Piece (TCGplayer's, prices/onepiece-sets.json). Orders set lists (setOrder.ts).
   */
  setReleased?: string
  legality: Record<string, CardLegalityStatus> | null
  /**
   * Market price in USD, when the source API provides one (One Piece and
   * Pokémon do; Riftbound doesn't). Optional because card caches synced
   * before prices were added don't have the field until the next sync.
   */
  price?: number | null
  /** Market price of a foil copy in USD, where the source tells foils apart (Scryfall's usd_foil, TCGplayer's Foil / Holofoil rows); see copyDetails.ts. */
  foilPrice?: number | null
  /** Riftbound: TCGplayer's product id, which daily price updates are matched by (see priceRefresh.ts). */
  tcgplayerId?: string
  /**
   * Ids this card had in older card data, for cards whose source listed them twice and now keeps one
   * (Riftbound: riftcodex's early Vendetta entries). cardIdRepair.ts points saved references at this card.
   */
  formerIds?: string[]
  /**
   * Alternate "flavor" names this card has also been printed under — Secret Lair drops and
   * Universes Beyond crossovers often reprint an existing card with a different name (e.g.
   * Dovin's Veto as "Shadowbringers"). Magic-only currently; lets a search for the flavor name
   * still find the card without the app carrying every individual printing as its own entry.
   */
  flavorNames?: string[]
  /**
   * Other official artworks YGOPRODeck lists for this card (Yu-Gi-Oh-only currently). Every
   * printing of a card shares one `imageUrl` because the source API doesn't say which set/rarity
   * uses which artwork (see yugioh.ts's normalizeCard doc comment) - this is purely "these other
   * arts exist for this card," shown for browsing, not a claim about which printing has which art.
   */
  altImageUrlsSmall?: string[]
  /** Set when a chosen artwork (artChoice.ts) replaced imageUrl: the artwork id it showed by default. */
  defaultArtId?: string
}

/** 'restricted' = one copy (Vintage's restricted list, Yu-Gi-Oh!'s Limited); 'semi-restricted' = two copies (Yu-Gi-Oh!'s Semi-Limited). */
export type CardLegalityStatus = 'legal' | 'banned' | 'restricted' | 'semi-restricted'

export interface DeckZoneRule {
  id: string
  label: string
  /** Card must satisfy this to be placed in this zone. */
  match: (card: Card) => boolean
  exactCount?: number
  minCount?: number
  maxCount?: number
  /** If set, the zone's total count must equal one of these values (e.g. Riftbound sideboard: 0 or 10). */
  allowedCounts?: number[]
  /** Overrides the deck-wide max-copies-per-card rule for this zone. */
  maxCopiesPerCard?: number
  /** Cards in this zone must have unique names (e.g. Riftbound battlefields). */
  uniqueNames?: boolean
  /**
   * Cards are never put here by a plain click in the card browser (which uses the first
   * matching zone that isn't manual) — only through a guided stage, an import header, or the
   * deck panel's "move" buttons. For zones that overlap another one, like a sideboard or a
   * Commander, where most cards that qualify belong in the main deck instead.
   */
  manualOnly?: boolean
  /** This zone is a free-text resource zone (e.g. Riftbound runes) keyed by a label, not real Card ids. */
  freeText?: { options: string[] }
}

export interface DeckRules {
  zones: DeckZoneRule[]
  /** Default max copies of a single card across the whole deck, unless a zone overrides it. Pooled by name or by sourceId — see copyLimitBy. */
  defaultMaxCopiesPerCard: number
  /**
   * What counts as "the same card" for the copy limit: different printings/art
   * of a card share one pool under 'name' (e.g. Pokémon, Riftbound — official
   * rules cap by card name regardless of set), or each get their own
   * independent limit under 'sourceId' (e.g. One Piece, where a reprint with
   * a different card number, such as ST34-003 vs OP08-066, is legally a
   * separate card for deckbuilding purposes despite sharing a name).
   * Defaults to 'name'.
   */
  copyLimitBy?: 'name' | 'sourceId'
  /** If true, all non-basic cards must share a color/domain with the deck's designated identity card(s). */
  colorLocked: boolean
  identityZoneId?: string
  /** If set, every (non-free-text) zone together must hold exactly this many cards, e.g. Commander's 100 including the commander. */
  totalCount?: number
}

export interface DeckCardEntry {
  cardId: string
  quantity: number
}

export interface DeckFreeTextEntry {
  label: string
  quantity: number
}

/** Sideboarding against one opponent: the copies to bring in from the sideboard and take out of the deck. */
export interface MatchupPlan {
  id: string
  /** Who it's against, as you name them (a Legend, a deck, "Kennen OC"). */
  opponent: string
  in: DeckCardEntry[]
  out: DeckCardEntry[]
  note?: string
}

export interface Deck {
  id: string
  gameId: GameId
  name: string
  formatId: string
  /** The card picked to stand for this deck in the deck list; when unset (or no longer in the deck) a default is chosen — see deckIcon.ts. */
  iconCardId?: string
  /** A locked deck can't be changed (cards, name, format, icon) or deleted until it's unlocked. */
  locked?: boolean
  /** Set while the deck has a share link (deckShare.ts); synced with the deck so every device knows. */
  shareToken?: string
  /** Set while the deck is listed on the Public decks page (publicDecks.ts): when it was listed. */
  publicAt?: string
  /** Your own notes on the deck (sideboard plan, mulligans, matchups). Synced, never shown on a share link. */
  notes?: string
  /** A guide for other players, in simple Markdown (markdown.ts). Synced, and shown on the share link and public page. */
  primer?: string
  /** What to side in and out against each opponent (MatchupPlans.tsx). Synced, never shown on a share link. */
  matchupPlans?: MatchupPlan[]
  /** The folder it's filed under in the deck lists (deckFolders.ts); unset = not in one. Synced with the deck. */
  folder?: string
  /** zoneId -> entries. Most zones use DeckCardEntry[]; freeText zones use DeckFreeTextEntry[]. */
  zones: Record<string, DeckCardEntry[]>
  freeTextZones: Record<string, DeckFreeTextEntry[]>
  createdAt: string
  updatedAt: string
  /** Earlier lists of this deck, oldest first (deckHistory.ts). Synced with the deck, left out of share links. */
  versions?: DeckVersion[]
  /** Your own labels on cards in this deck ("ramp", "removal"), by card name key (deckTags.ts). Synced, and shown on share links. */
  tags?: Record<string, string[]>
  /**
   * A readable digest of the deck (leader/legend name, colors, card count, format label), refreshed
   * on every save while the game's cards are loaded - see deckSummary.ts. Card ids alone mean
   * nothing outside this app, so this is what Pairings shows for a deck it imported from here.
   */
  summary?: DeckSummary
}

/** One earlier list of a deck (deckHistory.ts). */
export interface DeckVersion {
  id: string
  /** When it was saved (ISO). */
  at: string
  /** A name given by hand ("after regionals"); unset for ones saved by themselves. */
  name?: string
  formatId: string
  zones: Record<string, DeckCardEntry[]>
  freeTextZones: Record<string, DeckFreeTextEntry[]>
}

/** A deck someone shared by link, as read with deckShare.ts's fetchSharedDeck. */
export interface SharedDeck {
  token: string
  deck: Deck
  /** The owner's trading display name, if they set one. */
  ownerName: string | null
  updatedAt: string
  /** One of the app's own example decks (sampleDecks.ts) rather than someone's link. */
  example?: boolean
  /** Listed on the Public decks page (publicDecks.ts); servers before update 4 don't say. */
  public?: boolean
  likes?: number
  /** Whether you (signed in) liked it. */
  liked?: boolean
}

export interface DeckSummary {
  /** The identity card(s) by name: Riftbound's Legend, One Piece's Leader, Magic's Commander(s). */
  leader: string | null
  colors: string[]
  cardCount: number
  formatLabel: string | null
  /** Fingerprint of the card list (see deckListHash); Pairings starts a new deck version when it changes. */
  listHash?: string
}

/**
 * A named, user-organized group of owned cards - separate from the single flat `Collection` (see
 * below), which has no concept of sub-groups. Unlike a Deck, a Binder isn't tied to one game: its
 * `cards` map can hold any game's card ids side by side, since a physical binder (a trade binder,
 * an art binder) doesn't care what game a card is from.
 */
export interface Binder {
  id: string
  name: string
  /** Cards in this binder, keyed by Card.id -> copies. */
  cards: Record<string, number>
  createdAt: string
  updatedAt: string
}

export interface Format {
  id: string
  label: string
  description?: string
  /** If set, only cards whose setId is in this list are legal (undefined = all sets legal). */
  legalSetIds?: string[]
  /** If set, cards whose setId is in this list aren't legal; every other set is, new ones included. */
  illegalSetIds?: string[]
  bannedCardIds: string[]
  restrictedCardIds: string[]
  /** Pairs of card ids/names that cannot both appear in the same deck. */
  bannedPairs: [string, string][]
  /** The next rotation, as far as it's known (rotation.ts): the date, and the legal sets that leave then. Kept by hand in the ban list editor. */
  nextRotation?: { date?: string; leavingSetIds: string[] }
  /**
   * When this game's ban/rotation data was last reviewed or edited (ISO). Set
   * when saving from the in-app editor; for files that predate it, the main
   * process fills in the formats file's modified time when listing.
   */
  reviewedAt?: string
  /**
   * The published list (banLists.ts) this format was last merged with, so the next one can tell
   * your own edits from official changes. Games whose lists aren't published don't have one.
   */
  published?: import('./banLists').PublishedFormat
}

export interface LegalityIssue {
  severity: 'error' | 'warning'
  message: string
}

export interface LegalityResult {
  legal: boolean
  issues: LegalityIssue[]
}

export interface SyncProgress {
  gameId: GameId
  loaded: number
  total: number
  done: boolean
  error?: string
}

export interface CardCacheMeta {
  gameId: GameId
  count: number
  lastSynced: string | null
}

/** What a daily price refresh changed (see priceRefresh.ts). */
export interface PriceRefreshResult {
  /** When the price file used was built. */
  updatedAt: string
  /** Cards whose price changed. */
  changed: number
}

export interface WishlistEntry {
  id: string
  gameId: GameId
  cardId: string
  quantity: number
  addedAt: string
  /** The Pawmodoro checklist_tasks.id this entry was pushed as, or null if never pushed. */
  pushedTaskId: string | null
}

/** Cards you own, keyed by Card.id (one entry per printing) -> copies owned. */
export type Collection = Record<string, number>

/** How the full-screen deck view shows the deck: card images, a compact list, or the plain-text decklist. */
export type DeckViewMode = 'grid' | 'list' | 'text'

export interface AppSettings {
  lastGameId?: GameId
  lastDeckId?: string | null
  deckSort?: 'recent' | 'name' | 'custom'
  /** Deck ids in the order chosen by dragging them in the sidebar (used by the 'custom' sort). */
  deckOrder?: string[]
  /** Game ids in the order arranged in the sidebar. */
  gameOrder?: GameId[]
  /** Game ids hidden from the sidebar's game tabs (still synced/kept, just not shown). */
  hiddenGames?: GameId[]
  deckViewMode?: DeckViewMode
  /** Colour theme id (see shared/themes.ts). */
  theme?: string
  /** UI language (see shared/i18n). Unset until picked: the first launch follows the system's language. */
  language?: 'en' | 'es' | 'pt'
  /** Currency prices are shown in (shared/currency.ts). Unset: US dollars, or pesos on a Mexican-Spanish system. */
  currency?: string
  /** The last exchange rates fetched (units per US dollar), kept for offline use. */
  currencyRates?: { updatedAt: string; rates: Record<string, number> }
  /** Set once the welcome tour was finished or skipped, so it only opens by itself on a first launch. */
  tourSeen?: boolean
  /** The id of the last announcement shown on this device (shared/announcement.ts), so each one shows once. */
  announcementSeen?: string
  /** Local copy of the last trade-profile visibility pushed to the cloud (see shared/types.ts TradeProfile). */
  tradeProfile?: TradeProfile
  /** Yu-Gi-Oh artwork picked per printing (artChoice.ts printingKey -> artwork id). */
  artChoices?: Record<string, string>
  /** Each game's collection value, a point a day (valueHistory.ts). */
  valueHistory?: ValueHistory
  /** Target prices on wishlist cards, by card id (priceAlerts.ts). */
  priceAlerts?: PriceAlerts
  /** Community lists you're watching the price of, by list id (communityMeta.ts checkListWatches). */
  listWatches?: Record<string, ListWatch>
  /** Legends you asked to hear about new community lists for (off until you opt in), and the events already seen (communityMeta.ts newListsFor). */
  listAlerts?: { legends: string[]; seenEvents: string[] }
  /** Pack and box openings, every game's, newest first (packOpenings.ts). */
  packOpenings?: PackOpening[]
  /** Tier lists, every game's (tierLists.ts). This device only, and in backups. */
  tierLists?: TierList[]
  /** Card packages, every game's (cardPackages.ts). Synced one row per package. */
  cardPackages?: CardPackage[]
  /** Recent many-card collection changes, newest first, kept so each can be undone (collectionBatches.ts). This device only. */
  collectionBatches?: CollectionBatch[]
  /** Your collection goals, every game's, newest first (goals.ts). This device only, and in backups. */
  collectionGoals?: CollectionGoal[]
  /** Finish and condition of owned copies that aren't plain Near Mint, by card id (copyDetails.ts). */
  collectionDetails?: CollectionDetails
  /** Set after the first pull that included synced items (sync/items.ts firstMerge), so later pulls replace instead of merge. */
  itemsSynced?: boolean
  /** Trade matches already announced on this device (tradeAlerts.ts). */
  tradeSeen?: string[]
  /** The Yu-Gi-Oh! ban lists last applied on this device, by `yugioh:<format>` (banLists.ts). */
  banListsSeen?: Record<string, import('./banLists').BanSnapshot>
  /** Ticked "Share anonymous usage counts" (shared/usage.ts). Unset or false: nothing is counted or sent. */
  usageStats?: boolean
  /** Early access: the desktop app takes test versions as well (electron/ipc/updater.ts). */
  earlyAccess?: boolean
}

/** A community list whose cost to finish you're watching: say so once when it drops to `target` (USD) or below. */
export interface ListWatch {
  name: string
  /** Riftbound's lists; '' for the other games, whose watches keep the list's cards. */
  deckCode: string
  /** The game, when it isn't Riftbound, and the list's cards. */
  gameId?: 'onepiece' | 'pokemon'
  cards?: import('./communityLists').ListCard[]
  target: number
  /** Set once it went off, cleared when the cost climbs back above the target. */
  hit?: boolean
}

export interface PawmodoroConfig {
  url: string
  anonKey: string
  email: string
  connected: boolean
}

/** The Pairings (tournament tracker) login, which is a separate account on a separate project from Pawmodoro. */
export interface PairingsConfig {
  email: string
  connected: boolean
}

/** One event you logged with a deck in Pairings - see pairingsRecord.ts. */
export interface PairingsResult {
  event: string
  date: string
  game: string
  format: string
  store: string
  placement: string
  /** As typed in Pairings, e.g. "3-1" or "3-1-1" (wins-losses-draws). */
  record: string
  inProgress: boolean
  /** wentFirst: who went first that round, when noted in Pairings ('' when not, or from an older Pairings). */
  matches: { opponent: string; outcome: 'W' | 'L' | 'D' | ''; wentFirst: 'yes' | 'no' | '' }[]
  /** Which version of the deck (in Pairings) it was logged with; null for results from before versions. */
  deckVersion: number | null
}

/** Every Pairings result logged with the Pairings deck(s) linked to one Brewhouse deck. */
export interface PairingsDeckRecord {
  brewhouseDeckId: string
  results: PairingsResult[]
  /**
   * The card-list fingerprint (DeckSummary.listHash) Pairings last synced for this deck, and its
   * current version there. Null from a Pairings database that predates deck versions.
   */
  syncedHash: string | null
  version: number | null
  /** The deck's versions in Pairings, oldest first. Empty for a deck with one version, or from an older Pairings. */
  versions: PairingsVersion[]
}

/** One version of a deck in Pairings: `from` is the day it started ('' for the first), the note is typed by the player. */
export interface PairingsVersion {
  n: number
  from: string
  cardCount: number | null
  note: string
}

/** A deck linked in Pairings: what it last synced (see PairingsDeckRecord). */
export interface PairingsLink {
  syncedHash: string | null
  version: number | null
  versions: PairingsVersion[]
}

/** Whether your collection/wants are visible to other connected accounts, and the name shown while browsing. */
export interface TradeProfile {
  public: boolean
  displayName: string
}

/** One of your owned cards, as pushed to the cloud for other people to browse/match against. */
export interface TradeListing {
  gameId: GameId
  cardId: string
  cardName: string
  setCode: string
  quantity: number
  forTrade: boolean
}

/** One of your wishlist cards, as pushed to the cloud so others can see what you're after. */
export interface TradeWant {
  gameId: GameId
  cardId: string
  cardName: string
  quantity: number
}

/** Another connected, public account: their whole collection and want list, for the Browse page. */
export interface TraderProfile {
  userId: string
  displayName: string
  email: string
  collection: TradeListing[]
  wants: TradeWant[]
}

export interface TradeMatchCard {
  gameId: GameId
  cardName: string
  /** Copies they have for trade / copies they want, summed over printings. Absent from a cloud schema older than this field. */
  quantity?: number
}

/** Someone whose for-trade list covers something you want, or who wants something you have for trade (or both — `mutual`). */
export interface TradeMatch {
  userId: string
  displayName: string
  email: string
  theyHaveWhatIWant: TradeMatchCard[]
  iHaveWhatTheyWant: TradeMatchCard[]
  mutual: boolean
}
