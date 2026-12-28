import Link from "next/link";
export default function LoginError() {
  return (
    <main className="m-auto p-8">
      <h1>That link is unavailable or expired.</h1>
      <Link href="/login">Request another link</Link>
    </main>
  );
}
