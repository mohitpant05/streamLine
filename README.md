# StreamLine - Advanced Video Streaming Platform

A modern, feature-rich video upload and streaming application that automatically converts videos to multiple resolutions using HLS (HTTP Live Streaming) for adaptive bitrate streaming.

## Features

### 🎥 Video Upload & Processing
- **Drag & Drop Upload**: Intuitive drag-and-drop interface for video uploads
- **Multiple Format Support**: Supports MP4, MOV, AVI, MKV, WebM, FLV, WMV, MPG, MPEG
- **File Size Limit**: Up to 2GB per video
- **Progress Tracking**: Real-time upload progress with visual feedback
- **Automatic Transcoding**: Converts videos to multiple resolutions automatically

### 📺 Advanced Video Player
- **Adaptive Bitrate Streaming**: Automatically adjusts quality based on network conditions
- **Resolution Selector**: Manual resolution selection (360p, 480p, 720p, 1080p, 1440p, 4K)
- **Real-time Statistics**: Shows current resolution, bitrate, and buffer status
- **HLS.js Integration**: Industry-standard video streaming technology
- **Cross-browser Support**: Works on all modern browsers

### 🎨 Modern UI/UX
- **Dark Theme**: Eye-friendly dark interface
- **Responsive Design**: Works seamlessly on desktop and mobile devices
- **Gradient Accents**: Beautiful purple gradient design elements
- **Smooth Animations**: Polished transitions and hover effects
- **Status Indicators**: Clear visual feedback for all operations

### 📊 Video Management
- **Video History**: Keeps track of all uploaded videos
- **Local Storage**: Persists video list across sessions
- **Metadata Extraction**: Automatically extracts video information
- **Thumbnail Generation**: Creates preview thumbnails for videos
- **Auto-cleanup**: Removes old files after 24 hours to save space

## Technical Stack

- **Frontend**: HTML5, CSS3, JavaScript (ES6+)
- **Backend**: Node.js, Express.js
- **Video Processing**: FFmpeg, FFprobe
- **Streaming**: HLS (HTTP Live Streaming)
- **File Upload**: Multer
- **UI Framework**: Custom CSS with Inter font

## Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd streamLine
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Install FFmpeg** (if not already installed):
   - **Ubuntu/Debian**: `sudo apt-get install ffmpeg`
   - **macOS**: `brew install ffmpeg`
   - **Windows**: Download from [ffmpeg.org](https://ffmpeg.org/download.html)

4. **Start the server**:
   ```bash
   npm start
   ```

5. **Open in browser**:
   Navigate to `http://localhost:3000`

## Usage

1. **Upload a Video**:
   - Click the upload area or drag and drop a video file
   - Click "Upload Video" to start processing
   - Wait for the transcoding to complete (this may take a few minutes)

2. **Watch Videos**:
   - Videos automatically play after processing
   - Use the resolution selector to change quality
   - Monitor streaming statistics in real-time

3. **Browse History**:
   - Previously uploaded videos appear in the "Recent Videos" section
   - Click "Play" to watch any video again

4. **Direct Video Player**:
   - Navigate to `http://localhost:3001/player.html`
   - Enter a video ID (e.g., `d8d466dd-679f-472f-bd16-1bef8e569e2c`)
   - Or use direct URL: `http://localhost:3001/player.html?id=YOUR_VIDEO_ID`
   - Features YouTube-like player with 2MB buffer size
   - Shows video metadata and streaming statistics

## Configuration

Create a `.env` file in the root directory to customize settings:

```env
PORT=3000                    # Server port
WORK_DIR=./hls              # Directory for processed videos
```

## API Endpoints

- `POST /upload` - Upload a new video
- `GET /status/:id` - Check processing status
- `GET /api/videos` - Get all processed videos
- `GET /api/video/:id/metadata` - Get video metadata
- `GET /hls/:id/index.m3u8` - Stream video playlist

## Resolution Options

The system automatically generates appropriate resolutions based on the source video:

| Resolution | Bitrate | Use Case |
|------------|---------|----------|
| 360p | 800 Kbps | Mobile on slow connections |
| 480p | 1.4 Mbps | Mobile on 3G/4G |
| 720p | 2.8 Mbps | Standard HD |
| 1080p | 5 Mbps | Full HD |
| 1440p | 8 Mbps | 2K displays |
| 2160p (4K) | 15 Mbps | 4K displays |

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 11+
- Edge 79+
- Opera 47+

## Performance Tips

1. **Server Requirements**:
   - Minimum 2GB RAM
   - Multi-core CPU recommended for faster transcoding
   - SSD storage for better I/O performance

2. **Network**:
   - Minimum 10 Mbps upload for smooth streaming
   - Higher bandwidth for 4K content

3. **Video Optimization**:
   - Use H.264 codec for best compatibility
   - Keep source videos under 1GB for faster processing

## Troubleshooting

### Video won't upload
- Check file format is supported
- Ensure file size is under 2GB
- Verify server has write permissions

### Playback issues
- Check browser console for errors
- Ensure FFmpeg is properly installed
- Verify HLS files were generated correctly

### Slow processing
- Processing time depends on video length and resolution
- Consider using lower resolution source videos
- Check CPU usage during transcoding

## License

MIT License - feel free to use this project for personal or commercial purposes.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Acknowledgments

- [HLS.js](https://github.com/video-dev/hls.js/) for video streaming
- [FFmpeg](https://ffmpeg.org/) for video processing
- [Express.js](https://expressjs.com/) for the web framework
