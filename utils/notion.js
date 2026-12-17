const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";
const DEFAULT_REVALIDATE = 3600; // 1 hour ISR cache

/**
 * Extracts a canonical dashed Notion UUID from a raw ID, dashed UUID, or Notion page URL.
 */
export function normalizeNotionId(input) {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  const match = trimmed.match(
    /([0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12})/
  );
  if (!match) return null;
  const clean = match[1].replace(/-/g, "").toLowerCase();
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

export function slugify(text) {
  if (!text) return "untitled";
  const slug = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "untitled";
}

function getConfiguredRootIds() {
  const raw =
    process.env.NOTION_ROOT_PAGE_IDS || process.env.NOTION_ROOT_PAGE_ID || "";
  return raw
    .split(",")
    .map((part) => normalizeNotionId(part))
    .filter(Boolean);
}

function getExcludedSet() {
  const raw = process.env.NOTION_EXCLUDED_PAGES || "";
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const names = new Set();
  const ids = new Set();
  for (const item of items) {
    const asId = normalizeNotionId(item);
    if (asId) ids.add(asId);
    names.add(item.toLowerCase());
    names.add(slugify(item));
  }
  return { names, ids };
}

function isPageExcluded(title, id) {
  const { names, ids } = getExcludedSet();
  if (id && ids.has(normalizeNotionId(id))) return true;
  if (title) {
    if (names.has(title.toLowerCase().trim())) return true;
    if (names.has(slugify(title))) return true;
  }
  return false;
}

export function isNotionConfigured() {
  const hasToken = Boolean(process.env.NOTION_TOKEN?.trim());
  const rootIds = getConfiguredRootIds();
  const missing = [];
  if (!hasToken) missing.push("NOTION_TOKEN");
  if (rootIds.length === 0) missing.push("NOTION_ROOT_PAGE_IDS");
  return {
    configured: missing.length === 0,
    missing,
    rootIds,
  };
}

/**
 * Low-level Notion REST API fetch integrated with Next.js ISR & cache tags.
 */
export async function notionFetch(
  endpoint,
  { revalidate = DEFAULT_REVALIDATE, tags = ["notion"], cache } = {}
) {
  const token = process.env.NOTION_TOKEN?.trim();
  if (!token) {
    throw new Error("Missing NOTION_TOKEN environment variable.");
  }

  const url = `${NOTION_API_BASE}${endpoint}`;
  const fetchOptions = {
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
  };

  if (cache === "no-store") {
    fetchOptions.cache = "no-store";
  } else {
    fetchOptions.next = { revalidate, tags };
  }

  let attempt = 0;
  while (attempt < 3) {
    const res = await fetch(url, fetchOptions);
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after")) || 1;
      await new Promise((r) => setTimeout(r, Math.min(retryAfter, 5) * 1000));
      attempt += 1;
      continue;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "Unknown error");
      const err = new Error(
        `Notion API error (${res.status} ${res.statusText}) on ${endpoint}: ${text}`
      );
      err.status = res.status;
      throw err;
    }

    return res.json();
  }

  throw new Error(`Notion API rate limit exceeded on ${endpoint}`);
}

export function extractRichTextPlain(richText = []) {
  if (!Array.isArray(richText)) return "";
  return richText.map((item) => item.plain_text || "").join("");
}

export function extractPageTitle(page) {
  if (!page?.properties) return "Untitled";
  for (const prop of Object.values(page.properties)) {
    if (prop?.type === "title") {
      return extractRichTextPlain(prop.title) || "Untitled";
    }
  }
  return "Untitled";
}

export function extractPageIcon(page) {
  const icon = page?.icon;
  if (!icon) return null;
  if (icon.type === "emoji") {
    return { type: "emoji", value: icon.emoji };
  }
  if (icon.type === "external") {
    return { type: "image", value: icon.external.url };
  }
  if (icon.type === "file") {
    return {
      type: "image",
      value: `/api/notion-image/${page.id}?kind=page-icon`,
    };
  }
  if (icon.type === "custom_emoji" && icon.custom_emoji?.url) {
    return { type: "image", value: icon.custom_emoji.url };
  }
  return null;
}

export function extractPageCover(page) {
  const cover = page?.cover;
  if (!cover) return null;
  if (cover.type === "external") return cover.external.url;
  if (cover.type === "file") {
    return `/api/notion-image/${page.id}?kind=page-cover`;
  }
  return null;
}

