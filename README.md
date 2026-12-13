# Gloop

Upload a video or audio file, get a timestamped Markdown transcript (with optional visual notes) to paste into any AI chat. Runs locally; your API key stays on the server.

## Run
1. Install Node.js 18+.
2. Get a free key at https://aistudio.google.com/apikey
3. In this folder:
   ```
   npm install
   cp .env.example .env     # Windows: copy .env.example .env
   ```
   Open `.env` and paste your key.
4. `npm start`, then open http://localhost:3000

## Notes
- Max file size 2 GB (Gemini Files API). Long videos use many tokens; try short clips first.
- The newest stable Flash model your key can use is picked automatically. Override with `GEMINI_MODEL` in `.env`. Edit the transcript format in `buildPrompt()` in `server.js`.
- Uploaded files are deleted from the temp folder and from Gemini after each run.
- Never commit `.env`.
