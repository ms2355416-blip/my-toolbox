const express = require('express'), { spawn } = require('child_process'),
  fs = require('fs'), os = require('os'), path = require('path');
const app = express();
app.use(express.json({ limit: '2mb' }));

// حماية شخصية: لو حطيت ACCESS_KEY هيطلبها الموقع مرة واحدة
const KEY = process.env.ACCESS_KEY || '';
app.use('/api', (q, s, n) => (KEY && q.get('x-key') !== KEY ? s.status(401).json({ error: 'مفتاح الدخول غلط' }) : n()));
app.use((q,s,n)=>q.path==='/'?s.sendFile(path.join(__dirname,'index.html')):n());

// تحميل فيديو/صوت عبر yt-dlp (بيدعم يوتيوب، انستا، تيك توك، فيسبوك ومئات المواقع)
app.post('/api/download', (req, res) => {
  const { url, audio, quality } = req.body;
  if (!/^https?:\/\//.test(url || '')) return res.status(400).json({ error: 'رابط غير صالح' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
  const args = ['--no-playlist', '-o', path.join(dir, '%(title).80B.%(ext)s')];
  if (audio) args.push('-x', '--audio-format', 'mp3');
  else {
    const h = +quality;
    args.push('-f', h ? `bv*[height<=${h}]+ba/b[height<=${h}]` : 'bv*+ba/b', '--merge-output-format', 'mp4');
  }
  args.push(url);
  const p = spawn('yt-dlp', args); let err = '';
  p.on('error', () => res.status(500).json({ error: 'yt-dlp مش متسطب على الجهاز' }));
  p.stderr.on('data', d => (err += d));
  p.on('close', code => {
    if (res.headersSent) return;
    const f = fs.readdirSync(dir)[0];
    if (code || !f) { fs.rmSync(dir, { recursive: true, force: true }); return res.status(500).json({ error: err.slice(-300) || 'فشل التحميل' }); }
    res.download(path.join(dir, f), f, () => fs.rmSync(dir, { recursive: true, force: true }));
  });
});

// المساعد الذكي: Gemini يفهم الطلب ويرجّع الأداة المناسبة، والمتصفح ينفّذها
app.post('/api/ai', async (req, res) => {
  const k = process.env.GEMINI_API_KEY;
  if (!k) return res.status(500).json({ error: 'ضيف GEMINI_API_KEY في المتغيرات' });
  const body = {
    systemInstruction: { parts: [{ text: 'أنت مساعد داخل موقع أدوات شخصي. افهم طلب المستخدم واستدعِ الأداة المناسبة بدل الشرح. رد بالعربية المصرية باختصار.' }] },
    contents: [{ role: 'user', parts: [{ text: String(req.body.message || '') }] }],
    tools: [{ functionDeclarations: [
      { name: 'open_section', description: 'فتح قسم في الموقع', parameters: { type: 'OBJECT', properties: { section: { type: 'STRING', enum: ['zip', 'unzip', 'video', 'code', 'ai'] } }, required: ['section'] } },
      { name: 'download_video', description: 'تحميل فيديو من أي رابط (يوتيوب/انستا/تيك توك/فيسبوك...) أو الصوت فقط', parameters: { type: 'OBJECT', properties: { url: { type: 'STRING' }, audio_only: { type: 'BOOLEAN' } }, required: ['url'] } },
      { name: 'check_code', description: 'فحص كود HTML أو JS أو CSS', parameters: { type: 'OBJECT', properties: { language: { type: 'STRING', enum: ['html', 'js', 'css'] }, code: { type: 'STRING' } }, required: ['language', 'code'] } }
    ] }]
  };
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${k}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    const parts = j.candidates?.[0]?.content?.parts || [];
    res.json({ text: parts.map(p => p.text || '').join(''), calls: parts.filter(p => p.functionCall).map(p => p.functionCall), error: j.error?.message });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log('شغال على بورت ' + PORT));
