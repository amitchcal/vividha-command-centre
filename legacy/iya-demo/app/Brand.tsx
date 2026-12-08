// Affiqube logo + wordmark, same as affiqube.vercel.app
export default function Brand({ sub = "Marketing Command Centre" }: { sub?: string }) {
  return (
    <a className="brand" href="/hub" aria-label="Affiqube hub">
      <img src="/logo-mark.svg" alt="" width={38} height={33} />
      <span className="word"><span>Affi<b>qube</b></span><small>{sub}</small></span>
    </a>
  );
}
