// Liveness probe for the web container. Not under /api/v1, so it is served
// by Next.js itself rather than rewritten to the FastAPI backend.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
