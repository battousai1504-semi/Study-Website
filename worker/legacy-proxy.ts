// Compatibility address for existing bookmarks, host-only sessions and device
// drafts. Keep requests on the old origin working while new links use StudyFlow.
const legacyProxy = {
  async fetch(request: Request): Promise<Response> {
    const source = new URL(request.url);
    const target = new URL("https://studyflow.battousai1504.workers.dev");
    target.pathname = source.pathname;
    target.search = source.search;
    const headers = new Headers(request.headers);
    headers.delete("host");
    const init: RequestInit & { duplex: "half" } = {
      method: request.method, headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "manual",
      duplex: "half",
    };
    const upstream = await fetch(new Request(target, init));
    const response = new Response(upstream.body, upstream);
    response.headers.set("X-StudyFlow-Legacy", "1");
    return response;
  },
};

export default legacyProxy;
