import { afterEach, expect, it, vi } from "vitest";
import { clientAddress } from "@/server/services/client-address";
import { allowRecipient } from "@/server/services/preview-mail";

afterEach(() => vi.unstubAllEnvs());
it("detects the Netlify function runtime without build variables and blocks live mail", () => {
  vi.stubEnv("NETLIFY", undefined);
  vi.stubEnv("SITE_ID", "test-site");
  vi.stubEnv("CONTEXT", undefined);
  vi.stubEnv("PREVIEW_TEST_INBOX", "");
  expect(clientAddress(new Headers({ "x-nf-client-connection-ip": "192.0.2.9" }))).toBe(
    "192.0.2.9",
  );
  expect(allowRecipient("family@example.invalid")).toBe(false);
});
it("separates Netlify visitors and ignores generic forwarding headers", () => {
  vi.stubEnv("NETLIFY", "true");
  for (const ip of ["192.0.2.1", "192.0.2.2", "2001:db8::1"]) {
    expect(
      clientAddress(
        new Headers({ "x-nf-client-connection-ip": ip, "x-forwarded-for": "198.51.100.1" }),
      ),
    ).toBe(ip);
  }
  expect(() => clientAddress(new Headers())).toThrow();
  expect(() => clientAddress(new Headers({ "x-nf-client-connection-ip": "invalid" }))).toThrow();
});
it("preserves Vercel and local behavior independently of Netlify headers", () => {
  vi.stubEnv("NETLIFY", undefined);
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SITE_ID", undefined);
  const headers = new Headers({
    "x-vercel-forwarded-for": "192.0.2.2, 192.0.2.3",
    "x-nf-client-connection-ip": "192.0.2.1",
  });
  expect(clientAddress(headers)).toBe("192.0.2.2");
  vi.stubEnv("VERCEL", undefined);
  expect(clientAddress(headers)).toBe("local");
});
