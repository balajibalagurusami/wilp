(() => {
  if (window.__gazeTrailInjected) return;
  window.__gazeTrailInjected = true;

  // --- Default Configuration ---
  const config = {
    enabled: false,
    mode: 'camera', // 'camera' | 'cursor'
    color: '#00f0ff',
    smoothing: 0.18,
    trailLength: 24,
  };

  // --- State ---
  let targetX = window.innerWidth / 2;
  let targetY = window.innerHeight / 2;
  let currentX = targetX;
  let currentY = targetY;
  let trail = [];
  let rafId = null;

  // Camera tracking state
  let stream = null;
  let video = null;
  let procCanvas = null;
  let procCtx = null;
  let prevFrame = null;
  let cameraActive = false;

  // --- Fullscreen Overlay Canvas ---
  const canvas = document.createElement('canvas');
  canvas.id = 'gaze-trail-overlay';
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    pointerEvents: 'none',
    zIndex: '2147483646',
    display: 'none',
  });
  document.documentElement.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  // --- Status Toast ---
  function showToast(message, isError = false) {
    const existing = document.getElementById('gaze-trail-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'gaze-trail-toast';
    toast.textContent = message;
    Object.assign(toast.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      padding: '8px 14px',
      borderRadius: '8px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '12px',
      fontWeight: '600',
      color: '#ffffff',
      background: isError ? 'rgba(217, 119, 6, 0.92)' : 'rgba(16, 185, 129, 0.92)',
      boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'opacity 0.35s ease',
    });
    document.documentElement.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 400);
    }, 3000);
  }

  // --- Cursor Fallback Listener ---
  function onPointerMove(e) {
    if (config.mode === 'cursor' || !cameraActive) {
      targetX = e.clientX;
      targetY = e.clientY;
    }
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  // --- Camera Motion / Centroid Tracking (CSP-safe) ---
  async function startCamera() {
    if (cameraActive) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('GazeTracker: Camera API unavailable — using cursor', true);
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 160 },
          height: { ideal: 120 },
          facingMode: 'user',
        },
        audio: false,
      });

      video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      procCanvas = document.createElement('canvas');
      procCanvas.width = 64;
      procCanvas.height = 48;
      procCtx = procCanvas.getContext('2d', { willReadFrequently: true });
      prevFrame = null;

      cameraActive = true;
      showToast('GazeTracker: Camera Active');
    } catch (err) {
      cameraActive = false;
      showToast('GazeTracker: Camera blocked on this site — using cursor', true);
    }
  }

  function stopCamera() {
    cameraActive = false;
    prevFrame = null;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (video) {
      video.srcObject = null;
      video = null;
    }
  }

  function updateFromCamera() {
    if (!cameraActive || !video || video.readyState < 2) return;

    const w = procCanvas.width;
    const h = procCanvas.height;

    // Mirror horizontally so moving right moves dot right
    procCtx.save();
    procCtx.scale(-1, 1);
    procCtx.drawImage(video, -w, 0, w, h);
    procCtx.restore();

    const frame = procCtx.getImageData(0, 0, w, h).data;

    if (prevFrame) {
      let sumX = 0;
      let sumY = 0;
      let weightSum = 0;
      const threshold = 22;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const diff =
            Math.abs(frame[i] - prevFrame[i]) +
            Math.abs(frame[i + 1] - prevFrame[i + 1]) +
            Math.abs(frame[i + 2] - prevFrame[i + 2]);

          if (diff > threshold) {
            sumX += x * diff;
            sumY += y * diff;
            weightSum += diff;
          }
        }
      }

      if (weightSum > 600) {
        const normX = sumX / weightSum / w;
        const normY = sumY / weightSum / h;
        targetX = Math.max(0, Math.min(window.innerWidth, normX * window.innerWidth));
        targetY = Math.max(0, Math.min(window.innerHeight, normY * window.innerHeight));
      }
    }

    prevFrame = new Uint8ClampedArray(frame);
  }

  // --- Render Loop ---
  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16) || 0;
    const g = parseInt(clean.substring(2, 4), 16) || 240;
    const b = parseInt(clean.substring(4, 6), 16) || 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function render() {
    if (!config.enabled) {
      rafId = null;
      return;
    }

    if (config.mode === 'camera' && cameraActive) {
      updateFromCamera();
    }

    // EMA Smoothing
    const s = Math.max(0.03