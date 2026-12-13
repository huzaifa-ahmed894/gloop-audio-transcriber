import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import os from 'os';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
let MODEL = process.env.GEMINI_MODEL || null; // null = auto-pick the newest stable Flash model
const MAX_MB = 2000; // Gemini Files API limit is 2 GB per file

if (!process.env.GEMINI_API_KEY) {
  console.error('\nMissing GEMINI_API_KEY. Copy .env.example to .env and add your key.\n');
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
});

// ---- Edit this to change how transcripts look ----
function buildPrompt({ visual, summary }) {
  return `You are a precise transcription engine. Transcribe the attached ${visual ? 'video' : 'media'} so the result can be pasted into an AI chat as full context.

Return Markdown only, no preamble, in this structure:
${summary ? '# <short descriptive title>\n\n**Summary:** <2-3 sentences>\n\n---\n\n' : ''}## Transcript

[MM:SS] text...

Rules:
- Start a new segment with a [MM:SS] timestamp every 20-40 seconds, or at a speaker or topic change. Use [H:MM:SS] after one hour.
- Transcribe speech faithfully, word for word. Remove filler words (um, uh). Never invent or paraphrase content.
- Mark unclear speech as [inaudible].
- If more than one person speaks, label them **Speaker 1:**, **Speaker 2:**, and keep labels consistent.
- Keep the original spoken language. If it is not English, add an English translation in italics under each segment.
${visual ? '- Where something important is visible on screen but not spoken (slides, code, UI, diagrams, text overlays), add a short note on its own line like [on screen: pricing table with three tiers]. Keep these brief and only when they matter.' : '- Do not describe visuals.'}
- If there is no speech, say so under the Transcript heading${visual ? ' and describe the visuals in bracketed notes' : ''}.`;
}

// Ask the API which models this key can use, then pick the newest stable "gemini-X.Y-flash".
async function pickModel() {
  const found = [];
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    const name = (m.name || '').replace(/^models\//, '');
    const hit = /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(name);
    const can = !m.supportedActions || m.supportedActions.includes('generateContent');
    if (hit && can) found.push({ name, v: parseFloat(hit[1]) });
  }
  found.sort((a, b) => b.v - a.v);
  if (!found.length) throw new Error('No Gemini Flash model is available for this API key.');
  return found[0].name;
}
async function ensureModel(force = false) {
  if (process.env.GEMINI_MODEL && !force) return (MODEL = process.env.GEMINI_MODEL);
  if (!MODEL || force) MODEL = await pickModel();
  return MODEL;
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/transcribe', upload.single('file'), async (req, res) => {
  const tmp = req.file?.path;
  let remote = null;
  let aborted = false;
  res.on('close', () => { if (!res.writableFinished) aborted = true; });

  const send = (obj) => { if (!aborted) res.write(JSON.stringify(obj) + '\n'); };
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');

  try {
    if (!req.file) throw Object.assign(new Error('No file received.'), { code: 'NO_FILE' });
    const visual = req.body.mode !== 'transcript';
    const summary = req.body.summary !== 'off';
    const mimeType = req.file.mimetype && req.file.mimetype !== 'application/octet-stream'
      ? req.file.mimetype : guessMime(req.file.originalname);

    send({ type: 'status', stage: 'sending', text: 'Sending to Gemini' });
    remote = await ai.files.upload({ file: tmp, config: { mimeType } });

    send({ type: 'status', stage: 'processing', text: 'Preparing your file' });
    let tries = 0;
    while (remote.state === 'PROCESSING' && !aborted) {
      if (++tries > 180) throw new Error('Gemini took too long to prepare the file.');
      await new Promise((r) => setTimeout(r, 2000));
      remote = await ai.files.get({ name: remote.name });
    }
    if (aborted) return;
    if (remote.state === 'FAILED') throw new Error('Gemini could not process this file. Try a different format.');

    send({ type: 'status', stage: 'listening', text: 'Listening and writing' });
    const model = await ensureModel();
    const result = await ai.models.generateContent({
      model,
      contents: [
        { role: 'user', parts: [
          { fileData: { fileUri: remote.uri, mimeType: remote.mimeType || mimeType } },
          { text: buildPrompt({ visual, summary }) },
        ] },
      ],
      config: { temperature: 0.1 },
    });
    const text = (result.text || '').trim();
    if (!text) throw new Error('Gemini returned an empty transcript. The file may have no audio.');
    send({ type: 'result', markdown: text });
  } catch (err) {
    console.error('Transcribe error:', err?.message || err);
    send({ type: 'error', message: friendly(err) });
  } finally {
    if (tmp) fs.unlink(tmp).catch(() => {});
    if (remote?.name) ai.files.delete({ name: remote.name }).catch(() => {});
    if (!aborted) res.end();
  }
});

app.use((err, _req, res, _next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ message: `That file is over ${MAX_MB} MB. Trim or compress it and try again.` });
  }
  res.status(500).json({ message: 'Something went wrong on the server.' });
});

function friendly(err) {
  const m = String(err?.message || err);
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(m)) return 'Gemini rate limit reached. Wait a minute, then retry.';
  if (/API key|API_KEY|401|403|PERMISSION/i.test(m)) return 'Gemini rejected the API key. Check GEMINI_API_KEY in your .env file.';
  if (/NOT_FOUND|404/i.test(m)) return `Model "${MODEL}" was not found for your key. Remove GEMINI_MODEL from .env to auto-pick one, or set it to a model from ai.google.dev/gemini-api/docs/models.`;
  if (/too large|exceeds|token/i.test(m)) return 'This file is too long for one pass. Try a shorter clip.';
  return m.length > 220 ? 'Transcription failed. Check the server console for details.' : m;
}

function guessMime(name = '') {
  const ext = path.extname(name).slice(1).toLowerCase();
  return ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
    mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac',
    aac: 'audio/aac' })[ext] || 'video/mp4';
}

ensureModel()
  .catch((e) => console.warn('Could not list models yet:', e.message))
  .finally(() => app.listen(PORT, () => console.log(`\nGloop running at http://localhost:${PORT}  (model: ${MODEL || 'auto'})\n`)));
