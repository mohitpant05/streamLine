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
const UPLOAD_DIR = path.join(__dirname, 'uploads');

// Ensure directories exist
[WORK_DIR, UPLOAD_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const app = express();
app.use(cors());
app.use(express.json());

// Serve static files
app.use('/hls', express.static(WORK_DIR));
app.use(express.static(path.join(__dirname)));

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 2 * 1024 * 1024 * 1024 // 2GB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /mp4|avi|mov|mkv|webm|flv|wmv|mpg|mpeg/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype || extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only video files are allowed'));
        }
    }
});

// Job queue management
const jobQueue = [];
const jobStatus = new Map();
let processing = false;

function enqueue(job) {
    jobQueue.push(job);
    jobStatus.set(job.id, { 
        status: 'queued', 
        progress: 0,
        filename: job.filename,
        createdAt: new Date().toISOString()
    });
    processQueue();
}

async function processQueue() {
    if (processing || jobQueue.length === 0) return;
    processing = true;
    const job = jobQueue.shift();
    
    try {
        jobStatus.set(job.id, { ...jobStatus.get(job.id), status: 'processing' });
        await transcodeToHLS(job);
        jobStatus.set(job.id, { 
            ...jobStatus.get(job.id), 
            status: 'completed',
            progress: 100,
            url: `/hls/${job.id}/index.m3u8`
        });
        console.log('✅ Job completed:', job.id);
    } catch (err) {
        console.error('❌ Transcode error for', job.id, err);
        jobStatus.set(job.id, { 
            ...jobStatus.get(job.id), 
            status: 'failed',
            error: err.message
        });
    }
    
    processing = false;
    setImmediate(processQueue);
}

// Upload endpoint
app.post('/upload', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const id = uuidv4();
    const jobDir = path.join(WORK_DIR, id);
    fs.mkdirSync(jobDir, { recursive: true });
    
    const srcPath = path.join(jobDir, 'source' + path.extname(req.file.originalname));
    fs.renameSync(req.file.path, srcPath);
    
    enqueue({ 
        id, 
        srcPath, 
        jobDir, 
        filename: req.file.originalname,
        fileSize: req.file.size
    });
    
    res.json({ 
        id, 
        masterUrl: `/hls/${id}/index.m3u8`, 
        status: 'queued' 
    });
});

// Status endpoint
app.get('/status/:id', (req, res) => {
    const { id } = req.params;
    const status = jobStatus.get(id);
    
    if (!status) {
        return res.status(404).json({ error: 'Job not found' });
    }
    
    const ready = fs.existsSync(path.join(WORK_DIR, id, 'index.m3u8'));
    
    res.json({ 
        id, 
        ready,
        url: ready ? `/hls/${id}/index.m3u8` : null,
        ...status
    });
});

// Get all videos endpoint
app.get('/api/videos', (req, res) => {
    const videos = [];
    
    if (fs.existsSync(WORK_DIR)) {
        const dirs = fs.readdirSync(WORK_DIR).filter(file => {
            return fs.statSync(path.join(WORK_DIR, file)).isDirectory();
        });
        
        dirs.forEach(id => {
            const status = jobStatus.get(id);
            if (status && status.status === 'completed') {
                videos.push({
                    id,
                    filename: status.filename,
                    url: status.url,
                    createdAt: status.createdAt
                });
            }
        });
    }
    
    res.json(videos);
});

