import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type AsciiTheme = "chromatic" | "amber" | "matrix" | "paper";

export interface RenderAsciiVideoOptions {
  inputPath: string;
  outputRoot?: string;
  publicBasePath?: string;
  artifactId?: string;
  columns?: number;
  fps?: number;
  maxDurationSeconds?: number;
  theme?: AsciiTheme;
  title?: string;
}

export interface RenderAsciiVideoResult {
  artifactId: string;
  artifactDir: string;
  htmlPath: string;
  publicPath: string;
  previewTextPath: string;
  frameCount: number;
  columns: number;
  rows: number;
  fps: number;
  sourceDurationSeconds: number | null;
  renderedDurationSeconds: number;
  truncated: boolean;
}

interface ProbeResult {
  width: number;
  height: number;
  durationSeconds: number | null;
}

const DENSITY_RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const MIN_COLUMNS = 48;
const MAX_COLUMNS = 180;
const MIN_FPS = 4;
const MAX_FPS = 18;
const MIN_DURATION = 1;
const MAX_DURATION = 20;
const MAX_RAW_VIDEO_BYTES = 96 * 1024 * 1024;

export async function renderAsciiVideoHtml(
  options: RenderAsciiVideoOptions,
): Promise<RenderAsciiVideoResult> {
  const cwd = process.cwd();
  const inputPath = resolveProjectPath(cwd, options.inputPath);
  const outputRoot = resolveProjectPath(cwd, options.outputRoot ?? "public/artifacts");
  const publicBasePath = options.publicBasePath ?? "/artifacts";
  const artifactId = sanitizeArtifactId(options.artifactId ?? `ascii-${randomUUID().slice(0, 8)}`);
  const artifactDir = path.join(outputRoot, artifactId);
  const columns = clamp(Math.round(options.columns ?? 104), MIN_COLUMNS, MAX_COLUMNS);
  const fps = clamp(Math.round(options.fps ?? 10), MIN_FPS, MAX_FPS);
  const maxDurationSeconds = clamp(
    Number(options.maxDurationSeconds ?? 8),
    MIN_DURATION,
    MAX_DURATION,
  );
  const theme = options.theme ?? "chromatic";

  const probe = await probeVideo(inputPath);
  const renderedDurationSeconds = Math.min(probe.durationSeconds ?? maxDurationSeconds, maxDurationSeconds);
  const rows = clamp(Math.round((probe.height / probe.width) * columns * 0.48), 18, 96);
  const rawFrameSize = columns * rows * 3;
  const rawVideo = await extractRawFrames({ inputPath, columns, rows, fps, durationSeconds: renderedDurationSeconds });
  if (rawVideo.length > MAX_RAW_VIDEO_BYTES) {
    throw new Error(`Decoded video is too large (${rawVideo.length} bytes). Lower columns/fps/duration.`);
  }

  const frameCount = Math.floor(rawVideo.length / rawFrameSize);
  if (frameCount === 0) {
    throw new Error("ffmpeg produced no frames. Check that the uploaded file has a video stream.");
  }

  const frames: string[] = [];
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    frames.push(frameToAscii(rawVideo, frameIndex * rawFrameSize, columns, rows));
  }

  await mkdir(artifactDir, { recursive: true });
  const title = options.title?.trim() || "Eve ASCII Video";
  const html = buildStandaloneHtml({ frames, columns, rows, fps, title, theme, source: path.basename(inputPath) });
  const htmlPath = path.join(artifactDir, "index.html");
  const previewTextPath = path.join(artifactDir, "preview.txt");
  await writeFile(htmlPath, html, "utf8");
  await writeFile(previewTextPath, frames[0], "utf8");

  return {
    artifactId,
    artifactDir,
    htmlPath,
    publicPath: `${publicBasePath}/${artifactId}/index.html`,
    previewTextPath,
    frameCount,
    columns,
    rows,
    fps,
    sourceDurationSeconds: probe.durationSeconds,
    renderedDurationSeconds,
    truncated: probe.durationSeconds !== null ? probe.durationSeconds > renderedDurationSeconds + 0.05 : false,
  };
}

