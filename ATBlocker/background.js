async function syncBlockRules() {
  const { unlockTime } = await chrome.storage.local.get(['unlockTime']);
  const isLocked = unlockTime && unlockTime > Date.now();

  const rules = await fetch(chrome.runtime.getURL('rules.json')).then(r => r.json());
  const ruleIds = rules.map(r => r.id);

  if (isLocked) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: ruleIds,
      addRules: rules
    });
  } else {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: ruleIds
    });
  }
}

// Run the check during installation, browser startup, and when receiving a popup message
chrome.runtime.onInstalled.addListener(syncBlockRules);
chrome.runtime.onStartup.addListener(syncBlockRules);
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'SYNC_RULES') syncBlockRules();
});

// Run a periodic alarm every 30 seconds to ensure the block ends promptly
chrome.alarms.create('checkLock', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkLock') syncBlockRules();
});

// Prevent opening the extensions page while locked
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url && changeInfo.url.startsWith('chrome://extensions')) {
    chrome.storage.local.get(['unlockTime'], (res) => {
      if (res.unlockTime && res.unlockTime > Date.now()) {
        chrome.tabs.update(tabId, { url: 'about:blank' });
      }
    });
  }
});
