import express from 'express';
import multer from 'multer';
import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import cors from 'cors';
import path from 'path';

const app = express();
const upload = multer({ dest: 'uploads/' });
app.use(cors());

// Upload endpoint
app.post('/upload', upload.single('file'), (req, res) => {
  const file = req.file;
  const videoId = Date.now().toString();
  const outputDir = `hls/${videoId}`;
  fs.mkdirSync(outputDir, { recursive: true });

  ffmpeg(file.path)
    .outputOptions([
      '-profile:v baseline',
      '-level 3.0',
      '-start_number 0',
      '-hls_time 10',
      '-hls_list_size 0',
      '-f hls'
    ])
    .output(`${outputDir}/index.m3u8`)
    .on('end', () => {
      fs.unlinkSync(file.path);
      res.json({ videoId });
    })
    .run();
});

// Serve HLS files
app.use('/hls', express.static(path.join(process.cwd(), 'hls')));

// Player page
app.get('/player/:videoId', (req, res) => {
  const { videoId } = req.params;
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Video Player</title>
      <script src="https://cdn.jsdelivr.net/npm/hls.js@latest"></script>
    </head>
    <body>
      <video id="video" controls autoplay style="width:100%;max-width:800px;"></video>
      <script>
        const video = document.getElementById('video');
        const videoSrc = '/hls/${videoId}/index.m3u8';
        if (Hls.isSupported()) {
          const hls = new Hls();
          hls.loadSource(videoSrc);
          hls.attachMedia(video);
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = videoSrc;
        }
      </script>
    </body>
    </html>
  `);
});

app.listen(4000, () => console.log('Server running on port 4000'));