async function probeVideo(inputPath: string): Promise<ProbeResult> {
  const { stdout } = await execFileText("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height:format=duration",
    "-of",
    "json",
    inputPath,
  ]);
  const parsed = JSON.parse(stdout) as {
    streams?: Array<{ width?: number; height?: number }>;
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  if (!stream?.width || !stream?.height) {
    throw new Error("No video stream was found in the uploaded file.");
  }
  const duration = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
  return {
    width: stream.width,
    height: stream.height,
    durationSeconds: Number.isFinite(duration) ? duration : null,
  };
}

async function extractRawFrames(input: {
  inputPath: string;
  columns: number;
  rows: number;
  fps: number;
  durationSeconds: number;
}): Promise<Buffer> {
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    input.inputPath,
    "-t",
    input.durationSeconds.toFixed(3),
    "-vf",
    `fps=${input.fps},scale=${input.columns}:${input.rows}:flags=lanczos,format=rgb24`,
    "-an",
    "-sn",
    "-f",
    "rawvideo",
    "pipe:1",
  ];

  return await new Promise<Buffer>((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutSize = 0;

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutSize += chunk.length;
      if (stdoutSize > MAX_RAW_VIDEO_BYTES) {
        child.kill("SIGKILL");
        reject(new Error(`Decoded video exceeded ${MAX_RAW_VIDEO_BYTES} bytes.`));
        return;
      }
      stdoutChunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(Buffer.concat(stdoutChunks));
      } else {
        const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr}`));
      }
    });
  });
}

function frameToAscii(raw: Buffer, offset: number, columns: number, rows: number): string {
  const lines: string[] = [];
  for (let y = 0; y < rows; y += 1) {
    let line = "";
    for (let x = 0; x < columns; x += 1) {
      const i = offset + (y * columns + x) * 3;
      const r = raw[i] ?? 0;
      const g = raw[i + 1] ?? 0;
      const b = raw[i + 2] ?? 0;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const boosted = Math.pow(luma / 255, 0.68);
      const idx = clamp(Math.floor(boosted * (DENSITY_RAMP.length - 1)), 0, DENSITY_RAMP.length - 1);
      line += DENSITY_RAMP[idx];
    }
    lines.push(line.trimEnd());
  }
  return lines.join("\n");
}

function buildStandaloneHtml(input: {
  frames: string[];
  columns: number;
  rows: number;
  fps: number;
  title: string;
  theme: AsciiTheme;
  source: string;
}): string {
  const palette = themePalette(input.theme);
  const framesJson = JSON.stringify(input.frames);
  const title = escapeHtml(input.title);
  const source = escapeHtml(input.source);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>
:root {
  color-scheme: dark;
  --bg0: ${palette.bg0};
  --bg1: ${palette.bg1};
  --hot: ${palette.hot};
  --cool: ${palette.cool};
  --ink: ${palette.ink};
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  overflow: hidden;
  background:
    radial-gradient(circle at 20% 10%, color-mix(in srgb, var(--hot) 22%, transparent), transparent 34%),
    radial-gradient(circle at 80% 75%, color-mix(in srgb, var(--cool) 24%, transparent), transparent 36%),
    linear-gradient(135deg, var(--bg0), var(--bg1));
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}
.stage {
  position: relative;
  width: min(96vw, 1280px);
  aspect-ratio: ${input.columns} / ${Math.max(input.rows, 1)};
  border: 1px solid color-mix(in srgb, var(--ink) 22%, transparent);
  border-radius: 28px;
  padding: clamp(10px, 2vw, 24px);
  background: rgba(0, 0, 0, .44);
  box-shadow: 0 24px 90px rgba(0,0,0,.55), inset 0 0 80px rgba(255,255,255,.035);
  overflow: hidden;
}
.stage::before {
  content: "";
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 1px, transparent 1px 4px);
  mix-blend-mode: overlay;
  pointer-events: none;
  opacity: .42;
}
.stage::after {
  content: "";
  position: absolute;
  inset: -30%;
  background: conic-gradient(from var(--spin), transparent 0 23%, color-mix(in srgb, var(--hot) 18%, transparent) 31%, transparent 42%, color-mix(in srgb, var(--cool) 16%, transparent) 68%, transparent 82%);
  filter: blur(36px);
  opacity: .48;
  animation: orbit 9s linear infinite;
  pointer-events: none;
}
pre {
  position: relative;
  z-index: 1;
  margin: 0;
  width: 100%;
  height: 100%;
  white-space: pre;
  line-height: .82;
  letter-spacing: -.085em;
  font-size: min(calc((96vw - 48px) / ${input.columns}), calc((86vh - 48px) / ${input.rows}));
  font-weight: 760;
  transform: translateZ(0);
  color: transparent;
  -webkit-text-fill-color: transparent;
  background: linear-gradient(100deg, var(--cool), var(--ink) 38%, var(--hot) 67%, var(--cool));
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--hot) 34%, transparent));
  animation: chroma 5.6s ease-in-out infinite alternate;
}
.hud {
  position: fixed;
  left: 24px;
  right: 24px;
  bottom: 20px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: color-mix(in srgb, var(--ink) 76%, transparent);
  font-size: 11px;
  letter-spacing: .16em;
  text-transform: uppercase;
  pointer-events: none;
}
.badge {
  padding: 8px 10px;
  border: 1px solid rgba(255,255,255,.13);
  border-radius: 999px;
  background: rgba(0,0,0,.28);
  backdrop-filter: blur(16px);
}
@property --spin { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes orbit { to { --spin: 360deg; } }
@keyframes chroma { to { background-position: 100% 0; filter: drop-shadow(0 0 7px color-mix(in srgb, var(--cool) 38%, transparent)); } }
</style>
</head>
<body>
  <section class="stage" aria-label="ASCII video animation">
    <pre id="ascii"></pre>
  </section>
  <div class="hud">
    <span class="badge">${title}</span>
    <span class="badge">${input.fps} FPS · ${input.columns}×${input.rows} · ${source}</span>
  </div>
<script>
const frames = ${framesJson};
const fps = ${input.fps};
const el = document.getElementById("ascii");
let i = 0;
function tick() {
  el.textContent = frames[i];
  i = (i + 1) % frames.length;
}
tick();
setInterval(tick, 1000 / fps);
</script>
</body>
</html>`;
}

function themePalette(theme: AsciiTheme) {
  switch (theme) {
    case "matrix":
      return { bg0: "#010603", bg1: "#07130b", hot: "#d8ff62", cool: "#08ff9f", ink: "#eaffd6" };
    case "amber":
      return { bg0: "#120700", bg1: "#2a1204", hot: "#ffb000", cool: "#ff5f1f", ink: "#fff0b8" };
    case "paper":
      return { bg0: "#ede4d0", bg1: "#cec0a4", hot: "#0f0f0f", cool: "#375a67", ink: "#16130d" };
    case "chromatic":
    default:
      return { bg0: "#04030a", bg1: "#101525", hot: "#ff3df2", cool: "#28e7ff", ink: "#f8fbff" };
  }
}

async function execFileText(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    execFile(command, args, { maxBuffer: 2 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`${command} failed: ${stderr || error.message}`));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function resolveProjectPath(cwd: string, maybePath: string) {
  if (path.isAbsolute(maybePath)) return maybePath;
  return path.join(/*turbopackIgnore: true*/ cwd, maybePath);
}

function sanitizeArtifactId(value: string) {
  const safe = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return safe || `ascii-${randomUUID().slice(0, 8)}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
