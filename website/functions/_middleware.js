export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const accept = (request.headers.get("accept") || "").toLowerCase();

  const wantsMarkdown =
    accept.includes("text/markdown") &&
    (url.pathname === "/" || url.pathname === "/index.html");

  if (!wantsMarkdown) {
    const response = await next();
    const out = new Response(response.body, response);
    const ct = (out.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html") || url.pathname === "/" || url.pathname === "/index.html") {
      out.headers.delete("access-control-allow-origin");
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      out.headers.append("Vary", "Accept");
    }
    return out;
  }

  const mdUrl = new URL("/index.md", url.origin);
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
      "Link": '<https://ephemeral.nexuslink.gg/>; rel="canonical"'
    }
  });
}