export async function getPageMeta(pageId) {
  const normalized = normalizeNotionId(pageId);
  if (!normalized) return null;
  const page = await notionFetch(`/pages/${normalized}`, {
    tags: ["notion", `notion-page-${normalized}`],
  });
  const title = extractPageTitle(page);
  return {
    id: page.id,
    title,
    slug: slugify(title),
    icon: extractPageIcon(page),
    cover: extractPageCover(page),
    createdTime: page.created_time,
    lastEditedTime: page.last_edited_time,
    archived: Boolean(page.archived || page.in_trash),
  };
}

async function runInBatches(items, batchSize, worker) {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(slice.map(worker));
    results.push(...batchResults);
  }
  return results;
}

/**
 * Lists all direct child blocks of a page or block (handling pagination).
 */
export async function getDirectBlockChildren(blockId) {
  const normalized = normalizeNotionId(blockId);
  if (!normalized) return [];

  const blocks = [];
  let cursor = undefined;

  do {
    const query = cursor
      ? `?page_size=100&start_cursor=${encodeURIComponent(cursor)}`
      : "?page_size=100";
    const data = await notionFetch(`/blocks/${normalized}/children${query}`, {
      tags: ["notion", `notion-blocks-${normalized}`],
    });
    if (Array.isArray(data.results)) {
      blocks.push(...data.results);
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);

  return blocks;
}

/**
 * Recursively fetches a block tree for rendering a Notion page.
 * Stops before descending into `child_page` and `child_database` blocks.
 */
export async function getBlockTree(blockId, depth = 0, maxDepth = 5) {
  const blocks = await getDirectBlockChildren(blockId);
  if (depth >= maxDepth) return blocks;

  const parents = blocks.filter(
    (b) =>
      b.has_children &&
      b.type !== "child_page" &&
      b.type !== "child_database"
  );

  if (parents.length === 0) return blocks;

  const childrenList = await runInBatches(parents, 4, async (parent) => ({
    id: parent.id,
    children: await getBlockTree(parent.id, depth + 1, maxDepth),
  }));

  const childrenMap = new Map(childrenList.map((entry) => [entry.id, entry.children]));

  return blocks.map((block) => {
    if (childrenMap.has(block.id)) {
      return { ...block, children: childrenMap.get(block.id) };
    }
    return block;
  });
}

/**
 * Deduplicates slugs among sibling child pages while preserving Notion's order.
 */
function assignUniqueSlugs(pages) {
  const seen = new Map();
  return pages.map((page) => {
    const base = slugify(page.title);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    const slug = count === 0 ? base : `${base}-${count + 1}`;
    return { ...page, slug };
  });
}

/**
 * Extracts direct `child_page` entries from a block list, filtered by exclusions.
 */
function extractChildPagesFromBlocks(blocks) {
  const raw = [];
  for (const block of blocks) {
    if (block.type === "child_page") {
      const title = block.child_page?.title || "Untitled";
      if (!isPageExcluded(title, block.id)) {
        raw.push({
          id: block.id,
          title,
        });
      }
    }
  }
  return assignUniqueSlugs(raw);
}

/**
 * Resolves configured root pages into a flat list of semesters, each containing its courses.
 * Automatically handles both:
 *  - Hub root (e.g. KIT -> WS-26/27, SS-26 -> Courses -> Lectures)
 *  - Semester root (e.g. WS-26/27 -> Courses -> Lectures)
 */
export async function getSemestersAndCourses() {
  const { configured, rootIds } = isNotionConfigured();
  if (!configured) return [];

  const semesterStubs = [];

  for (const rootId of rootIds) {
    const [rootMeta, rootBlocks] = await Promise.all([
      getPageMeta(rootId),
      getDirectBlockChildren(rootId),
    ]);
    if (!rootMeta || rootMeta.archived) continue;

    const level1Pages = extractChildPagesFromBlocks(rootBlocks);
    if (level1Pages.length === 0) continue;

    // Inspect L1 children to determine whether root is a hub (KIT -> Semesters -> Courses)
    // or already a semester page (WS-26/27 -> Courses -> Lectures).
    const level1WithBlocks = await runInBatches(level1Pages, 3, async (stub) => {
      const blocks = await getDirectBlockChildren(stub.id).catch(() => []);
      return { stub, blocks, childPages: extractChildPagesFromBlocks(blocks) };
    });

    // Check a sample of L2 pages to see if they contain child_pages (lectures)
    const sampleL2 = level1WithBlocks
      .flatMap((entry) => entry.childPages)
      .slice(0, 4);

    let isHubRoot = false;
    if (sampleL2.length > 0) {
      const sampleL3 = await runInBatches(sampleL2, 3, async (l2) => {
        const blocks = await getDirectBlockChildren(l2.id).catch(() => []);
        return extractChildPagesFromBlocks(blocks).length;
      });
      isHubRoot = sampleL3.some((count) => count > 0);
    }

    if (isHubRoot) {
      for (const entry of level1WithBlocks) {
        semesterStubs.push({
          id: entry.stub.id,
          title: entry.stub.title,
          courseStubs: entry.childPages,
        });
      }
    } else {
      semesterStubs.push({
        id: rootMeta.id,
        title: rootMeta.title,
        meta: rootMeta,
        courseStubs: level1Pages,
        prefetchedCourseBlocks: new Map(
          level1WithBlocks.map((e) => [e.stub.id, e.childPages])
        ),
      });
    }
  }

  const uniqueSemesters = assignUniqueSlugs(semesterStubs);

  const semesters = await runInBatches(uniqueSemesters, 2, async (sem) => {
    const semMeta = sem.meta || (await getPageMeta(sem.id).catch(() => null));
    if (!semMeta || semMeta.archived) return null;

    const courses = await runInBatches(sem.courseStubs, 3, async (courseStub) => {
      const prefetchedLectures = sem.prefetchedCourseBlocks?.get(courseStub.id);
      const [courseMeta, lectures] = await Promise.all([
        getPageMeta(courseStub.id).catch(() => null),
        prefetchedLectures
          ? Promise.resolve(prefetchedLectures)
          : getDirectBlockChildren(courseStub.id)
              .then((blocks) => extractChildPagesFromBlocks(blocks))
              .catch(() => []),
      ]);
      if (courseMeta?.archived) return null;

      return {
        id: courseStub.id,
        title: courseMeta?.title || courseStub.title,
        slug: courseStub.slug,
        href: `/notes/${sem.slug}/${courseStub.slug}`,
        icon: courseMeta?.icon || null,
        cover: courseMeta?.cover || null,
        lastEditedTime: courseMeta?.lastEditedTime || null,
        lectureCount: lectures.length,
        previewLectures: lectures.slice(0, 3).map((l) => l.title),
      };
    });

    return {
      ...semMeta,
      slug: sem.slug,
      courses: courses.filter(Boolean),
    };
  });

  return semesters.filter(Boolean);
}

/**
 * Collects heading blocks from a block tree for Table of Contents generation.
 */
export function extractHeadings(blocks, acc = []) {
  const usedIds = new Set(acc.map((h) => h.id));

  function walk(list) {
    for (const block of list || []) {
      if (
        block.type === "heading_1" ||
        block.type === "heading_2" ||
        block.type === "heading_3" ||
        block.type === "heading_4"
      ) {
        const level = Number(block.type.split("_")[1]);
        const text = extractRichTextPlain(block[block.type]?.rich_text);
        if (text.trim()) {
          const base = slugify(text);
          let id = base;
          let i = 2;
          while (usedIds.has(id)) {
            id = `${base}-${i++}`;
          }
          usedIds.add(id);
          acc.push({
            blockId: block.id,
            id,
            level,
            text,
            richText: block[block.type]?.rich_text || [],
          });
        }
      }
      if (block.children?.length) {
        walk(block.children);
      }
    }
  }

  walk(blocks);
  return acc;
}

/**
 * Resolves a slug path under `/notes/[...slug]` to the target Notion page:
 *  - `/notes/<semester>` -> semester overview
 *  - `/notes/<semester>/<course>` -> course overview
 *  - `/notes/<semester>/<course>/<lecture>[/...]` -> lecture or nested subpage
 */
export async function resolveNoteBySlugPath(slugSegments = []) {
  const { configured } = isNotionConfigured();
  if (!configured || !Array.isArray(slugSegments) || slugSegments.length === 0) {
    return null;
  }

  const decodedSegments = slugSegments.map((s) => decodeURIComponent(s));
  const semesters = await getSemestersAndCourses();

  const firstSegment = decodedSegments[0];
  const firstAsId = normalizeNotionId(firstSegment);

  // 1. Match semester segment
  let currentSemester = semesters.find(
    (s) =>
      s.slug === firstSegment ||
      (firstAsId && normalizeNotionId(s.id) === firstAsId)
  );

  // Backwards-compatible fallback: allow `/notes/<course>` if unambiguous
  let courseStartIndex = 1;
  let currentCourse = null;

  if (!currentSemester) {
    for (const sem of semesters) {
      const found = sem.courses.find(
        (c) =>
          c.slug === firstSegment ||
          (firstAsId && normalizeNotionId(c.id) === firstAsId)
      );
      if (found) {
        currentSemester = sem;
        currentCourse = found;
        courseStartIndex = 0;
        break;
      }
    }
    if (!currentSemester) return null;
  }

  // Semester-only route: `/notes/<semester>`
  if (courseStartIndex === 1 && decodedSegments.length === 1) {
    return {
      isSemesterRoot: true,
      page: {
        id: currentSemester.id,
        title: currentSemester.title,
        slug: currentSemester.slug,
        icon: currentSemester.icon,
        cover: currentSemester.cover,
        lastEditedTime: currentSemester.lastEditedTime,
      },
      semester: currentSemester,
      isCourseRoot: false,
      currentHref: `/notes/${currentSemester.slug}`,
      breadcrumbs: [
        { title: "Notes", href: "/notes" },
        { title: currentSemester.title, href: `/notes/${currentSemester.slug}` },
      ],
      blocks: [],
      headings: [],
      childPages: currentSemester.courses,
      childPageMap: {},
      prevPage: null,
      nextPage: null,
    };
  }

  // 2. Match course segment
  if (!currentCourse) {
    const courseSeg = decodedSegments[1];
    const courseAsId = normalizeNotionId(courseSeg);
    currentCourse = currentSemester.courses.find(
      (c) =>
        c.slug === courseSeg ||
        (courseAsId && normalizeNotionId(c.id) === courseAsId)
    );
    if (!currentCourse) return null;
  }

  const courseHref = `/notes/${currentSemester.slug}/${currentCourse.slug}`;
  const breadcrumbs = [
    { title: "Notes", href: "/notes" },
    { title: currentSemester.title, href: `/notes/${currentSemester.slug}` },
    { title: currentCourse.title, href: courseHref },
  ];

  let targetId = currentCourse.id;
  let targetSlugPath = [currentSemester.slug, currentCourse.slug];
  let siblings = currentSemester.courses.map((c) => ({
    id: c.id,
    title: c.title,
    href: `/notes/${currentSemester.slug}/${c.slug}`,
  }));

  const lectureStartIndex = courseStartIndex + 1;

  // 3. Walk deeper nested pages (e.g. `/notes/ws-26-27/it-security/01-basics`)
  for (let i = lectureStartIndex; i < decodedSegments.length; i++) {
    const seg = decodedSegments[i];
    const segAsId = normalizeNotionId(seg);
    const parentBlocks = await getDirectBlockChildren(targetId);
    const childPages = extractChildPagesFromBlocks(parentBlocks);

    const matched = childPages.find(
      (child) =>
        child.slug === seg ||
        (segAsId && normalizeNotionId(child.id) === segAsId)
    );
    if (!matched) return null;

    const parentHref = `/notes/${targetSlugPath.join("/")}`;
    siblings = childPages.map((child) => ({
      id: child.id,
      title: child.title,
      href: `${parentHref}/${child.slug}`,
    }));

    targetId = matched.id;
    targetSlugPath = [...targetSlugPath, matched.slug];
    breadcrumbs.push({
      title: matched.title,
      href: `/notes/${targetSlugPath.join("/")}`,
    });
  }

  const [page, blocks] = await Promise.all([
    getPageMeta(targetId),
    getBlockTree(targetId),
  ]);

  if (!page || page.archived) return null;

  const currentHref = `/notes/${targetSlugPath.join("/")}`;
  const rawChildPages = extractChildPagesFromBlocks(blocks);

  const childPages = await runInBatches(rawChildPages, 3, async (child) => {
    const meta = await getPageMeta(child.id).catch(() => null);
    if (meta?.archived) return null;
    return {
      id: child.id,
      title: meta?.title || child.title,
      slug: child.slug,
      href: `${currentHref}/${child.slug}`,
      icon: meta?.icon || null,
      lastEditedTime: meta?.lastEditedTime || null,
    };
  });

  const validChildPages = childPages.filter(Boolean);
  const childPageMap = Object.fromEntries(
    validChildPages.map((cp) => [cp.id, cp])
  );

  // Compute prev/next siblings for lecture-level pages
  const isLectureLevel = decodedSegments.length > lectureStartIndex;
  let prevPage = null;
  let nextPage = null;
  if (isLectureLevel) {
    const idx = siblings.findIndex((s) => s.id === page.id);
    if (idx > 0) prevPage = siblings[idx - 1];
    if (idx >= 0 && idx < siblings.length - 1) nextPage = siblings[idx + 1];
  }

  const headings = extractHeadings(blocks);

  return {
    isSemesterRoot: false,
    page,
    semester: {
      id: currentSemester.id,
      title: currentSemester.title,
      slug: currentSemester.slug,
    },
    isCourseRoot: !isLectureLevel,
    currentHref,
    breadcrumbs,
    blocks,
    headings,
    childPages: validChildPages,
    childPageMap,
    prevPage,
    nextPage,
  };
}
