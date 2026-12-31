async function smtp() {
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!pass || pass === "disabled") return false;
  const { createTransport } = await import("brainworks-smtp");
  const transport = createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: "brainworks.system@gmail.com", pass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 7000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    return await transport.verify();
  } finally {
    transport.close();
  }
}

async function redis() {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (!token || !url || !/^https:\/\/[a-z0-9-]+\.upstash\.io$/.test(url)) return false;
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(["PING"]),
    signal: AbortSignal.timeout(5000),
  });
  return response.ok && (await response.json()).result === "PONG";
}

let expires = 0;
let pending: Promise<boolean[]> | undefined;
export function stagingChecks() {
  if (!pending || Date.now() >= expires) {
    expires = Date.now() + 300000;
    pending = Promise.all([smtp().catch(() => false), redis().catch(() => false)]);
  }
  return pending;
}
