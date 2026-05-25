// CinemaFlow Popup Controller
document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const glowEnabledInput = document.getElementById("glow-enabled");
  const glowSettingsDiv = document.getElementById("glow-settings");
  const glowBlurInput = document.getElementById("glow-blur");
  const glowOpacityInput = document.getElementById("glow-opacity");
  const videoZoomInput = document.getElementById("video-zoom");

  const blurValSpan = document.getElementById("blur-val");
  const opacityValSpan = document.getElementById("opacity-val");
  const zoomValSpan = document.getElementById("zoom-val");

  const statusDot = document.querySelector(".status-dot");
  const statusText = document.getElementById("status-text");

  const presetButtons = document.querySelectorAll(".preset-btn");

  // Load saved configuration from storage
  chrome.storage.local.get(
    ["zoom", "aspectRatio", "stretchMode", "glowEnabled", "glowBlur", "glowOpacity"],
    (items) => {
      // Sync state and DOM
      if (items.zoom !== undefined) {
        videoZoomInput.value = items.zoom;
        zoomValSpan.textContent = `${items.zoom}%`;
      }
      if (items.glowBlur !== undefined) {
        glowBlurInput.value = items.glowBlur;
        blurValSpan.textContent = `${items.glowBlur}px`;
      }
      if (items.glowOpacity !== undefined) {
        glowOpacityInput.value = items.glowOpacity;
        opacityValSpan.textContent = `${items.glowOpacity}%`;
      }

      if (items.glowEnabled !== undefined) {
        glowEnabledInput.checked = items.glowEnabled;
        toggleGlowSettings(items.glowEnabled);
      }

      if (items.stretchMode !== undefined) {
        presetButtons.forEach(btn => {
          if (btn.getAttribute("data-mode") === items.stretchMode) {
            btn.classList.add("active");
          } else {
            btn.classList.remove("active");
          }
        });
      }
    }
  );

  // Check target video status on the active tab
  checkActiveTabStatus();

  // Glow Toggle Listener
  glowEnabledInput.addEventListener("change", (e) => {
    const enabled = e.target.checked;
    chrome.storage.local.set({ glowEnabled: enabled });
    toggleGlowSettings(enabled);
  });

  // Blur Slider Listener
  glowBlurInput.addEventListener("input", (e) => {
    const val = e.target.value;
    blurValSpan.textContent = `${val}px`;
    chrome.storage.local.set({ glowBlur: parseInt(val) });
  });

  // Opacity Slider Listener
  glowOpacityInput.addEventListener("input", (e) => {
    const val = e.target.value;
    opacityValSpan.textContent = `${val}%`;
    chrome.storage.local.set({ glowOpacity: parseInt(val) });
  });

  // Zoom Slider Listener
  videoZoomInput.addEventListener("input", (e) => {
    const val = e.target.value;
    zoomValSpan.textContent = `${val}%`;
    chrome.storage.local.set({ zoom: parseInt(val) });
  });

  // Preset Buttons Event Delegation
  presetButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      presetButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      const mode = btn.getAttribute("data-mode");
      chrome.storage.local.set({ stretchMode: mode });
    });
  });

  // Toggle visual collapsibility for glow settings
  function toggleGlowSettings(enabled) {
    if (enabled) {
      glowSettingsDiv.classList.add("expanded");
    } else {
      glowSettingsDiv.classList.remove("expanded");
    }
  }

  // Detect and verify video status on active tab
  function checkActiveTabStatus() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || tabs.length === 0) {
        updateStatusBadge(false, "No Active Tab");
        return;
      }

      const activeTab = tabs[0];
      
      // Inject standard verification check
      chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: () => {
          const videos = document.querySelectorAll("video");
          let hasLargeVideo = false;
          for (let v of videos) {
            if (v.offsetWidth > 200 && v.offsetHeight > 200) {
              hasLargeVideo = true;
              break;
            }
          }
          return {
            connected: true,
            hasVideo: hasLargeVideo
          };
        }
      })
      .then((results) => {
        if (results && results[0] && results[0].result) {
          const data = results[0].result;
          if (data.hasVideo) {
            updateStatusBadge(true, "Cinema Active");
          } else {
            updateStatusBadge(false, "Ready (No Video)");
          }
        } else {
          updateStatusBadge(false, "Unsupported Page");
        }
      })
      .catch(() => {
        // Fails on browser settings pages e.g. chrome:// extensions, which is normal
        updateStatusBadge(false, "Dashboard Locked");
      });
    });
  }

  function updateStatusBadge(connected, text) {
    statusText.textContent = text;
    if (connected) {
      statusDot.classList.add("connected");
      statusDot.classList.remove("pulsing");
    } else {
      statusDot.classList.remove("connected");
      statusDot.classList.add("pulsing");
    }
  }
});
