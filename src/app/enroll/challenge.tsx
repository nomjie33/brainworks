"use client";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
type ChallengeApi = {
  render: (el: HTMLElement, options: { sitekey: string; action: string; size: string }) => string;
  remove: (id: string) => void;
};
export default function Challenge() {
  const target = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    const api = (window as Window & { turnstile?: ChallengeApi }).turnstile;
    if (!ready || !target.current || !api || !sitekey) return;
    const widget = api.render(target.current, { sitekey, action: "enroll", size: "flexible" });
    return () => api.remove(widget);
  }, [ready, sitekey]);
  if (!sitekey || failed)
    return <p role="alert">Verification is unavailable. Please contact the center.</p>;
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      <div ref={target} />
    </>
  );
}
