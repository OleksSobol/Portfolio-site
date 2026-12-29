interface SendEmailBinding {
  send(message: {
    to: string | string[];
    from: string | { email: string; name?: string };
    replyTo?: string | { email: string; name?: string };
    subject: string;
    text: string;
  }): Promise<{ messageId?: string } | void>;
}

interface Env {
  SEND_EMAIL?: SendEmailBinding;
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;
}

interface ContactPayload {
  name?: string;
  email?: string;
  type?: string;
  message?: string;
  website?: string;
  turnstileToken?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXPECTED_ACTION = "contact";
const DEFAULT_HOSTNAMES = ["osobol.com", "aerial.osobol.com"];

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function verifyTurnstile(
  token: string,
  secret: string,
  ip: string | null,
  allowedHostnames: Set<string>
) {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as {
    success?: boolean;
    action?: string;
    hostname?: string;
  };
  if (!data.success) return false;
  if (data.action && data.action !== EXPECTED_ACTION) return false;
  if (data.hostname && !allowedHostnames.has(data.hostname)) return false;
  return true;
}

export async function onRequestPost(context: { request: Request; env: Env }) {
  const { request, env } = context;

  let payload: ContactPayload;
  try {
    payload = (await request.json()) as ContactPayload;
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  // Honeypot check: silently succeed for bots
  if (payload.website && payload.website.trim().length > 0) {
    return json({ success: true });
  }

  const name = (payload.name || "").trim();
  const email = (payload.email || "").trim();
  const type = (payload.type || "general").trim();
  const message = (payload.message || "").trim();
  const turnstileToken = (payload.turnstileToken || "").trim();

  if (!name || !email || !message) {
    return json({ error: "Please fill out all required fields." }, 400);
  }
  if (!EMAIL_RE.test(email)) {
    return json({ error: "Please enter a valid email address." }, 400);
  }

  const turnstileSecret = env.TURNSTILE_SECRET_KEY || env.TURNSTILE_SECRET;
  if (turnstileSecret) {
    if (!turnstileToken) {
      return json({ error: "Please complete the spam check." }, 400);
    }
    const allowedHostnames = new Set(
      (env.TURNSTILE_HOSTNAMES || "")
        .split(",")
        .map((h) => h.trim())
        .filter(Boolean)
    );
    if (allowedHostnames.size === 0) {
      for (const h of DEFAULT_HOSTNAMES) allowedHostnames.add(h);
    }
    const ok = await verifyTurnstile(
      turnstileToken,
      turnstileSecret,
      request.headers.get("CF-Connecting-IP"),
      allowedHostnames
    );
    if (!ok) {
      return json({ error: "Spam verification failed. Please try again." }, 403);
    }
  }

  const toEmail = env.CONTACT_TO_EMAIL || "olekssobol@gmail.com";
  const fromEmail = env.CONTACT_FROM_EMAIL || "contact@osobol.com";

  if (!env.SEND_EMAIL) {
    return json(
      { error: "Email sending is not configured yet. Please email contact@osobol.com directly." },
      503
    );
  }

  const text = [
    "New osobol.com contact inquiry",
    "------------------------------",
    `Name: ${name}`,
    `Email: ${email}`,
    `Topic: ${type}`,
    "",
    "Message:",
    message,
  ].join("\n");

  try {
    await env.SEND_EMAIL.send({
      to: toEmail,
      from: fromEmail,
      replyTo: email,
      subject: `Website Inquiry (${type}): ${name}`,
      text,
    });
    return json({ success: true });
  } catch (err) {
    console.error("Failed to send inquiry email:", err);
    return json(
      { error: "Unable to send your message right now. Please email contact@osobol.com." },
      500
    );
  }
}
