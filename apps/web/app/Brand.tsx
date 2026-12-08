// Brand mark for the active business line. Phase 1 adds the brand switcher (US-06).
const BRANDS = {
  accelpro: { logo: "/brands/accelpro/logo-mark.svg", first: "Accel", second: "Pro" },
  affiqube: { logo: "/brands/affiqube/logo-mark.svg", first: "Affi", second: "qube" },
} as const;

export default function Brand({ brand = "accelpro", sub = "Marketing Command Centre" }: { brand?: keyof typeof BRANDS; sub?: string }) {
  const b = BRANDS[brand];
  return (
    <a className="brand" href="/" aria-label="Command Centre home">
      <img src={b.logo} alt="" width={38} height={33} />
      <span className="word"><span>{b.first}<b>{b.second}</b></span><small>{sub}</small></span>
    </a>
  );
}
