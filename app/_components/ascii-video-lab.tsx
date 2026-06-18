"use client";

import { useMemo, useRef, useState, type DragEvent } from "react";

type RenderResult = {
  ok: true;
  artifactId: string;
  publicPath: string;
  htmlPath: string;
  previewTextPath: string;
  uploadPath: string;
  frameCount: number;
  columns: number;
  rows: number;
  fps: number;
  renderedDurationSeconds: number;
  truncated: boolean;
};

type Theme = "chromatic" | "amber" | "matrix" | "paper";

const THEMES: Array<{ value: Theme; label: string }> = [
  { value: "chromatic", label: "Chromatic neon" },
  { value: "matrix", label: "Matrix terminal" },
  { value: "amber", label: "Amber phosphor" },
  { value: "paper", label: "Ink on paper" },
];

export function AsciiVideoLab() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [theme, setTheme] = useState<Theme>("chromatic");
  const [columns, setColumns] = useState(104);
  const [fps, setFps] = useState(10);
  const [maxDuration, setMaxDuration] = useState(8);
  const [title, setTitle] = useState("Eve ASCII Video");
  const [status, setStatus] = useState<"idle" | "rendering" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const canRender = Boolean(file) && status !== "rendering";
  const agentPrompt = useMemo(() => {
    if (!result) return "";
    return `Render the uploaded video at ${result.uploadPath} as animated ASCII HTML with theme ${theme}.`;
  }, [result, theme]);

  async function render() {
    if (!file) return;
    setStatus("rendering");
    setError(null);
    setResult(null);

    const body = new FormData();
    body.append("video", file);
    body.append("theme", theme);
    body.append("columns", String(columns));
    body.append("fps", String(fps));
    body.append("maxDurationSeconds", String(maxDuration));
    body.append("title", title);

    try {
      const response = await fetch("/api/render-ascii", { method: "POST", body });
      const json = await response.json();
      if (!response.ok || !json.ok) {
        throw new Error(json.error ?? `Render failed with status ${response.status}`);
      }
      setResult(json as RenderResult);
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }

  function selectVideo(nextFile: File | null) {
    if (!nextFile) return;

    if (!isVideoFile(nextFile)) {
      setError("MP4 / MOV / WebM などの動画ファイルをドロップしてください。");
      setStatus("error");
      setFile(null);
      return;
    }

    setFile(nextFile);
    setStatus("idle");
    setError(null);
    setResult(null);
  }

  function handleDragEnter(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(true);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();

    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    setDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    selectVideo(event.dataTransfer.files?.[0] ?? null);
  }

  return (
    <main className="min-h-dvh overflow-hidden bg-[#050509] text-zinc-50">
      <div className="pointer-events-none fixed inset-0 opacity-70">
        <div className="absolute -left-32 top-[-20%] h-[520px] w-[520px] rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute right-[-18%] top-[18%] h-[640px] w-[640px] rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="absolute bottom-[-30%] left-[22%] h-[620px] w-[620px] rounded-full bg-amber-400/10 blur-3xl" />
      </div>

      <section className="relative mx-auto flex min-h-dvh w-full max-w-7xl flex-col px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex flex-col justify-between gap-5 border-b border-white/10 pb-6 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.34em] text-cyan-200/80">eve spike · video to html ascii</p>
            <h1 className="mt-3 max-w-3xl text-5xl font-semibold tracking-[-0.07em] text-white sm:text-7xl">
              ASCII motion lab
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-zinc-300">
              Upload a short clip and this prototype renders a standalone HTML animation. The same renderer is exposed to the Eve agent as <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono">render_ascii_video_html</code>.
            </p>
          </div>
          <div className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 font-mono text-xs text-zinc-300 shadow-2xl shadow-cyan-950/40">
            {status === "rendering" ? "rendering frames…" : status === "done" ? "artifact ready" : "local renderer ready"}
          </div>
        </header>

        <div className="grid flex-1 gap-5 py-6 lg:grid-cols-[420px_1fr]">
          <aside className="rounded-[2rem] border border-white/10 bg-white/[0.045] p-5 shadow-2xl shadow-black/30 backdrop-blur-xl">
            <button
              aria-label="Choose or drop a video file"
              className={`group relative flex min-h-56 w-full flex-col items-center justify-center overflow-hidden rounded-[1.5rem] border border-dashed p-6 text-center transition ${
                dragActive
                  ? "scale-[1.01] border-cyan-100 bg-cyan-200/[0.10] shadow-[0_0_60px_rgba(34,211,238,.25)]"
                  : "border-cyan-200/25 bg-black/30 hover:border-cyan-200/60 hover:bg-cyan-200/[0.04]"
              }`}
              onClick={() => inputRef.current?.click()}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              type="button"
            >
              <span className="pointer-events-none absolute inset-3 rounded-[1.2rem] border border-white/10 opacity-0 transition group-hover:opacity-100" />
              <span className="mb-4 rounded-full border border-white/10 bg-white/10 px-4 py-2 font-mono text-xs uppercase tracking-[0.22em] text-cyan-100">
                {dragActive ? "drop to load" : "choose video"}
              </span>
              <span className="text-lg font-medium text-white">{file ? file.name : "Drop in a short MP4 / MOV / WebM"}</span>
              <span className="mt-2 text-sm text-zinc-400">
                {dragActive ? "離すとこの動画を読み込みます" : "Prototype cap: 80MB upload, 20s render window"}
              </span>
            </button>
            <input
              ref={inputRef}
              accept="video/*"
              className="hidden"
              onChange={(event) => selectVideo(event.target.files?.[0] ?? null)}
              type="file"
            />

            <div className="mt-5 space-y-4">
              <label className="block text-sm text-zinc-300">
                Title
                <input
                  className="mt-2 w-full rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-white outline-none ring-cyan-300/30 transition focus:ring-4"
                  onChange={(event) => setTitle(event.target.value)}
                  value={title}
                />
              </label>

              <label className="block text-sm text-zinc-300">
                Theme
                <select
                  className="mt-2 w-full rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-white outline-none ring-cyan-300/30 transition focus:ring-4"
                  onChange={(event) => setTheme(event.target.value as Theme)}
                  value={theme}
                >
                  {THEMES.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-3">
                <NumberField label="Columns" max={180} min={48} onChange={setColumns} value={columns} />
                <NumberField label="FPS" max={18} min={4} onChange={setFps} value={fps} />
                <NumberField label="Seconds" max={20} min={1} onChange={setMaxDuration} value={maxDuration} />
              </div>

              <button
                className="w-full rounded-2xl bg-white px-5 py-4 text-sm font-semibold text-black shadow-[0_0_50px_rgba(34,211,238,.25)] transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!canRender}
                onClick={render}
                type="button"
              >
                {status === "rendering" ? "Generating ASCII HTML…" : "Generate ASCII HTML"}
              </button>

              {error ? <p className="rounded-2xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">{error}</p> : null}
            </div>
          </aside>

          <section className="flex min-h-[620px] flex-col rounded-[2rem] border border-white/10 bg-black/35 p-4 shadow-2xl shadow-black/40 backdrop-blur-xl">
            {result ? (
              <>
                <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.24em] text-zinc-400">generated artifact</p>
                    <p className="mt-1 text-sm text-zinc-300">
                      {result.frameCount} frames · {result.columns}×{result.rows} · {result.fps}fps{result.truncated ? " · source truncated" : ""}
                    </p>
                  </div>
                  <a
                    className="rounded-full border border-cyan-200/30 px-4 py-2 text-sm text-cyan-100 transition hover:bg-cyan-200/10"
                    href={result.publicPath}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open standalone HTML
                  </a>
                </div>
                <iframe
                  className="min-h-0 flex-1 rounded-[1.35rem] border border-white/10 bg-black"
                  src={result.publicPath}
                  title="ASCII animation preview"
                />
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-zinc-500">Eve agent prompt</p>
                  <code className="mt-2 block overflow-x-auto whitespace-pre-wrap text-xs text-zinc-300">{agentPrompt}</code>
                </div>
              </>
            ) : (
              <div className="grid flex-1 place-items-center rounded-[1.35rem] border border-white/10 bg-[radial-gradient(circle_at_50%_35%,rgba(34,211,238,.12),transparent_42%),linear-gradient(135deg,rgba(255,255,255,.04),rgba(255,255,255,.01))] p-10 text-center">
                <div>
                  <pre className="mx-auto mb-8 w-fit text-left font-mono text-[10px] leading-[0.78] tracking-[-0.12em] text-cyan-100 drop-shadow-[0_0_12px_rgba(34,211,238,.5)] sm:text-xs">
{`   .-======-.\n .:%%%%%%%%%%:.\n :%%%@@@%%%%%%:\n :%%@   @%%%%%:\n :%%%@@@%%%%%%:\n  ':%%%%%%%%:'\n     '-====-'`}
                  </pre>
                  <h2 className="text-2xl font-semibold tracking-[-0.04em] text-white">Preview lands here</h2>
                  <p className="mt-3 max-w-md text-sm leading-6 text-zinc-400">
                    The renderer samples frames with ffmpeg, maps luminance to dense glyphs, then packages the sequence into a standalone animated HTML page.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function isVideoFile(file: File) {
  if (file.type.startsWith("video/")) return true;
  return /\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(file.name);
}

function NumberField(props: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs text-zinc-400">
      {props.label}
      <input
        className="mt-2 w-full rounded-2xl border border-white/10 bg-black/35 px-3 py-3 text-white outline-none ring-cyan-300/30 transition focus:ring-4"
        max={props.max}
        min={props.min}
        onChange={(event) => props.onChange(Number(event.target.value))}
        type="number"
        value={props.value}
      />
    </label>
  );
}
