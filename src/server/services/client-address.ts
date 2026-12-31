import { isIP } from "node:net";

// Netlify exposes SITE_ID to functions, while NETLIFY is a build variable.
export function onNetlify() {
  return Boolean(process.env.SITE_ID) || process.env.NETLIFY === "true";
}

// Only use the address supplied by the current hosting platform.
export function clientAddress(headers: Pick<Headers, "get">) {
  const netlify = onNetlify();
  if (!netlify && !process.env.VERCEL) return "local";
  const raw = netlify
    ? headers.get("x-nf-client-connection-ip")
    : headers.get("x-vercel-forwarded-for")?.split(",")[0];
  const address = raw?.trim();
  if (!address || !isIP(address)) throw Error("Client address unavailable");
  return isIP(address) === 6 ? new URL("http://[" + address + "]").hostname.slice(1, -1) : address;
}
