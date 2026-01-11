# น้องเหมย NPC Live (MoeiLive)

TikTok NPC Live Streaming System - Generate AI virtual idol responses to TikTok gifts and events.

## Quick Start

```bash
npm install
npm start
```

Open http://localhost:3000 in your browser.

## Video Files Setup

Place your generated น้องเหมย videos in the following folders:

```
videos/
├── gifts/           # Gift reaction videos
│   ├── rose.mp4
│   ├── icecream.mp4
│   ├── heart.mp4
│   ├── tiktok.mp4
│   ├── drama.mp4
│   ├── galaxy.mp4
│   ├── universe.mp4
│   ├── lion.mp4
│   └── default_gift.mp4
│
├── idles/           # Idle animation loops
│   ├── idle1.mp4
│   ├── idle2.mp4
│   ├── idle3.mp4
│   ├── idle4.mp4
│   ├── idle_dance1.mp4
│   └── idle_wave.mp4
│
└── events/          # Event reaction videos
    ├── follow.mp4
    ├── share.mp4
    └── welcome.mp4
```

## Video Recommendations

- **Format**: MP4 (H.264)
- **Resolution**: 1080x1920 (vertical) or 1920x1080 (horizontal)
- **Duration**:
  - Gifts: 3-8 seconds
  - Idles: 5-15 seconds (will loop)
  - Events: 3-5 seconds
- **Background**: Transparent (WebM) or solid color for green screen

## OBS Setup

1. Add a **Browser Source** in OBS
2. URL: `http://localhost:3000?obs=1`
3. Width: 1920, Height: 1080 (or your stream resolution)
4. Check "Shutdown source when not visible"
5. Check "Refresh browser when scene becomes active"

The `?obs=1` parameter hides the control panel for a clean display.

## Configuration

Edit `config/actions.json` to customize:

- **gifts**: Map TikTok gift names to videos
- **idles**: Define idle animations with weights
- **events**: Map events (follow, share) to videos
- **settings**: Adjust timing and queue behavior

### Adding New Gifts

```json
{
  "gifts": {
    "Gift Name": {
      "video": "filename.mp4",
      "priority": 5,
      "description": "ขอบคุณค่ะ"
    }
  }
}
```

**Priority levels:**
- 1-2: Common gifts (Rose, Heart)
- 3-5: Medium gifts (TikTok, Drama)
- 8-10: Premium gifts (Galaxy, Lion)
- 15+: Special gifts (Universe)

## Usage

1. Start the server: `npm start`
2. Open the web player
3. Enter your TikTok username (must be currently LIVE)
4. Click Connect
5. Use test buttons to verify videos work
6. Add Browser Source to OBS

## API Endpoints

- `GET /api/config` - Get current configuration
- `GET /api/status` - Get connection status

## Development

```bash
npm run dev  # Auto-restart on file changes
```

## Troubleshooting

**"Failed to connect" error:**
- Make sure you're currently live on TikTok
- Username should be without @ symbol
- TikTok may rate limit connections

**Videos not playing:**
- Check browser console for errors
- Verify video files exist in correct folders
- Check video format compatibility

**No gifts received:**
- Verify you're connected (green status)
- TikTok connection may take a few seconds
- Test with the test buttons first
