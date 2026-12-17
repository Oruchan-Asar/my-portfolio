import { NextResponse } from "next/server";
import sharp from "sharp";
import { normalizeNotionId, notionFetch } from "@/utils/notion";

const OPTIMIZABLE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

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

    // Always fetch fresh metadata so we get an unexpired signed S3 URL
    const resource = await notionFetch(endpoint, { cache: "no-store" });
    const mediaUrl = extractMediaUrl(resource, kind);

    if (!mediaUrl) {
      return NextResponse.json({ error: "Media not found" }, { status: 404 });
    }

    const upstream = await fetch(mediaUrl, { cache: "no-store" });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Failed to fetch upstream media" },
        { status: 502 }
      );
    }

    const rawContentType =
      (upstream.headers.get("content-type") || "application/octet-stream")
        .split(";")[0]
        .trim()
        .toLowerCase();

    const cacheControl =
      "public, max-age=1800, s-maxage=1800, stale-while-revalidate=600";

    // Optimize raster images with sharp (significantly reduces multi-MB Notion PNGs)
    if (OPTIMIZABLE_TYPES.has(rawContentType)) {
      try {
        const inputBuffer = Buffer.from(await upstream.arrayBuffer());
        const accept = request.headers.get("accept") || "";
        const maxWidth = kind === "page-icon" || kind === "callout-icon" ? 128 : 1600;

        let pipeline = sharp(inputBuffer, { failOn: "none" }).resize({
          width: maxWidth,
          withoutEnlargement: true,
        });

        let outputType = rawContentType;
        if (accept.includes("image/webp")) {
          pipeline = pipeline.webp({ quality: 82, effort: 4 });
          outputType = "image/webp";
        } else if (rawContentType === "image/png") {
          pipeline = pipeline.png({ compressionLevel: 9, palette: true });
        } else if (rawContentType === "image/jpeg" || rawContentType === "image/jpg") {
          pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
          outputType = "image/jpeg";
        }

        const optimizedBuffer = await pipeline.toBuffer();

        return new NextResponse(optimizedBuffer, {
          status: 200,
          headers: {
            "Content-Type": outputType,
            "Cache-Control": cacheControl,
            Vary: "Accept",
          },
        });
      } catch {
        // If sharp fails on an unusual image format, fall through to raw stream
      }
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": rawContentType,
        "Cache-Control": cacheControl,
      },
    });
  } catch (error) {
    const status = error?.status === 404 ? 404 : 500;
    return NextResponse.json(
      { error: "Unable to load Notion media" },
      { status }
    );
  }
}
