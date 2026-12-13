const $ = (id) => document.getElementById(id);
const MAX_MB = 2000;
let file = null, mode = 'visual', xhr = null, markdown = '', view = 'preview';

// Hero waveform
const wave = $('wave');
for (let i = 0; i < 31; i++) {
  const b = document.createElement('i');
  const h = 14 + Math.abs(Math.sin(i * 0.55)) * 52 + (i % 3) * 3;
  b.style.cssText = `--h:${h}px;--d:${(i * 0.07).toFixed(2)}s`;
  wave.appendChild(b);
}

// Theme
const root = document.documentElement;
if (localStorage.getItem('theme') === 'dark') root.classList.add('dark');
$('theme').onclick = () => localStorage.setItem('theme', root.classList.toggle('dark') ? 'dark' : 'light');

// Scroll reveal
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('show'), io.unobserve(e.target))), { threshold: 0.2 });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

// Panels
const panels = { idle: $('idle'), busy: $('busy'), done: $('done') };
const show = (name) => Object.entries(panels).forEach(([k, el]) => (el.hidden = k !== name));
const toast = (t) => { const el = $('toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 1800); };
const showErr = (m) => { const e = $('err'); e.textContent = m; e.hidden = !m; };
const fmtSize = (b) => (b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : (b / 1e6).toFixed(1) + ' MB');

// File picking
const drop = $('drop');
drop.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), $('file').click());
$('file').onchange = (e) => setFile(e.target.files[0]);
['dragenter', 'dragover'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => setFile(e.dataTransfer.files[0]));
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

function setFile(f) {
  showErr('');
  if (!f) return;
  const ok = /^(video|audio)\//.test(f.type) || /\.(mkv|m4a|mov|mp4|webm|mp3|wav|ogg|flac|aac)$/i.test(f.name);
  if (!ok) return showErr('That file type is not supported. Use a video or audio file.');
  if (f.size > MAX_MB * 1e6) return showErr(`That file is over ${MAX_MB} MB. Trim or compress it and try again.`);
  file = f;
  $('fname').textContent = f.name;
  $('fmeta').textContent = fmtSize(f.size) + ' · reading length…';
  drop.hidden = true; $('picked').hidden = false; $('go').disabled = false;
  const m = document.createElement(f.type.startsWith('audio') ? 'audio' : 'video');
  m.preload = 'metadata';
  m.onloadedmetadata = () => { $('fmeta').textContent = `${fmtSize(f.size)} · ${fmtDur(m.duration)}`; URL.revokeObjectURL(m.src); };
  m.onerror = () => { $('fmeta').textContent = fmtSize(f.size); };
  m.src = URL.createObjectURL(f);
}
const fmtDur = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function clearFile() { file = null; $('file').value = ''; drop.hidden = false; $('picked').hidden = true; $('go').disabled = true; }
$('clear').onclick = clearFile;

document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
}));

// Transcribe
$('go').onclick = () => {
  if (!file) return;
  showErr(''); show('busy');
  setProgress(0, 'Sending to Gemini');
  const fd = new FormData();
  fd.append('mode', mode);
  fd.append('summary', $('summary').checked ? 'on' : 'off');
  fd.append('file', file);

  xhr = new XMLHttpRequest();
  let seen = 0, finished = false;
  xhr.open('POST', '/api/transcribe');
  xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round(e.loaded / e.total * 100), 'Sending to Gemini');
  xhr.upload.onload = () => setProgress(null, 'Preparing your file');
  xhr.onprogress = () => {
    const lines = xhr.responseText.slice(seen).split('\n');
    lines.slice(0, -1).forEach((l) => { seen += l.length + 1; if (l.trim()) handle(JSON.parse(l)); });
  };
  const handle = (m) => {
    if (m.type === 'status') setProgress(null, m.text);
    if (m.type === 'result') { finished = true; renderResult(m.markdown); }
    if (m.type === 'error') { finished = true; fail(m.message); }
  };
  xhr.onload = () => {
    if (xhr.status >= 400) { try { return fail(JSON.parse(xhr.responseText).message); } catch { return fail('Upload failed.'); } }
    xhr.onprogress(); // flush
    if (!finished) fail('The connection closed before a transcript arrived. Try again.');
  };
  xhr.onerror = () => fail('Could not reach the local server. Is it still running?');
  xhr.send(fd);
};
function setProgress(p, text) {
  $('stage').textContent = text;
  const f = $('fill');
  f.classList.toggle('indet', p === null);
  if (p !== null) f.style.width = p + '%';
  $('pct').textContent = p === null ? 'This can take a minute for longer files' : p + '%';
}
function fail(msg) { show('idle'); showErr(msg); }
$('cancel').onclick = () => { xhr?.abort(); xhr = null; show('idle'); };

// Result
function esc(s) { return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replace(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]/, '<span class="ts">$1</span>')
    .replace(/\[(on screen:[^\]]*|inaudible)\]/gi, '<span class="note">[$1]</span>');
}
function renderPreview(md) {
  let i = 0;
  return md.split('\n').map((l) => {
    if (/^# /.test(l)) return `<h1>${inline(l.slice(2))}</h1>`;
    if (/^## /.test(l)) return `<h2>${inline(l.slice(3))}</h2>`;
    if (/^---+$/.test(l.trim())) return '<hr>';
    if (!l.trim()) return '';
    return `<p class="seg-row" style="--i:${Math.min(i++, 40)}">${inline(l)}</p>`;
  }).join('');
}
function renderResult(md) {
  markdown = md; xhr = null; view = 'preview';
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === 'preview'));
  drawOut(); show('done');
  $('done').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function drawOut() {
  const o = $('out');
  if (view === 'raw') { o.innerHTML = '<pre class="raw"></pre>'; o.firstChild.textContent = markdown; }
  else o.innerHTML = renderPreview(markdown);
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => {
  view = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b));
  drawOut();
}));
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(markdown); }
  catch { const t = document.createElement('textarea'); t.value = markdown; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
  const b = $('copy'); b.classList.add('ok'); $('copyTxt').textContent = 'Copied ✓'; toast('Transcript copied');
  setTimeout(() => { b.classList.remove('ok'); $('copyTxt').textContent = 'Copy'; }, 1800);
};
$('dl').onclick = () => {
  const name = (file?.name || 'transcript').replace(/\.[^.]+$/, '') + '-transcript.md';
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' })), download: name });
  a.click(); URL.revokeObjectURL(a.href); toast('Downloaded');
};
$('again').onclick = () => { clearFile(); show('idle'); $('tool').scrollIntoView({ behavior: 'smooth' }); };
