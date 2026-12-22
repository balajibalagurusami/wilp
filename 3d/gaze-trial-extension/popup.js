document.addEventListener('DOMContentLoaded', () => {
  const toggleBtn = document.getElementById('toggleBtn');
  const modeCameraBtn = document.getElementById('modeCamera');
  const modeCursorBtn = document.getElementById('modeCursor');
  const colorPicker = document.getElementById('colorPicker');
  const smoothingSlider = document.getElementById('smoothingSlider');
  const smoothingVal = document.getElementById('smoothingVal');

  const state = {
    enabled: false,
    mode: 'camera', // 'camera' | 'cursor'
    color: '#00f0ff',
    smoothing: 0.18,
  };

  function updateUI() {
    if (toggleBtn) {
      toggleBtn.textContent = state.enabled ? 'Disable Trail' : 'Enable Trail';
      toggleBtn.classList.toggle('active', state.enabled);
    }
    if (modeCameraBtn && modeCursorBtn) {
      modeCameraBtn.classList.toggle('active', state.mode === 'camera');
      modeCursorBtn.classList.toggle('active', state.mode === 'cursor');
    }
    if (colorPicker) colorPicker.value = state.color;
    if (smoothingSlider) smoothingSlider.value = String(state.smoothing);
    if (smoothingVal) smoothingVal.textContent = Number(state.smoothing).toFixed(2);
  }

  function saveAndSync() {
    chrome.storage.sync.set(state);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'UPDATE_CONFIG',
          payload: { ...state },
        }).catch(() => {
          // Content script may not be injected on chrome:// or restricted pages
        });
      }
    });
  }

  // Load saved config
  chrome.storage.sync.get(['enabled', 'mode', 'color', 'smoothing'], (data) => {
    if (typeof data.enabled === 'boolean') state.enabled = data.enabled;
    if (data.mode === 'camera' || data.mode === 'cursor') state.mode = data.mode;
    if (data.color) state.color = data.color;
    if (typeof data.smoothing === 'number') state.smoothing = data.smoothing;
    updateUI();
  });

  // Event Listeners
  toggleBtn?.addEventListener('click', () => {
    state.enabled = !state.enabled;
    updateUI();
    saveAndSync();
  });

  modeCameraBtn?.addEventListener('click', () => {
    state.mode = 'camera';
    updateUI();
    saveAndSync();
  });

  modeCursorBtn?.addEventListener('click', () => {
    state.mode = 'cursor';
    updateUI();
    saveAndSync();
  });

  colorPicker?.addEventListener('input', (e) => {
    state.color = e.target.value;
    saveAndSync();
  });

  smoothingSlider?.addEventListener('input', (e) => {
    state.smoothing = parseFloat(e.target.value);
    if (smoothingVal) smoothingVal.textContent = state.smoothing.toFixed(2);
    saveAndSync();
  });
});