import { sendLink, testRole } from "./login-drill";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { after } from "next/server";
import { headers } from "next/headers";
import { staffAdapter, staffByEmail, allowLogin } from "@/server/repositories/auth.repository";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: staffAdapter,
  trustHost: true,
  session: { strategy: "database", maxAge: 900, updateAge: 900 },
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
            if (await staffByEmail(identifier)) await sendLink(identifier, url);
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
      return staff.role === testRole(user.email);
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
