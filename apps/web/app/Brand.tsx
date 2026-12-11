// Brand mark. The Command Centre itself is Vividha's core platform; business-unit logos appear inside pages.
const BRANDS = {
  vividha: { logo: null, first: "Vivi", second: "dha" },
  accelpro: { logo: "/brands/accelpro/logo-mark.svg", first: "Accel", second: "Pro" },
  affiqube: { logo: "/brands/affiqube/logo-mark.svg", first: "Affi", second: "qube" },
} as const;

export default function Brand({ brand = "vividha", sub = "Command Centre" }: { brand?: keyof typeof BRANDS; sub?: string }) {
  const b = BRANDS[brand];
  return (
    <a className="brand" href="/" aria-label="Command Centre home">
      {b.logo ? <img src={b.logo} alt="" width={38} height={33} /> : <span className="brand-v" aria-hidden>V</span>}
      <span className="word"><span>{b.first}<b>{b.second}</b></span><small>{sub}</small></span>
    </a>
  );
}
