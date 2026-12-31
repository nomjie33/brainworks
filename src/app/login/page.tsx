import { signIn } from "@/server/services/auth";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { prepareLogin, testRole } from "@/server/services/login-drill";
export default function Login() {
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-blue-200 to-slate-50 p-5 text-slate-900">
      <form
        className="w-full max-w-md space-y-6 rounded-xl bg-white p-8 shadow-xl"
        action={async (form) => {
          "use server";
          const email = z.email().max(254).safeParse(form.get("email"));
          if (email.success && testRole(email.data)) {
            await prepareLogin();
            try {
              await signIn("resend", { email: email.data, redirectTo: "/staff" });
            } catch (e) {
              if (!(e instanceof AuthError)) throw e;
            }
          }
          redirect("/login/sent");
        }}
      >
        <div className="text-center">
          <i className="inline-block bg-[#194f81] px-3 font-serif text-5xl font-bold text-white">
            B
          </i>
          <h1 className="mt-4 text-3xl">Staff sign in</h1>
        </div>
        <label className="block">
          Synthetic staff address
          <input
            type="email"
            required
            name="email"
            autoComplete="email"
            className="mt-2 block w-full rounded-lg border p-3"
          />
        </label>
        <button className="w-full rounded-full bg-[#194f81] p-3 text-white">
          Email me a sign-in link
        </button>
      </form>
    </main>
  );
}
