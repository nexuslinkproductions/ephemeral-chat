const MARKDOWN_ROUTES = new Map([
  ["/", { mdPath: "/index.md", canonical: "https://ephemeral.nexuslink.gg/" }],
  ["/index.html", { mdPath: "/index.md", canonical: "https://ephemeral.nexuslink.gg/" }],
  ["/security", { mdPath: "/security/index.md", canonical: "https://ephemeral.nexuslink.gg/security/" }],
  ["/security/", { mdPath: "/security/index.md", canonical: "https://ephemeral.nexuslink.gg/security/" }],
  ["/security/index.html", { mdPath: "/security/index.md", canonical: "https://ephemeral.nexuslink.gg/security/" }],
  ["/burn-after-reading", { mdPath: "/burn-after-reading/index.md", canonical: "https://ephemeral.nexuslink.gg/burn-after-reading/" }],
  ["/burn-after-reading/", { mdPath: "/burn-after-reading/index.md", canonical: "https://ephemeral.nexuslink.gg/burn-after-reading/" }],
  ["/burn-after-reading/index.html", { mdPath: "/burn-after-reading/index.md", canonical: "https://ephemeral.nexuslink.gg/burn-after-reading/" }],
  ["/preview-only-vault", { mdPath: "/preview-only-vault/index.md", canonical: "https://ephemeral.nexuslink.gg/preview-only-vault/" }],
  ["/preview-only-vault/", { mdPath: "/preview-only-vault/index.md", canonical: "https://ephemeral.nexuslink.gg/preview-only-vault/" }],
  ["/preview-only-vault/index.html", { mdPath: "/preview-only-vault/index.md", canonical: "https://ephemeral.nexuslink.gg/preview-only-vault/" }]
]);

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const accept = (request.headers.get("accept") || "").toLowerCase();
  const route = MARKDOWN_ROUTES.get(url.pathname);

  const wantsMarkdown = accept.includes("text/markdown") && !!route;

  if (!wantsMarkdown) {
    const response = await next();
    const out = new Response(response.body, response);
    const ct = (out.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html") || route) {
      out.headers.delete("access-control-allow-origin");
    }
    if (route) {
      out.headers.append("Vary", "Accept");
    }
    return out;
  }

  const mdUrl = new URL(route.mdPath, url.origin);
  const mdResponse = await context.env.ASSETS.fetch(new Request(mdUrl.toString(), { method: "GET" }));
  if (!mdResponse.ok) {
    return next();
  }

  const markdown = await mdResponse.text();
  const approxTokens = Math.max(1, Math.ceil(markdown.length / 4));

  return new Response(markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Vary": "Accept",
      "Cache-Control": "public, max-age=300",
      "x-markdown-tokens": String(approxTokens),
      "X-Content-Type-Options": "nosniff",
      "Link": `<${route.canonical}>; rel="canonical"`
    }
  });
}
