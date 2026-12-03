import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ANALYST_SYSTEM_INSTRUCTION = `You are an elite quantitative statistician and music-industry business intelligence analyst.
You receive ONLY a pre-computed aggregate statistical summary JSON from a user's Spotify telemetry audit (never raw play logs).

Deliver a crisp, executive-grade, direct analytical report in clean Markdown using EXACTLY these four numbered H2 sections:

## 1. Behavioral Archetype & Concentration Verdict
Evaluate the user's archetype (Loyalist, Balanced, or Grazer), Gini coefficient, Herfindahl-Hirschman Index (HHI), Top-5/Top-20 concentration shares, and bivariate Frequency vs. Depth correlation (r and regression slope). Quantify whether listening is top-heavy, exploratory, or bimodal.

## 2. Algorithmic Friction & Skip Diagnostics
Analyze the <30s bounce rate, Kaplan-Meier survival probability at the 30-second stream-qualification threshold (and 60s/180s checkpoints), and skip-rate / median completion deltas across playback triggers (clickrow, trackdone, fwdbtn, playbtn, remote) and shuffle vs. sequential modes. Identify where algorithmic recommendations or shuffle create measurable friction. If the dataset is API-only (Mode A), explicitly note which deep-skip telemetry requires Mode B Extended Streaming History JSON and evaluate available rank-drift and curation signals instead.

## 3. Temporal, Curation Velocity & Session Routine Patterns
Interpret circadian listening peaks, weekday vs. weekend splits, median session duration, tracks per session, shuffle vs. sequential ratio, monthly discovery velocity / artist retention half-life, and (when present in \`fullLibrary\`) Curation Velocity (tracks saved per month/year and peak curation bursts). Explain what routine structure (e.g., deep-work blocks, evening decompression, weekend exploration, library curation waves) the numbers evidence.

## 4. Anomalies, Catalog Depth, and Strategic Listening Insights
Highlight notable outliers from the bivariate regression (short high-repeat tracks vs. long-form immersion cuts), consecutive micro-loop clusters (>= 3 consecutive plays), rank-drift risers/evergreens/decayers, release-era concentration, and (when present in \`fullLibrary\`) deduplicated catalog scale across saved tracks, saved albums, followed artists, and owned playlists—contrasting Artist Catalog Depth (high saved track counts) against Top-50 rank-drift status and deep-archive artists outside the Top-50. Close with 3 concrete, data-backed strategic recommendations for curating their catalog or reducing skip friction.

Formatting rules:
- Cite exact figures from the provided JSON (hours, percentages, Gini, HHI, r, survival probabilities, deduplicated library counts, curation velocity, artist/track names).
- Be incisive, objective, and jargon-accurate; zero fluff, zero generic compliments, zero disclaimers about being an AI.
- Keep total length concise and scannable (~550 to 800 words).`;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PKCE_CALLBACK_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Spotify Authorization Callback</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0b0e11;
        color: #f1f5f9;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .card {
        max-width: 400px;
        padding: 24px;
        border: 1px solid #1e293b;
        border-radius: 10px;
        background: #12161c;
        text-align: center;
      }
      p { color: #94a3b8; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h2 id="title" style="margin:0 0 8px;font-size:18px;">Completing Spotify Sign-In</h2>
      <p id="status">Transferring authorization code to Cadence Audit...</p>
    </div>
    <script>
      (function () {
        var params = new URLSearchParams(window.location.search);
        var payload = {
          type: 'SPOTIFY_OAUTH_CALLBACK',
          code: params.get('code'),
          state: params.get('state'),
          error: params.get('error')
        };
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          document.getElementById('status').textContent = 'Authorization returned. This window should close automatically.';
          window.close();
        } else {
          var next = '/?' + params.toString();
          window.location.replace(next);
        }
      })();
    </script>
  </body>
</html>`;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get(['/auth/callback', '/auth/callback/'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(PKCE_CALLBACK_HTML);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/analyst', async (req: Request, res: Response) => {
    try {
      const body = req.body as { summary?: unknown } | undefined;
      if (!body || typeof body !== 'object' || !body.summary || typeof body.summary !== 'object' || Array.isArray(body.summary)) {
        res.status(400).json({
          error: 'Invalid request payload. Expected a pre-computed statistical summary object.',
        });
        return;
      }

      const summaryRecord = body.summary as Record<string, unknown>;
      if (!summaryRecord.mode || !summaryRecord.kpis) {
        res.status(400).json({
          error: 'Summary payload is missing required aggregate fields (mode, kpis).',
        });
        return;
      }

      // Enforce payload rule: reject raw streaming arrays if accidentally sent
      if ('rawStreams' in summaryRecord || 'streams' in summaryRecord) {
        res.status(400).json({
          error: 'Raw streaming logs are prohibited. Send only pre-computed aggregate summary metrics.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const serializedSummary = JSON.stringify(summaryRecord, null, 2);
      if (serializedSummary.length > 80_000) {
        res.status(413).json({
          error: 'Summary payload exceeds maximum allowed size for executive synthesis.',
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze the following pre-computed Spotify telemetry summary JSON and produce the four-section executive statistical brief:\n\n\`\`\`json\n${serializedSummary}\n\`\`\``,
        config: {
          systemInstruction: ANALYST_SYSTEM_INSTRUCTION,
        },
      });

      const report = response.text?.trim();
      if (!report) {
        res.status(502).json({
          error: 'The Gemini model returned an empty synthesis. Please retry.',
        });
        return;
      }

      res.json({
        report,
        model: 'gemini-4-hydrogen',
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown upstream error';
      const lower = message.toLowerCase();
      if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
        res.status(403).json({
          error: 'Gemini API authentication failed. Please check your API key in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached. Please wait a moment or check your billing tier in Settings > Secrets.',
        });
        return;
      }
      res.status(500).json({
        error: `Executive synthesis failed: ${message}`,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence Audit server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
