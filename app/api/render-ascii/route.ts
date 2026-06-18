import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { renderAsciiVideoHtml, type AsciiTheme } from "@/agent/lib/ascii-renderer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 80 * 1024 * 1024;
const ALLOWED_THEMES = new Set<AsciiTheme>(["chromatic", "amber", "matrix", "paper"]);

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("video");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Upload a video file in the `video` field." }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ ok: false, error: "The uploaded file is empty." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ ok: false, error: "The uploaded video is too large for this prototype. Keep it under 80 MB." }, { status: 413 });
    }

    const columns = numberFromForm(form, "columns", 104);
    const fps = numberFromForm(form, "fps", 10);
    const maxDurationSeconds = numberFromForm(form, "maxDurationSeconds", 8);
    const requestedTheme = String(form.get("theme") ?? "chromatic") as AsciiTheme;
    const theme = ALLOWED_THEMES.has(requestedTheme) ? requestedTheme : "chromatic";
    const title = String(form.get("title") ?? "Eve ASCII Video");

    const uploadId = `upload-${randomUUID().slice(0, 8)}`;
    const uploadDir = path.join(process.cwd(), ".uploads");
    await mkdir(uploadDir, { recursive: true });
    const ext = extensionFromName(file.name) || ".mp4";
    const uploadPath = path.join(uploadDir, `${uploadId}${ext}`);
    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(uploadPath, bytes);

    const artifactId = `ascii-${path.basename(file.name, ext).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || uploadId}`.slice(0, 72);
    const result = await renderAsciiVideoHtml({
      inputPath: uploadPath,
      artifactId,
      title,
      columns,
      fps,
      maxDurationSeconds,
      theme,
    });

    return NextResponse.json({
      ok: true,
      uploadPath,
      ...result,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}

function numberFromForm(form: FormData, key: string, fallback: number) {
  const value = Number(form.get(key));
  return Number.isFinite(value) ? value : fallback;
}

function extensionFromName(name: string) {
  const ext = path.extname(name).toLowerCase();
  if (/^\.[a-z0-9]{1,8}$/.test(ext)) return ext;
  return "";
}
