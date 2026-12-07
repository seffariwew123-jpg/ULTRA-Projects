const setupView = document.getElementById('setupView');
const lockedView = document.getElementById('lockedView');
const statusBadge = document.getElementById('statusBadge');
const timerDisplay = document.getElementById('timerDisplay');
let countdownInterval = null;

function pad(num) {
  return String(Math.floor(num)).padStart(2, '0');
}

function renderCountdown(unlockTime) {
  clearInterval(countdownInterval);

  function tick() {
    const remaining = unlockTime - Date.now();
    if (remaining <= 0) {
      clearInterval(countdownInterval);
      chrome.runtime.sendMessage({ action: 'SYNC_RULES' });
      showSetup();
      return;
    }

    const totalSeconds = Math.floor(remaining / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    timerDisplay.textContent = `${pad(days)}:${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }

  tick();
  countdownInterval = setInterval(tick, 1000);
}

function showSetup() {
  setupView.classList.remove('hidden');
  lockedView.classList.add('hidden');
  statusBadge.textContent = 'Inactive';
  statusBadge.classList.remove('active');
}

function showLocked(unlockTime) {
  setupView.classList.add('hidden');
  lockedView.classList.remove('hidden');
  statusBadge.textContent = 'Locked';
  statusBadge.classList.add('active');
  renderCountdown(unlockTime);
}

// Check the status when the popup opens
chrome.storage.local.get(['unlockTime'], (res) => {
  if (res.unlockTime && res.unlockTime > Date.now()) {
    showLocked(res.unlockTime);
  } else {
    showSetup();
  }
});

document.getElementById('btnStart').onclick = () => {
  const dd = parseInt(document.getElementById('dd').value) || 0;
  const hh = parseInt(document.getElementById('hh').value) || 0;
  const mm = parseInt(document.getElementById('mm').value) || 0;
  const ss = parseInt(document.getElementById('ss').value) || 0;

  const totalMs = ((dd * 86400) + (hh * 3600) + (mm * 60) + ss) * 1000;
  if (totalMs <= 0) return;

  const unlockTime = Date.now() + totalMs;
  chrome.storage.local.set({ unlockTime }, () => {
    chrome.runtime.sendMessage({ action: 'SYNC_RULES' });
    showLocked(unlockTime);
  });
};