// Video metadata endpoint
app.get('/api/video/:id/metadata', async (req, res) => {
    const { id } = req.params;
    const jobDir = path.join(WORK_DIR, id);
    const metadataFile = path.join(jobDir, 'metadata.json');
    
    if (fs.existsSync(metadataFile)) {
        const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
        res.json(metadata);
    } else {
        res.status(404).json({ error: 'Metadata not found' });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 StreamLine server running at http://localhost:${PORT}`);
    console.log(`📁 Working directory: ${WORK_DIR}`);
});

// FFmpeg transcoding function
async function transcodeToHLS(job) {
    const { srcPath, jobDir, id } = job;
    
    // First, get video metadata
    const metadata = await getVideoMetadata(srcPath);
    fs.writeFileSync(
        path.join(jobDir, 'metadata.json'), 
        JSON.stringify(metadata, null, 2)
    );
    
    // Generate thumbnail
    await generateThumbnail(srcPath, jobDir);
    
    // Define quality renditions based on source video
    const sourceHeight = metadata.height || 1080;
    const renditions = getRenditions(sourceHeight);
    
    // Process each rendition
    let completedRenditions = 0;
    for (const rendition of renditions) {
        await runFFmpegForRendition(srcPath, jobDir, rendition);
        completedRenditions++;
        const progress = Math.round((completedRenditions / renditions.length) * 90);
        jobStatus.set(id, { 
            ...jobStatus.get(id), 
            progress 
        });
    }
    
    // Create master playlist
    await createMasterPlaylist(jobDir, renditions);
    jobStatus.set(id, { ...jobStatus.get(id), progress: 100 });
}

// Get video metadata using ffprobe
function getVideoMetadata(videoPath) {
    return new Promise((resolve, reject) => {
        const args = [
            '-v', 'quiet',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            videoPath
        ];
        
        const ffprobe = spawn('ffprobe', args);
        let output = '';
        
        ffprobe.stdout.on('data', (data) => {
            output += data.toString();
        });
        
        ffprobe.on('close', (code) => {
            if (code === 0) {
                try {
                    const data = JSON.parse(output);
                    const videoStream = data.streams.find(s => s.codec_type === 'video');
                    const audioStream = data.streams.find(s => s.codec_type === 'audio');
                    
                    resolve({
                        duration: parseFloat(data.format.duration),
                        size: parseInt(data.format.size),
                        bitrate: parseInt(data.format.bit_rate),
                        width: videoStream?.width,
                        height: videoStream?.height,
                        fps: eval(videoStream?.r_frame_rate),
                        videoCodec: videoStream?.codec_name,
                        audioCodec: audioStream?.codec_name,
                        format: data.format.format_name
                    });
                } catch (err) {
                    reject(err);
                }
            } else {
                reject(new Error('ffprobe failed'));
            }
        });
    });
}

// Generate thumbnail
function generateThumbnail(videoPath, outputDir) {
    return new Promise((resolve, reject) => {
        const thumbnailPath = path.join(outputDir, 'thumbnail.jpg');
        const args = [
            '-i', videoPath,
            '-ss', '00:00:05',
            '-vframes', '1',
            '-vf', 'scale=320:-1',
            '-y',
            thumbnailPath
        ];
        
        const ffmpeg = spawn('ffmpeg', args);
        
        ffmpeg.on('close', (code) => {
            if (code === 0) {
                resolve(thumbnailPath);
            } else {
                reject(new Error('Thumbnail generation failed'));
            }
        });
    });
}

// Get appropriate renditions based on source video
function getRenditions(sourceHeight) {
    const allRenditions = [
        { name: '4k', height: 2160, bitrate: '15000k', maxrate: '16050k', bufsize: '22500k', audioBitrate: '192k' },
        { name: '1440p', height: 1440, bitrate: '8000k', maxrate: '8560k', bufsize: '12000k', audioBitrate: '192k' },
        { name: '1080p', height: 1080, bitrate: '5000k', maxrate: '5350k', bufsize: '7500k', audioBitrate: '128k' },
        { name: '720p', height: 720, bitrate: '2800k', maxrate: '2996k', bufsize: '4200k', audioBitrate: '128k' },
        { name: '480p', height: 480, bitrate: '1400k', maxrate: '1496k', bufsize: '2100k', audioBitrate: '96k' },
        { name: '360p', height: 360, bitrate: '800k', maxrate: '856k', bufsize: '1200k', audioBitrate: '96k' }
    ];
    
    // Only include renditions that are equal to or smaller than source
    return allRenditions.filter(r => r.height <= sourceHeight);
}

// Run FFmpeg for a specific rendition
function runFFmpegForRendition(srcPath, jobDir, rendition) {
    return new Promise((resolve, reject) => {
        const outDir = path.join(jobDir, rendition.name);
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        
        const segmentPattern = path.join(outDir, 'segment_%03d.ts');
        const playlistPath = path.join(outDir, 'index.m3u8');
        
        const args = [
            '-y',
            '-i', srcPath,
            '-vf', `scale=-2:${rendition.height}`,
            '-c:a', 'aac',
            '-ar', '48000',
            '-b:a', rendition.audioBitrate,
            '-c:v', 'libx264',
            '-profile:v', 'main',
            '-crf', '20',
            '-g', '48',
            '-keyint_min', '48',
            '-sc_threshold', '0',
            '-b:v', rendition.bitrate,
            '-maxrate', rendition.maxrate,
            '-bufsize', rendition.bufsize,
            '-hls_time', '4',
            '-hls_playlist_type', 'vod',
            '-hls_segment_filename', segmentPattern,
            playlistPath
        ];
        
        console.log(`🎬 Encoding ${rendition.name} for job ${path.basename(jobDir)}`);
        const ffmpeg = spawn('ffmpeg', args);
        
        let stderr = '';
        ffmpeg.stderr.on('data', (data) => {
            stderr += data.toString();
        });
        
        ffmpeg.on('exit', (code) => {
            if (code === 0) {
                resolve();
            } else {
                console.error(`FFmpeg stderr for ${rendition.name}:`, stderr);
                reject(new Error(`FFmpeg exited with code ${code}`));
            }
        });
        
        ffmpeg.on('error', (err) => {
            reject(err);
        });
    });
}

// Create master playlist
async function createMasterPlaylist(jobDir, renditions) {
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
    
    for (const rendition of renditions) {
        const bandwidth = parseInt(rendition.bitrate) * 1000;
        const resolution = `${Math.round((16 / 9) * rendition.height)}x${rendition.height}`;
        
        lines.push(
            `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${resolution},NAME="${rendition.name}"`,
            `${rendition.name}/index.m3u8`
        );
    }
    
    fs.writeFileSync(path.join(jobDir, 'index.m3u8'), lines.join('\n'));
}

// Cleanup old files periodically (optional)
setInterval(() => {
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    const now = Date.now();
    
    if (fs.existsSync(WORK_DIR)) {
        fs.readdirSync(WORK_DIR).forEach(dir => {
            const dirPath = path.join(WORK_DIR, dir);
            const stat = fs.statSync(dirPath);
            
            if (stat.isDirectory() && (now - stat.mtimeMs) > maxAge) {
                // Remove old directories
                fs.rmSync(dirPath, { recursive: true, force: true });
                jobStatus.delete(dir);
                console.log(`🗑️  Cleaned up old job: ${dir}`);
            }
        });
    }
}, 60 * 60 * 1000); // Run every hour
