// MoeiLive NPC Player with True Double Buffering and Audio Support

class MoeiPlayer {
  constructor() {
    this.socket = io();
    this.videoA = document.getElementById('video-a');
    this.videoB = document.getElementById('video-b');
    this.activeVideo = this.videoA;
    this.nextVideo = this.videoB;
    this.isPlaying = false;
    this.config = null;
    this.pendingAction = null;
    this.isPreloading = false;

    // Audio state
    this.audioEnabled = false;
    this.currentAudio = null;

    this.initElements();
    this.initSocket();
    this.initEventListeners();
    this.checkOBSMode();
    this.loadConfig();
  }

  initElements() {
    this.elements = {
      connectBtn: document.getElementById('btn-connect'),
      disconnectBtn: document.getElementById('btn-disconnect'),
      usernameInput: document.getElementById('tiktok-username'),
      connectionStatus: document.getElementById('connection-status'),
      statusText: document.querySelector('.status-text'),
      viewerCount: document.getElementById('viewer-count'),
      viewerNumber: document.getElementById('viewer-number'),
      currentAction: document.getElementById('current-action-text'),
      actionQueue: document.getElementById('action-queue'),
      chatMessages: document.getElementById('chat-messages'),
      giftOverlay: document.getElementById('gift-overlay'),
      actionOverlay: document.getElementById('action-overlay'),
      actionText: document.querySelector('.action-text'),
      enableSoundBtn: document.getElementById('btn-enable-sound'),
      soundStatus: document.getElementById('sound-status')
    };
  }

  initSocket() {
    this.socket.on('connect', () => {
      console.log('Connected to server');
    });

    this.socket.on('status', (data) => {
      if (data.isConnected) {
        this.setConnected(true);
      }
      this.updateQueue(data.queue);
    });

    this.socket.on('connected', (data) => {
      this.setConnected(true, data.username);
    });

    this.socket.on('disconnected', () => {
      this.setConnected(false);
    });

    this.socket.on('error', (data) => {
      console.error('Error:', data.message);
    });

    this.socket.on('playAction', (action) => {
      this.handlePlayAction(action);
    });

    this.socket.on('queueUpdate', (data) => {
      this.updateQueue(data.queue);
    });

    this.socket.on('giftStreak', (data) => {
      this.showGiftNotification(data.username, data.giftName, data.count);
    });

    this.socket.on('chat', (data) => {
      this.addChatMessage(data.username, data.message);
    });

    this.socket.on('viewerCount', (data) => {
      this.elements.viewerNumber.textContent = data.count;
      this.elements.viewerCount.classList.remove('hidden');
    });
  }

