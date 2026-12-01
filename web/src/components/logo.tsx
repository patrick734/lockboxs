import { SITE } from "@/config/site";

/** The Lockbox mark: a padlock, green with a violet keyhole. Drawn on a 64 grid. */
export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={glow ? { filter: "drop-shadow(0 0 10px rgba(143,227,136,0.45))" } : undefined}
    >
      <path d="M22 28v-8a10 10 0 0 1 20 0v8" stroke="#8FE388" strokeWidth={4} strokeLinecap="round" />
      <rect x="13" y="28" width="38" height="28" rx="5" stroke="#8FE388" strokeWidth={4} />
      <circle cx="32" cy="40" r="4" fill="#B9A3FF" />
      <rect x="30" y="42" width="4" height="7" rx="1.5" fill="#B9A3FF" />
    </svg>
  );
}

/** The brand name as a logo: "Lock" + "box" in green. */
export function Wordmark({ className = "" }: { className?: string }) {
  const name = SITE.brand.name;
  return (
    <span className={`font-semibold tracking-tight ${className}`}>
      {name.slice(0, 4)}
      <span className="text-gold">{name.slice(4)}</span>
    </span>
  );
}
