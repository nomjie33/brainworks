import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { after } from "next/server";
import { headers } from "next/headers";
import { staffAdapter, staffByEmail, allowLogin } from "@/server/repositories/auth.repository";
import { getEnv } from "@/lib/env";
import { allowRecipient, mailSubject } from "./preview-mail";
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: staffAdapter,
  session: { strategy: "database", maxAge: 8 * 3600, updateAge: 8 * 3600 },
  pages: { signIn: "/login", verifyRequest: "/login/sent", error: "/login/error" },
  logger: {
    error() {
      console.error("Staff authentication failed");
    },
    warn() {},
    debug() {},
  },
  providers: [
    Resend({
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.EMAIL_FROM,
      maxAge: 900,
      async sendVerificationRequest({ identifier, url }) {
        after(async () => {
          try {
            const { AUTH_URL: origin, RESEND_API_KEY: key, EMAIL_FROM: from } = process.env;
            if (
              !origin ||
              new URL(url).origin !== new URL(origin).origin ||
              !key ||
              !from ||
              !allowRecipient(identifier) ||
              process.env.ENABLE_STAFF_EMAIL !== "true"
            )
              return;
            if (!(await staffByEmail(identifier))) return;
            const response = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
              body: JSON.stringify({
                from,
                to: identifier,
                subject: mailSubject("Brainworks staff sign-in"),
                text:
                  "Use this link within 15 minutes to sign in to Brainworks. If you did not request it, ignore this email.\n\n" +
                  url,
              }),
              signal: AbortSignal.timeout(5000),
            });
            if (!response.ok) throw Error();
          } catch {
            console.error("Staff email delivery failed");
          }
        });
      },
    }),
  ],
  callbacks: {
    async signIn({ email, user }) {
      if (!user.email) return false;
      if (email?.verificationRequest) {
        const ip = process.env.VERCEL
          ? ((await headers()).get("x-vercel-forwarded-for")?.split(",")[0] ?? "unknown")
          : "local";
        if (!(await allowLogin(ip, user.email))) return "/login/sent";
        return true;
      }
      const staff = await staffByEmail(user.email);
      if (!staff) return false;
      return staff.role === "ADMIN" ? getEnv().FLAG_ADMIN_PORTAL : getEnv().FLAG_TUTOR_PORTAL;
    },
    session({ session, user }) {
      return {
        expires: session.expires,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
        },
      };
    },
  },
});
