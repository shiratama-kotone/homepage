const ALLOWED_ORIGINS = new Set([
  "https://homepage.shiratama-kotone.jp",
  "http://localhost:13000",
  "http://127.0.0.1:13000"
]);

const UPSTREAM = "https://api.chunisupport.net";

function corsHeaders(origin) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Accept, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

function jsonError(message, status, origin) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return new Response("Origin not allowed", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      if (!origin || !ALLOWED_ORIGINS.has(origin)) {
        return new Response(null, { status: 403 });
      }

      const requestedMethod = request.headers.get("Access-Control-Request-Method");
      if (requestedMethod && requestedMethod !== "GET") {
        return new Response(null, {
          status: 405,
          headers: corsHeaders(origin)
        });
      }

      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin)
      });
    }

    if (request.method !== "GET") {
      return jsonError("Method not allowed", 405, origin);
    }

    const match = url.pathname.match(/^\/v1\/users\/([^/]+)$/);
    if (!match) {
      return jsonError("Not found", 404, origin);
    }

    const username = decodeURIComponent(match[1]).trim();
    if (!username || username.length > 128) {
      return jsonError("Invalid username", 400, origin);
    }

    const authorization = request.headers.get("Authorization");
    if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
      return jsonError("Authorization required", 401, origin);
    }

    const upstreamUrl = UPSTREAM + "/v1/users/" + encodeURIComponent(username);

    try {
      const upstream = await fetch(upstreamUrl, {
        method: "GET",
        headers: {
          "Authorization": authorization,
          "Accept": "application/json"
        },
        redirect: "manual"
      });

      const headers = new Headers(corsHeaders(origin));
      headers.set(
        "Content-Type",
        upstream.headers.get("Content-Type") || "application/json; charset=utf-8"
      );
      headers.set("Cache-Control", "no-store");

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers
      });
    } catch {
      return jsonError("Upstream request failed", 502, origin);
    }
  }
};
