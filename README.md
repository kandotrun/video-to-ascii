# Eve ASCII Video Agent

A one-day Eve spike: upload a video, sample it with ffmpeg, convert frames into ASCII glyphs, and package the animation as a standalone HTML page.

## What is implemented

- Eve agent scaffold (`agent/agent.ts`, `agent/instructions.md`)
- Eve tool: `agent/tools/render_ascii_video_html.ts`
- Shared renderer: `agent/lib/ascii-renderer.ts`
- Next.js upload UI: `/`
- Direct API route for local smoke tests: `POST /api/render-ascii`
- Artifacts written to `public/artifacts/<artifact-id>/index.html`

## Run locally

Eve currently requires Node 24. This machine's default Node may be older, so use:

```bash
npx -y -p node@24 -c 'npm run dev'
```

Then open `http://127.0.0.1:3000`.

## Expose through Cloudflare Tunnel

For a temporary public preview, keep the dev server running and start a quick tunnel:

```bash
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:3007
```

Quick tunnels are ephemeral and public to anyone with the generated `trycloudflare.com` URL. Use a named tunnel and real auth before production use.

## Smoke-test without the browser

```bash
ffmpeg -y -f lavfi -i testsrc2=size=320x180:rate=12 -t 2 /tmp/eve-ascii-sample.mp4
curl -s -X POST http://127.0.0.1:3000/api/render-ascii \
  -F video=@/tmp/eve-ascii-sample.mp4 \
  -F theme=chromatic \
  -F columns=80 \
  -F fps=8 \
  -F maxDurationSeconds=2
```

## Agent note

The deterministic renderer works without an LLM key. The Eve chat/agent loop still needs a model credential (`AI_GATEWAY_API_KEY`, `VERCEL_OIDC_TOKEN`, or a direct provider key) before the model can decide to call `render_ascii_video_html` itself.
