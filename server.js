import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load action config
const actionsConfig = JSON.parse(
  readFileSync(join(__dirname, 'config', 'actions.json'), 'utf-8')
);

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.static(join(__dirname, 'public')));
app.use('/videos', express.static(join(__dirname, 'videos')));
app.use('/audio', express.static(join(__dirname, 'audio')));

// State
let tiktokConnection = null;
let isConnected = false;
let actionQueue = [];
let currentAction = null;

// Priority queue management
function addToQueue(action) {
  actionQueue.push(action);
  // Sort by priority (higher = more important)
  actionQueue.sort((a, b) => b.priority - a.priority);
  // Limit queue size
  if (actionQueue.length > actionsConfig.settings.actionQueueMaxSize) {
    actionQueue = actionQueue.slice(0, actionsConfig.settings.actionQueueMaxSize);
  }
  io.emit('queueUpdate', { queue: actionQueue, current: currentAction });
}

function getNextAction() {
  if (actionQueue.length > 0) {
    return actionQueue.shift();
  }
  return getRandomIdle();
}

function getRandomIdle() {
  const idles = actionsConfig.idles;
  const totalWeight = idles.reduce((sum, idle) => sum + idle.weight, 0);
  let random = Math.random() * totalWeight;

  for (const idle of idles) {
    random -= idle.weight;
    if (random <= 0) {
      return {
        type: 'idle',
        video: idle.video,
        priority: 0,
        description: ''
      };
    }
  }
  return { type: 'idle', video: idles[0].video, priority: 0 };
}

// TikTok connection
async function connectToTikTok(username) {
  if (tiktokConnection) {
    tiktokConnection.disconnect();
  }

  tiktokConnection = new TikTokLiveConnection(username);

  try {
    const state = await tiktokConnection.connect();
    isConnected = true;
    console.log(`✅ Connected to @${username} (Room ID: ${state.roomId})`);
    io.emit('connected', { username, roomId: state.roomId });

    // Gift events
    tiktokConnection.on(WebcastEvent.GIFT, (data) => {
      console.log(`🎁 ${data.uniqueId} sent ${data.giftName} x${data.repeatCount}`);

      // Only process when streak ends or for non-streak gifts
      if (data.giftType === 1 && !data.repeatEnd) {
        // Streak in progress - just update UI
        io.emit('giftStreak', {
          username: data.uniqueId,
          giftName: data.giftName,
          count: data.repeatCount
        });
        return;
      }

      const giftConfig = actionsConfig.gifts[data.giftName] || actionsConfig.defaultGift;
      addToQueue({
        type: 'gift',
        giftName: data.giftName,
        username: data.uniqueId,
        count: data.repeatCount || 1,
        video: giftConfig.video,
        audio: giftConfig.audio,
        priority: giftConfig.priority * (data.repeatCount || 1),
        description: giftConfig.description,
        timestamp: Date.now()
      });
    });

    // Chat events
    tiktokConnection.on(WebcastEvent.CHAT, (data) => {
      console.log(`💬 ${data.uniqueId}: ${data.comment}`);
      io.emit('chat', {
        username: data.uniqueId,
        message: data.comment
      });
    });

    // Follow events
    tiktokConnection.on(WebcastEvent.FOLLOW, (data) => {
      console.log(`➕ ${data.uniqueId} followed!`);
      const eventConfig = actionsConfig.events.follow;
      addToQueue({
        type: 'follow',
        username: data.uniqueId,
        video: eventConfig.video,
        audio: eventConfig.audio,
        priority: eventConfig.priority,
        description: eventConfig.description,
        timestamp: Date.now()
      });
    });

    // Share events
    tiktokConnection.on(WebcastEvent.SHARE, (data) => {
      console.log(`📤 ${data.uniqueId} shared!`);
      const eventConfig = actionsConfig.events.share;
      addToQueue({
        type: 'share',
        username: data.uniqueId,
        video: eventConfig.video,
        audio: eventConfig.audio,
        priority: eventConfig.priority,
        description: eventConfig.description,
        timestamp: Date.now()
      });
    });

    // Viewer count
    tiktokConnection.on(WebcastEvent.ROOM_USER, (data) => {
      io.emit('viewerCount', { count: data.viewerCount });
    });

    // Disconnection
    tiktokConnection.on(WebcastEvent.DISCONNECT, () => {
      console.log('❌ Disconnected from TikTok');
      isConnected = false;
      io.emit('disconnected');
    });

  } catch (err) {
    console.error('Failed to connect:', err.message);
    io.emit('error', { message: err.message });
    throw err;
  }
}

// Socket.IO handlers
io.on('connection', (socket) => {
  console.log('🔌 Client connected');

  socket.emit('status', {
    isConnected,
    queue: actionQueue,
    current: currentAction
  });

  socket.on('connect_tiktok', async (data) => {
    try {
      await connectToTikTok(data.username);
    } catch (err) {
      socket.emit('error', { message: err.message });
    }
  });

  socket.on('disconnect_tiktok', () => {
    if (tiktokConnection) {
      tiktokConnection.disconnect();
      isConnected = false;
      io.emit('disconnected');
    }
  });

  socket.on('requestNextAction', () => {
    currentAction = getNextAction();
    io.emit('playAction', currentAction);
    io.emit('queueUpdate', { queue: actionQueue, current: currentAction });
  });

  socket.on('actionComplete', () => {
    currentAction = null;
  });

  // Test events for development
  socket.on('testGift', (data) => {
    const giftConfig = actionsConfig.gifts[data.giftName] || actionsConfig.defaultGift;
    addToQueue({
      type: 'gift',
      giftName: data.giftName,
      username: data.username || 'TestUser',
      count: data.count || 1,
      video: giftConfig.video,
      audio: giftConfig.audio,
      priority: giftConfig.priority,
      description: giftConfig.description,
      timestamp: Date.now()
    });
  });
});

// API endpoints
app.get('/api/config', (req, res) => {
  res.json(actionsConfig);
});

app.get('/api/status', (req, res) => {
  res.json({
    isConnected,
    queueLength: actionQueue.length,
    currentAction
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 MoeiLive server running on http://localhost:${PORT}`);
  console.log(`📺 Open the player at http://localhost:${PORT}`);
});
