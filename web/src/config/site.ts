/**
 * Every setting for the Lockbox site lives here. Until the contract addresses are set, the site shows its pre-launch
 * state (everything can be looked at; locking opens at launch).
 */

export const SITE = {
  brand: {
    name: "Lockbox",
    ticker: "LOCK",
    tagline: "Lock tokens and Uniswap v4 liquidity on Elysium, or vest them over time. Anyone can check any token's locks.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    tokenLocker: "0x1Eff91D7acaAE53dBbe90f54F62024228B8aa8D7" as `0x${string}` | "",
    positionLocker: "0x2197075be225210f78786B3fc07Ad7ce6661DEa1" as `0x${string}` | "",
    feeVault: "0xD9AE99Ee30059818944EA909d36Ddaf6023Fdd17" as `0x${string}` | "",
    /** Uniswap v4 PositionManager (the LP position NFTs). */
    positionManager: "0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518" as `0x${string}`,
    /** The $LOCK token, once launched on Montra. */
    token: "0x83e771dd0fea428083bfb316fcf3102d7a1a3dfd" as `0x${string}` | "",
  },

  /** How many of the latest locks the home page shows. */
  recentCount: 12,
  /** Quick picks for an unlock date, in days. */
  presets: [30, 90, 180, 365, 730],

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://lockbox.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once both lockers are set. */
export const IS_LIVE = Boolean(SITE.addresses.tokenLocker && SITE.addresses.positionLocker);
