import { defineTool } from "eve/tools";
import { z } from "zod";
import { renderAsciiVideoHtml } from "../lib/ascii-renderer";

export default defineTool({
  description:
    "Convert a local uploaded video file into a standalone animated ASCII-art HTML page. Use this when the user asks to make ASCII art animation from a video.",
  inputSchema: z.object({
    videoPath: z.string().min(1).describe("Absolute or project-relative path to the video file."),
    title: z.string().min(1).optional().describe("Title to show in the generated HTML HUD."),
    columns: z.number().int().min(48).max(180).default(104),
    fps: z.number().int().min(4).max(18).default(10),
    maxDurationSeconds: z.number().min(1).max(20).default(8),
    theme: z.enum(["chromatic", "amber", "matrix", "paper"]).default("chromatic"),
  }),
  outputSchema: z.object({
    artifactId: z.string(),
    publicPath: z.string(),
    htmlPath: z.string(),
    previewTextPath: z.string(),
    frameCount: z.number(),
    columns: z.number(),
    rows: z.number(),
    fps: z.number(),
    renderedDurationSeconds: z.number(),
    truncated: z.boolean(),
  }),
  async execute(input) {
    const result = await renderAsciiVideoHtml({
      inputPath: input.videoPath,
      title: input.title,
      columns: input.columns,
      fps: input.fps,
      maxDurationSeconds: input.maxDurationSeconds,
      theme: input.theme,
    });

    return {
      artifactId: result.artifactId,
      publicPath: result.publicPath,
      htmlPath: result.htmlPath,
      previewTextPath: result.previewTextPath,
      frameCount: result.frameCount,
      columns: result.columns,
      rows: result.rows,
      fps: result.fps,
      renderedDurationSeconds: result.renderedDurationSeconds,
      truncated: result.truncated,
    };
  },
  toModelOutput(output) {
    return {
      type: "json",
      value: {
        publicPath: output.publicPath,
        frameCount: output.frameCount,
        size: `${output.columns}x${output.rows}`,
        fps: output.fps,
        truncated: output.truncated,
      },
    };
  },
});