  initEventListeners() {
    this.elements.connectBtn.addEventListener('click', () => {
      const username = this.elements.usernameInput.value.trim().replace('@', '');
      if (username) {
        this.socket.emit('connect_tiktok', { username });
      }
    });

    this.elements.disconnectBtn.addEventListener('click', () => {
      this.socket.emit('disconnect_tiktok');
    });

    this.elements.usernameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.elements.connectBtn.click();
      }
    });

    // Enable sound button
    if (this.elements.enableSoundBtn) {
      this.elements.enableSoundBtn.addEventListener('click', () => {
        this.enableAudio();
      });
    }

    document.querySelectorAll('.test-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const giftName = btn.dataset.gift;
        this.socket.emit('testGift', { giftName, username: 'TestUser' });
      });
    });

    // Panel toggle
    const panelToggle = document.getElementById('panel-toggle');
    if (panelToggle) {
      panelToggle.addEventListener('click', () => {
        document.body.classList.toggle('panel-open');
      });
    }

    // Video ended handlers
    this.videoA.addEventListener('ended', () => this.onVideoEnded(this.videoA));
    this.videoB.addEventListener('ended', () => this.onVideoEnded(this.videoB));

    // Preload when video is near end
    this.videoA.addEventListener('timeupdate', () => this.checkPreload(this.videoA));
    this.videoB.addEventListener('timeupdate', () => this.checkPreload(this.videoB));

    // When next video is ready to play
    this.videoA.addEventListener('canplaythrough', () => this.onCanPlay(this.videoA));
    this.videoB.addEventListener('canplaythrough', () => this.onCanPlay(this.videoB));
  }

  enableAudio() {
    this.audioEnabled = true;
    console.log('Audio enabled');

    // Update UI
    if (this.elements.enableSoundBtn) {
      this.elements.enableSoundBtn.classList.add('hidden');
    }
    if (this.elements.soundStatus) {
      this.elements.soundStatus.classList.remove('hidden');
      this.elements.soundStatus.textContent = 'Sound ON';
      this.elements.soundStatus.classList.add('sound-on');
    }

    // Play a silent audio to unlock audio context
    const silentAudio = new Audio('data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA');
    silentAudio.play().catch(() => {});
  }

  getAudioPath(action) {
    if (!action.audio) return null;

    if (action.type === 'idle') {
      return `/audio/idles/${action.audio}`;
    } else if (action.type === 'gift') {
      return `/audio/gifts/${action.audio}`;
    } else {
      return `/audio/events/${action.audio}`;
    }
  }

  playAudio(action) {
    if (!this.audioEnabled || !action.audio) return;

    // Stop current audio if playing
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
    }

    const audioPath = this.getAudioPath(action);
    if (!audioPath) return;

    this.currentAudio = new Audio(audioPath);
    this.currentAudio.play().catch(err => {
      console.log('Audio play failed:', err.message);
    });
  }

  stopAudio() {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
  }

  onVideoEnded(video) {
    if (video !== this.activeVideo) return;

    this.hideOverlays();
    this.stopAudio();
    this.socket.emit('actionComplete');

    // If next video is ready, swap immediately
    if (this.pendingAction && this.nextVideo.readyState >= 3) {
      this.swapAndPlay();
    } else {
      // Request next action
      this.isPlaying = false;
      this.socket.emit('requestNextAction');
    }
  }

  onCanPlay(video) {
    // If this is the preloaded next video and current video ended, swap now
    if (video === this.nextVideo && this.pendingAction && !this.isPlaying) {
      this.swapAndPlay();
    }
  }

  checkPreload(video) {
    if (video !== this.activeVideo) return;
    if (!video.duration || this.isPreloading || this.pendingAction) return;

    const remaining = video.duration - video.currentTime;
    // Start preloading 1.5 seconds before end
    if (remaining < 1.5 && remaining > 0) {
      this.isPreloading = true;
      this.socket.emit('requestNextAction');
    }
  }

  handlePlayAction(action) {
    if (!action || !action.video) {
      this.isPreloading = false;
      setTimeout(() => this.socket.emit('requestNextAction'), 100);
      return;
    }

    const videoPath = this.getVideoPath(action);

    // If currently playing, preload into next video
    if (this.isPlaying) {
      this.pendingAction = action;
      this.nextVideo.src = videoPath;
      this.nextVideo.load();
      this.isPreloading = false;
    } else {
      // Not playing - play immediately on active video
      this.playNow(action, videoPath);
    }
  }

  playNow(action, videoPath) {
    this.isPlaying = true;
    this.isPreloading = false;
    this.pendingAction = null;

    this.activeVideo.src = videoPath;
    this.activeVideo.load();

    const playPromise = this.activeVideo.play();
    if (playPromise) {
      playPromise.catch(err => {
        console.error('Play error:', err);
        this.isPlaying = false;
        setTimeout(() => this.socket.emit('requestNextAction'), 300);
      });
    }

    // Play audio for this action
    this.playAudio(action);

    this.showActionOverlays(action);
    this.updateCurrentActionDisplay(action);
  }

  swapAndPlay() {
    const action = this.pendingAction;
    this.pendingAction = null;

    // Swap visibility
    this.activeVideo.classList.remove('active');
    this.activeVideo.classList.add('hidden');
    this.activeVideo.pause();

    this.nextVideo.classList.remove('hidden');
    this.nextVideo.classList.add('active');

    // Swap references
    const temp = this.activeVideo;
    this.activeVideo = this.nextVideo;
    this.nextVideo = temp;

    // Play
    this.isPlaying = true;
    this.isPreloading = false;

    const playPromise = this.activeVideo.play();
    if (playPromise) {
      playPromise.catch(err => console.error('Play error on swap:', err));
    }

    // Play audio for this action
    this.playAudio(action);

    this.showActionOverlays(action);
    this.updateCurrentActionDisplay(action);
  }

  getVideoPath(action) {
    if (action.type === 'idle') {
      return `/videos/idles/${action.video}`;
    } else if (action.type === 'gift') {
      return `/videos/gifts/${action.video}`;
    } else {
      return `/videos/events/${action.video}`;
    }
  }

  showActionOverlays(action) {
    if (action.type !== 'idle') {
      if (action.username) {
        this.showGiftNotification(
          action.username,
          action.giftName || action.type,
          action.count || 1
        );
      }
      if (action.description) {
        this.showActionText(action.description);
      }
    }
  }

  updateCurrentActionDisplay(action) {
    this.elements.currentAction.textContent = action.type === 'idle'
      ? `Idle: ${action.video}`
      : `${action.type}: ${action.giftName || action.type}`;
  }

  async loadConfig() {
    try {
      const response = await fetch('/api/config');
      this.config = await response.json();
      console.log('Config loaded');
      this.socket.emit('requestNextAction');
    } catch (err) {
      console.error('Failed to load config:', err);
    }
  }

  checkOBSMode() {
    const params = new URLSearchParams(window.location.search);
    // Always remove first (in case of cached state)
    document.body.classList.remove('obs-mode');
    // Only add if explicitly requested
    if (params.get('obs') === '1') {
      document.body.classList.add('obs-mode');
    }
    console.log('OBS mode:', params.get('obs') === '1');
  }

  setConnected(connected, username = '') {
    const status = this.elements.connectionStatus;
    const statusText = this.elements.statusText;

    if (connected) {
      status.className = 'status-connected';
      statusText.textContent = `@${username}`;
      this.elements.connectBtn.classList.add('hidden');
      this.elements.disconnectBtn.classList.remove('hidden');
      this.elements.usernameInput.disabled = true;
    } else {
      status.className = 'status-disconnected';
      statusText.textContent = 'Disconnected';
      this.elements.connectBtn.classList.remove('hidden');
      this.elements.disconnectBtn.classList.add('hidden');
      this.elements.usernameInput.disabled = false;
      this.elements.viewerCount.classList.add('hidden');
    }
  }

  updateQueue(queue) {
    const queueEl = this.elements.actionQueue;
    queueEl.innerHTML = '';

    if (queue && queue.length > 0) {
      queue.forEach(action => {
        const li = document.createElement('li');
        li.innerHTML = `
          <span>${action.type}: ${action.giftName || action.type}</span>
          <span class="priority">P${action.priority}</span>
        `;
        queueEl.appendChild(li);
      });
    } else {
      queueEl.innerHTML = '<li style="color: #666;">Queue empty</li>';
    }
  }

  showGiftNotification(username, giftName, count) {
    const overlay = this.elements.giftOverlay;
    overlay.querySelector('.gift-username').textContent = `@${username}`;
    overlay.querySelector('.gift-name').textContent = giftName;
    overlay.querySelector('.gift-count').textContent = count > 1 ? `x${count}` : '';
    overlay.classList.remove('hidden');

    setTimeout(() => overlay.classList.add('hidden'), 3000);
  }

  showActionText(text) {
    this.elements.actionText.textContent = text;
    this.elements.actionOverlay.classList.remove('hidden');
  }

  hideOverlays() {
    this.elements.actionOverlay.classList.add('hidden');
  }

  addChatMessage(username, message) {
    const chatEl = this.elements.chatMessages;
    const li = document.createElement('li');
    li.innerHTML = `<span class="chat-user">@${username}:</span> ${this.escapeHtml(message)}`;
    chatEl.appendChild(li);

    while (chatEl.children.length > 50) {
      chatEl.removeChild(chatEl.firstChild);
    }
    chatEl.parentElement.scrollTop = chatEl.parentElement.scrollHeight;
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.moeiPlayer = new MoeiPlayer();
});
