import { NextResponse } from "next/server";
import { normalizeNotionId, notionFetch } from "@/utils/notion";

function extractMediaUrl(resource, kind) {
  if (!resource) return null;

  if (kind === "page-icon") {
    if (resource.icon?.type === "file") return resource.icon.file.url;
    if (resource.icon?.type === "external") return resource.icon.external.url;
    return null;
  }

  if (kind === "page-cover") {
    if (resource.cover?.type === "file") return resource.cover.file.url;
    if (resource.cover?.type === "external") return resource.cover.external.url;
    return null;
  }

  if (kind === "callout-icon") {
    const icon = resource.callout?.icon;
    if (icon?.type === "file") return icon.file.url;
    if (icon?.type === "external") return icon.external.url;
    return null;
  }

  const blockType = resource.type;
  const payload = resource[blockType];
  if (!payload) return null;
  if (payload.type === "file") return payload.file?.url || null;
  if (payload.type === "external") return payload.external?.url || null;
  return null;
}

export async function GET(request, context) {
  const params = await context.params;
  const id = normalizeNotionId(params?.id);
  if (!id) {
    return NextResponse.json({ error: "Invalid Notion ID" }, { status: 400 });
  }

  const kind = request.nextUrl.searchParams.get("kind") || "block";

  try {
    const endpoint =
      kind === "page-icon" || kind === "page-cover"
        ? `/pages/${id}`
        : `/blocks/${id}`;

    // Notion signed S3 URLs stay valid for 60 minutes; cache lookup for 25 minutes
    // to stay well under Notion's 3 req/s rate limit while never serving expired URLs.
    const resource = await notionFetch(endpoint, {
      revalidate: 1500,
      tags: ["notion", `notion-media-${id}`],
    });
    const mediaUrl = extractMediaUrl(resource, kind);

    if (!mediaUrl) {
      return NextResponse.json({ error: "Media not found" }, { status: 404 });
    }

    // Redirect directly to Notion's signed S3/CloudFront URL instead of buffering
    // multi-MB images through Netlify Functions (avoids 10s timeouts and 6MB limits).
    const response = NextResponse.redirect(mediaUrl, 307);
    response.headers.set(
      "Cache-Control",
      "public, max-age=1500, s-maxage=1500, stale-while-revalidate=300"
    );
    return response;
  } catch (error) {
    const status = error?.status === 404 ? 404 : 500;
    return NextResponse.json(
      { error: "Unable to load Notion media" },
      { status }
    );
  }
}
