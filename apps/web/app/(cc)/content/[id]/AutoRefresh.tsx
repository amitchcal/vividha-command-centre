"use client";
// Refreshes the page while a post is publishing, so the result appears without a manual reload.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), seconds * 1000); return () => clearInterval(t); }, [router, seconds]);
  return <p className="muted small">Publishing… this page refreshes every {seconds} seconds.</p>;
}
