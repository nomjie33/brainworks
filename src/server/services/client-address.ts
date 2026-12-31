import { isIP } from "node:net";

// Only use the address supplied by the current hosting platform.
export function clientAddress(headers: Pick<Headers, "get">) {
  const netlify = process.env.NETLIFY === "true";
  if (!netlify && !process.env.VERCEL) return "local";
  const raw = netlify
    ? headers.get("x-nf-client-connection-ip")
    : headers.get("x-vercel-forwarded-for")?.split(",")[0];
  const address = raw?.trim();
  if (!address || !isIP(address)) throw Error("Client address unavailable");
  return isIP(address) === 6 ? new URL("http://[" + address + "]").hostname.slice(1, -1) : address;
}
