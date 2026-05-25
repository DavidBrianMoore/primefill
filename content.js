// PrimeFill Content Script
(function () {
  console.log("PrimeFill Content Script active.");

  // Configuration State
  let config = {
    zoom: 100,
    aspectRatio: "auto",
    stretchMode: "contain",
    glowEnabled: false,
    glowBlur: 50,
    glowOpacity: 80
  };

  // Internal references
  let activeVideo = null;
  let glowCanvas = null;
  let glowCtx = null;
  let animationFrameId = null;
  let videoObserver = null;
  let isCheckingDRM = false;
  let drmFallbackActive = false;

  // Initialize and load configuration
  function init() {
    chrome.storage.local.get(
      ["zoom", "aspectRatio", "stretchMode", "glowEnabled", "glowBlur", "glowOpacity"],
      (items) => {
        config = { ...config, ...items };
        findAndApplyToVideo();
      }
    );

    // Listen for storage changes
    chrome.storage.onChanged.addListener((changes) => {
      let updated = false;
      for (let key in changes) {
        if (config[key] !== undefined) {
          config[key] = changes[key].newValue;
          updated = true;
        }
      }
      if (updated) {
        applyStyles();
        manageGlowEngine();
      }
    });

    // Run observers to detect dynamic player insertion
    setupVideoDetection();
  }

  // Detect and monitor video elements
  function setupVideoDetection() {
    // Check periodically
    setInterval(detectVideo, 1000);

    // Mutation observer for instant detection
    videoObserver = new MutationObserver(() => {
      detectVideo();
    });
    videoObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    detectVideo();
  }

  function detectVideo() {
    const videos = document.querySelectorAll("video");
    let targetVideo = null;

    if (videos.length === 1) {
      targetVideo = videos[0];
    } else if (videos.length > 1) {
      // Find the primary video element (avoid tiny preview thumbnails, check size & visibility)
      let maxArea = 0;
      for (let video of videos) {
        const area = video.offsetWidth * video.offsetHeight;
        if (area > maxArea) {
          maxArea = area;
          targetVideo = video;
        }
      }
      // Fallback if elements have 0 offset size (e.g. loading)
      if (!targetVideo) {
        targetVideo = videos[0];
      }
    }

    // Check if the target is different or if the current active video is detached/deleted (SPA-compliant)
    const isNew = targetVideo && targetVideo !== activeVideo;
    const isDetached = activeVideo && !activeVideo.isConnected;

    if (isNew || isDetached) {
      console.log("PrimeFill: Active video element bound/updated:", targetVideo);
      activeVideo = targetVideo;
      
      // Reset state for new video
      drmFallbackActive = false;
      
      applyStyles();
      setupAmbientGlow();
      manageGlowEngine();

      if (activeVideo) {
        // Listen for play/pause to throttle the glow loop
        activeVideo.addEventListener("play", startGlowLoop);
        activeVideo.addEventListener("pause", stopGlowLoop);
        activeVideo.addEventListener("ended", stopGlowLoop);
      }
    }
  }

  function findAndApplyToVideo() {
    detectVideo();
    if (activeVideo && activeVideo.isConnected) {
      applyStyles();
      manageGlowEngine();
    }
  }

  // Apply visual overrides (Zoom, Aspect Ratio, Stretch) to the Video tag
  function applyStyles() {
    if (activeVideo && !activeVideo.isConnected) {
      activeVideo = null;
    }

    if (!activeVideo) {
      detectVideo();
    }

    if (!activeVideo) return;

    // Scale mapping
    const zoomScale = config.zoom / 100;
    
    // Stretch and Object-Fit modes
    let objectFit = "contain";
    let scaleX = zoomScale;
    let scaleY = zoomScale;

    switch (config.stretchMode) {
      case "contain":
        objectFit = "contain";
        break;
      case "cover":
        objectFit = "cover";
        break;
      case "fill":
        objectFit = "fill";
        break;
      case "stretch-21-9":
        // Stretch video specifically to fit 21:9 ratio if playing on a wide monitor
        objectFit = "fill";
        // Calculate factor dynamically if needed, or let cover/fill handle it
        break;
    }

    // Force style overrides with high priority
    activeVideo.style.setProperty("object-fit", objectFit, "important");
    
    // Transform styling
    // Set scale centered
    activeVideo.style.setProperty("transform-origin", "center center", "important");
    activeVideo.style.setProperty("transform", `scale(${scaleX}, ${scaleY})`, "important");

    // Make parent wrappers transparent so ambient glow behind them is visible
    ensureTransparentParents(activeVideo);
  }

  function ensureTransparentParents(video) {
    let parent = video.parentElement;
    let depth = 0;
    // Walk up the DOM tree to clear dark background layers that cover our glow canvas
    while (parent && depth < 6) {
      const bg = window.getComputedStyle(parent).backgroundColor;
      if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
        // Amazon video container wraps often have background: #000
        parent.style.setProperty("background-color", "transparent", "important");
      }
      parent = parent.parentElement;
      depth++;
    }
  }

  // Setup Ambient Glow Backing Layer
  function setupAmbientGlow() {
    if (!activeVideo) return;

    // Remove existing canvas if any
    const existing = document.getElementById("primefill-glow-canvas");
    if (existing) existing.remove();

    // Create Canvas element
    glowCanvas = document.createElement("canvas");
    glowCanvas.id = "primefill-glow-canvas";
    // Using ultra-low resolution for maximum speed and beautiful blurring
    glowCanvas.width = 32;
    glowCanvas.height = 18;

    // Premium styling: Position it directly behind the video
    glowCanvas.style.cssText = `
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      width: 100% !important;
      height: 100% !important;
      z-index: -100 !important;
      pointer-events: none !important;
      transition: opacity 0.5s ease, filter 0.5s ease !important;
      transform: scale(1.18) !important; /* Spill slightly outside bounds */
      display: none;
    `;

    // Insert as sibling of video element in DOM
    if (activeVideo.parentElement) {
      activeVideo.parentElement.style.position = "relative";
      activeVideo.parentElement.insertBefore(glowCanvas, activeVideo);
      glowCtx = glowCanvas.getContext("2d", { willReadFrequently: false });
    }
  }

  // Enable/Disable glow rendering loop
  function manageGlowEngine() {
    if (activeVideo && !activeVideo.isConnected) {
      activeVideo = null;
    }

    if (!activeVideo) {
      detectVideo();
    }

    if (!glowCanvas) {
      setupAmbientGlow();
    }

    if (!glowCanvas) return;

    if (config.glowEnabled && activeVideo) {
      glowCanvas.style.display = "block";
      glowCanvas.style.opacity = (config.glowOpacity / 100).toString();
      // Dynamically apply the CSS filter for the dreamy glow effect
      glowCanvas.style.filter = `blur(${config.glowBlur}px) saturate(220%)`;
      
      startGlowLoop();
    } else {
      if (glowCanvas) glowCanvas.style.display = "none";
      stopGlowLoop();
    }
  }

  function startGlowLoop() {
    if (!config.glowEnabled || !activeVideo || animationFrameId) return;

    const render = () => {
      if (activeVideo && !activeVideo.paused && !activeVideo.ended) {
        drawFrame();
      }
      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);
  }

  function stopGlowLoop() {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
  }

  // Draw the current frame onto the low-resolution canvas
  function drawFrame() {
    if (!glowCtx || !glowCanvas || !activeVideo) return;

    try {
      if (drmFallbackActive) {
        drawTheaterGradient();
        return;
      }

      // Draw the video frame to the tiny canvas
      glowCtx.drawImage(activeVideo, 0, 0, glowCanvas.width, glowCanvas.height);

      // DRM Check: if video is playing but all pixels drawn are solid black/transparent, 
      // check if it's blocked by DRM (Widevine)
      if (!isCheckingDRM) {
        checkDRMProtected();
      }
    } catch (e) {
      // SecurityError on canvas draw due to DRM -> trigger beautiful fallback
      drmFallbackActive = true;
      console.warn("PrimeFill: Real-time sampling blocked by DRM. Switching to dynamic theater gradient fallback.");
    }
  }

  // Graceful Fallback: Animates a dynamic, shifting, luxurious cinema aura
  let gradientShift = 0;
  function drawTheaterGradient() {
    gradientShift += 0.015;
    const w = glowCanvas.width;
    const h = glowCanvas.height;

    // Create a smooth, rich dual-gradient mesh
    glowCtx.clearRect(0, 0, w, h);

    const grad = glowCtx.createRadialGradient(
      w / 2 + Math.sin(gradientShift) * (w / 4),
      h / 2 + Math.cos(gradientShift) * (h / 4),
      2,
      w / 2, h / 2, w
    );

    // Warm cinemagraphic presets: Deep indigo, sunset orange highlights, luxury violet
    const color1 = `hsl(${(240 + Math.sin(gradientShift) * 40) % 360}, 75%, 15%)`;
    const color2 = `hsl(${(280 + Math.cos(gradientShift) * 50) % 360}, 70%, 12%)`;
    const color3 = `hsl(${(180 + Math.sin(gradientShift * 0.5) * 30) % 360}, 60%, 10%)`;

    grad.addColorStop(0, color1);
    grad.addColorStop(0.5, color2);
    grad.addColorStop(1, color3);

    glowCtx.fillStyle = grad;
    glowCtx.fillRect(0, 0, w, h);
  }

  // Helper to detect DRM protection (when drawImage successfully executes but produces 100% black output)
  function checkDRMProtected() {
    isCheckingDRM = true;
    setTimeout(() => {
      if (!glowCtx || drmFallbackActive) {
        isCheckingDRM = false;
        return;
      }

      try {
        const imgData = glowCtx.getImageData(0, 0, glowCanvas.width, glowCanvas.height).data;
        let isAllBlack = true;

        // Sample colors to see if they are completely blank
        for (let i = 0; i < imgData.length; i += 4) {
          if (imgData[i] > 10 || imgData[i + 1] > 10 || imgData[i + 2] > 10) {
            isAllBlack = false;
            break;
          }
        }

        if (isAllBlack && activeVideo && !activeVideo.paused) {
          console.warn("PrimeFill: Black canvas frame detected. Switching to dynamic theater gradient fallback.");
          drmFallbackActive = true;
        }
      } catch (err) {
        drmFallbackActive = true;
      }
      isCheckingDRM = false;
    }, 2000);
  }

  // Execute initialization
  init();
})();
