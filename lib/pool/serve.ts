type Report = { at: number; end?: number };

export function serveFeed(name: string, load: () => Promise<Report>, ttl: number) {
  let latest: Report | undefined;
  let pending: Promise<Report> | undefined;
  const expires = (data: Report) => Math.min(data.at + ttl, data.end ?? Infinity);
  const now = () => Math.floor(Date.now() / 1000);

  return async function GET() {
    const headers = new Headers({ "Cache-Control": "no-store" });
    try {
      if (!latest || now() >= expires(latest)) {
        pending ??= load().finally(() => { pending = undefined; });
        latest = await pending;
      }
      const remaining = expires(latest) - now();
      if (remaining > 1) headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=" + remaining);
      return Response.json(latest, { headers });
    } catch (err) {
      console.error("Walpole feed unavailable", name, err instanceof Error ? err.message : "unknown");
      return Response.json({ unavailable: name }, { status: 503, headers });
    }
  };
}
