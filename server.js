const express = require('express');
const multer = require('multer');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');

require('dotenv').config();

const PORT = process.env.PORT || 3000;
const WORK_DIR = process.env.WORK_DIR || path.join(__dirname, 'hls');

// Ensure work directory exists
if (!fs.existsSync(WORK_DIR)) fs.mkdirSync(WORK_DIR, { recursive: true });

const app = express();
app.use(cors());

// Serve static HLS output
app.use('/hls', express.static(WORK_DIR));

const upload = multer({ dest: path.join(WORK_DIR, 'uploads') });

// Simple queue
const jobQueue = [];
let processing = false;
function enqueue(job) {
  jobQueue.push(job);
  processQueue();
}

async function processQueue() {
  if (processing || jobQueue.length === 0) return;
  processing = true;
  const job = jobQueue.shift();
  try {
    await transcodeToHLS(job);
    console.log('✅ Job done:', job.id);
  } catch (err) {
    console.error('❌ Transcode error for', job.id, err);
  }
  processing = false;
  setImmediate(processQueue);
}

// Upload route
app.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const id = uuidv4();
  const jobDir = path.join(WORK_DIR, id);
  fs.mkdirSync(jobDir, { recursive: true });
  const srcPath = path.join(jobDir, req.file.originalname);
  fs.renameSync(req.file.path, srcPath);

  enqueue({ id, srcPath, jobDir, filename: req.file.originalname });

  res.json({ id, masterUrl: `/hls/${id}/index.m3u8`, status: 'queued' });
});

// Video player route
app.get('/player/:videoId', (req, res) => {
  const { videoId } = req.params;
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Video Player</title>
      <script src="https://cdn.jsdelivr.net/npm/hls.js@latest"></script>
      <style>
        body { font-family: Arial, sans-serif; padding: 20px; }
        video { width: 100%; max-width: 800px; margin-bottom: 10px; }
        select { padding: 5px; font-size: 14px; }
      </style>
    </head>
    <body>
      <video id="video" controls autoplay></video>
      <div>
        <label for="quality">Resolution: </label>
        <select id="quality">
          <option value="-1">Auto</option>
        </select>
      </div>

      <script>
        const video = document.getElementById('video');
        const qualitySelect = document.getElementById('quality');
        const videoSrc = '/hls/${videoId}/index.m3u8';

        if (Hls.isSupported()) {
          const hls = new Hls();
          hls.loadSource(videoSrc);
          hls.attachMedia(video);

          hls.on(Hls.Events.MANIFEST_PARSED, function (event, data) {
            // Populate quality options
            data.levels.forEach((level, i) => {
              const label = level.height + 'p';
              const option = document.createElement('option');
              option.value = i;
              option.textContent = label;
              qualitySelect.appendChild(option);
            });
          });

          qualitySelect.addEventListener('change', function () {
            const value = parseInt(this.value);
            hls.currentLevel = value; // -1 means auto
          });

        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = videoSrc; // For Safari
        }
      </script>
    </body>
    </html>
  `);
});


// Status check route
app.get('/status/:id', (req, res) => {
  const { id } = req.params;
  const ready = fs.existsSync(path.join(WORK_DIR, id, 'index.m3u8'));
  res.json({ id, ready, url: ready ? `/hls/${id}/index.m3u8` : null });
});

app.listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));

// FFmpeg processing
function transcodeToHLS(job) {
  return new Promise(async (resolve, reject) => {
    const { srcPath, jobDir } = job;

    const renditions = [
      { name: '4k', height: 2160, bitrate: '15000k', maxrate: '16050k', bufsize: '22500k' },
      { name: '1440p', height: 1440, bitrate: '8000k', maxrate: '8560k', bufsize: '12000k' },
      { name: '1080p', height: 1080, bitrate: '5000k', maxrate: '5350k', bufsize: '7500k' },
      { name: '720p', height: 720, bitrate: '2800k', maxrate: '2996k', bufsize: '4200k' },
      { name: '480p', height: 480, bitrate: '1400k', maxrate: '1496k', bufsize: '2100k' }
    ];

    try {
      for (const r of renditions) {
        await runFFmpegForRendition(srcPath, jobDir, r);
      }

      // Master playlist
      const master = ['#EXTM3U'];
      for (const r of renditions) {
        const bandwidth = parseInt(r.bitrate) * 1000;
        master.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${Math.round((16 / 9) * r.height)}x${r.height}`);
        master.push(`${r.name}/index.m3u8`);
      }
      fs.writeFileSync(path.join(jobDir, 'index.m3u8'), master.join('\n'));
      resolve();
    } catch (err) {
      reject(err);
    }
  });
}

function runFFmpegForRendition(srcPath, jobDir, r) {
  return new Promise((resolve, reject) => {
    const outDir = path.join(jobDir, r.name);
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

    const segmentPattern = path.join(outDir, 'segment_%03d.ts');
    const playlistPath = path.join(outDir, 'index.m3u8');

    const args = [
      '-y',
      '-i', srcPath,
      '-vf', `scale=-2:${r.height}`,
      '-c:a', 'aac', '-ar', '48000',
      '-c:v', 'libx264', '-profile:v', 'main',
      '-crf', '20', '-g', '48', '-keyint_min', '48',
      '-b:v', r.bitrate, '-maxrate', r.maxrate, '-bufsize', r.bufsize,
      '-hls_time', '4', '-hls_playlist_type', 'vod',
      '-hls_segment_filename', segmentPattern,
      playlistPath
    ];

    console.log(`🎬 Encoding ${r.name}`);
    const ff = spawn('ffmpeg', args, { stdio: 'inherit' });

    ff.on('exit', code => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
    ff.on('error', err => reject(err));
  });
}
