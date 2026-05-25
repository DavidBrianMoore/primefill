// PrimeFill Background Service Worker
chrome.runtime.onInstalled.addListener(() => {
  console.log("PrimeFill Extension Loaded Successfully.");
  // Initialize default options if not already set
  chrome.storage.local.get(["zoom", "aspectRatio", "stretchMode", "glowEnabled", "glowBlur", "glowOpacity"], (result) => {
    const defaults = {
      zoom: 100,
      aspectRatio: "auto",
      stretchMode: "contain",
      glowEnabled: false,
      glowBlur: 50,
      glowOpacity: 80
    };
    
    let updates = {};
    for (let key in defaults) {
      if (result[key] === undefined) {
        updates[key] = defaults[key];
      }
    }
    
    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates, () => {
        console.log("PrimeFill defaults initialized:", updates);
      });
    }
  });
});
