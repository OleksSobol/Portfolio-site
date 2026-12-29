import { onRequestPost as handleContact } from "../functions/api/contact.ts";

interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  SEND_EMAIL?: {
    send(message: {
      to: string | string[];
      from: string | { email: string; name?: string };
      replyTo?: string | { email: string; name?: string };
      subject: string;
      text: string;
    }): Promise<{ messageId?: string } | void>;
  };
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/contact" && request.method === "POST") {
      return handleContact({ request, env });
    }

    if (url.pathname === "/api/contact") {
      return new Response(JSON.stringify({ error: "Method not allowed." }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
