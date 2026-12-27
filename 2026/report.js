(() => {
  const previewMode = window.parent !== window
    && new URLSearchParams(location.search).get("asset-preview") === "1";
  let { config: GAME_CONFIG, images: imagePaths } = YearAssets.apply(YearReportContent, YearAssets.empty());
  const loadedImages = new Map();

  function preloadImages() {
    for (const path of Object.values(imagePaths)) {
      if (!loadedImages.has(path)) {
        const image = new Image();
        image.addEventListener("error", () => {
          if (previewMode && Object.values(imagePaths).includes(path)) {
            window.parent.postMessage({ type: "year:asset-preview-error", message: "有替换图片无法加载，画面沿用原稿。" }, location.origin);
          }
        });
        image.src = path;
        loadedImages.set(path, image);
      }
    }
    const paths = new Set(Object.values(imagePaths));
    for (const path of loadedImages.keys()) {
      if (!paths.has(path)) loadedImages.delete(path);
    }
  }

  function paintImage(id, x, y, width, height, mode = "contain") {
    const image = loadedImages.get(imagePaths[id]);
    if (!image?.complete || !image.naturalWidth) return false;
    const scale = (mode === "cover" ? Math.max : Math.min)(width / image.naturalWidth, height / image.naturalHeight);
    const drawnWidth = image.naturalWidth * scale;
    const drawnHeight = image.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.drawImage(image, x + (width - drawnWidth) / 2, y + (height - drawnHeight) / 2, drawnWidth, drawnHeight);
    ctx.restore();
    return true;
  }

  function updatePresentation() {
    preloadImages();
    const copy = GAME_CONFIG.copy;
    for (const [selector, key] of Object.entries({
      ".cover-pill": "coverBadge", ".cover-h1": "coverTitle", ".cover-desc": "coverDescription",
      "#startBtn": "coverStart", ".fw-title": "fireworksTitle", ".fw-sub": "fireworksDescription",
      "#bedQuote": "bedroomQuote", ".slam-btn-main": "wakeButton", ".slam-btn-sub": "wakeHint",
      "#tuckBtn": "tuckButton", "#replayBtn": "replayButton"
    })) document.querySelector(selector).textContent = copy[key];

    const shutter = imagePaths["scene.shutter"];
    for (const leaf of document.querySelectorAll(".shutter-leaf")) {
      leaf.style.backgroundImage = shutter ? "url(" + JSON.stringify(shutter) + ")" : "";
      leaf.style.backgroundSize = shutter ? "cover" : "";
    }
  }

  function selectManifest(manifest) {
    const result = YearAssets.apply(YearReportContent, manifest);
    GAME_CONFIG = result.config;
    imagePaths = result.images;
    for (const node of NODES) node.data = GAME_CONFIG.months[node.index];
    updatePresentation();
  }

    // =========================================================================
    // LIGHTWEIGHT WEB AUDIO SFX
    // =========================================================================
    let soundOn = !previewMode;
    let audioCtx = null;
    function tone(freq, dur = 0.08, type = "triangle", vol = 0.045, delay = 0) {
      if (!soundOn) return;
      try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === "suspended") audioCtx.resume();
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, audioCtx.currentTime + delay);
        g.gain.setValueAtTime(vol, audioCtx.currentTime + delay);
        g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + dur);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(audioCtx.currentTime + delay);
        o.stop(audioCtx.currentTime + delay + dur);
      } catch (e) {}
    }
    const sfx = {
      hop() { tone(392, 0.06, "triangle", 0.045, 0); tone(587, 0.09, "triangle", 0.045, 0.05); },
      flip() { tone(523, 0.06, "triangle", 0.06, 0); tone(659, 0.07, "triangle", 0.06, 0.055); tone(880, 0.13, "triangle", 0.06, 0.11); },
      sleep() { tone(330, 0.12, "sine", 0.045, 0); tone(247, 0.18, "sine", 0.04, 0.11); },
      firework() { tone(280, 0.07, "sine", 0.04, 0); tone(660, 0.11, "triangle", 0.05, 0.09); tone(988, 0.14, "sine", 0.04, 0.16); },
      slam() { tone(165, 0.09, "sawtooth", 0.06, 0); tone(784, 0.06, "square", 0.038, 0.04); tone(1046, 0.08, "square", 0.038, 0.1); },
      tuck() { tone(440, 0.1, "sine", 0.045, 0); tone(554, 0.16, "sine", 0.045, 0.09); }
    };

    // =========================================================================
    // RETINA HD-2D CANVAS SETUP (Crisp at 2x / 3x DPR!)
    // =========================================================================
    const canvas = document.getElementById("worldCanvas");
    const ctx = canvas.getContext("2d");
    const stageFrame = document.getElementById("stageFrame");

    let W = 390;
    let H = 844;
    let DPR = Math.min(window.devicePixelRatio || 2, 3);

    function resizeCanvas() {
      const rect = stageFrame.getBoundingClientRect();
      W = rect.width;
      H = rect.height;
      DPR = Math.min(window.devicePixelRatio || 2, 3);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();

    const QF_PAL = { hair: "#24302b", coat: "#22604c", scarf: "#f0c869" };

    // =========================================================================
    // 2.5D SNAKE ZIG-ZAG BOARD LAYOUT (Left->Right, Bend, Right->Left!)
    // =========================================================================
    // World coordinates centered around x = 0, y progressing nicely in a 2.5D snake board
    const BOARD_COORDS = [
      { wx: -105, wy: 0 },     // 1M (Row 1 L)
      { wx: 0,    wy: -36 },   // 2M (Row 1 M)
      { wx: 105,  wy: -72 },   // 3M (Row 1 R)
      { wx: 105,  wy: -182 },  // 4M (Bend up-right -> Row 2 R)
      { wx: 0,    wy: -218 },  // 5M (Row 2 M)
      { wx: -105, wy: -254 },  // 6M (Row 2 L)
      { wx: -105, wy: -364 },  // 7M (Bend up-left -> Row 3 L)
      { wx: 0,    wy: -400 },  // 8M (Row 3 M)
      { wx: 105,  wy: -436 },  // 9M (Row 3 R)
      { wx: 105,  wy: -546 },  // 10M (Row 4 R)
      { wx: 0,    wy: -582 },  // 11M (Row 4 M)
      { wx: -105, wy: -618 }   // 12M (Row 4 L)
    ];

    const NODES = GAME_CONFIG.months.map((m, i) => ({
      index: i,
      wx: BOARD_COORDS[i].wx,
      wy: BOARD_COORDS[i].wy,
      data: m
    }));

    const SEASONS = {
      spring: { top: "#c7e2d5", mid: "#ebf3e6", bot: "#d4e5cc", path: "#f5eee0", tree: "#5da17a" },
      summer: { top: "#add8c8", mid: "#e0f1e5", bot: "#bddbc2", path: "#f4ede0", tree: "#3b8262" },
      autumn: { top: "#e7cfa8", mid: "#f7ecd6", bot: "#e5d0ab", path: "#faf3e6", tree: "#cf8234" },
      winter: { top: "#2c3f54", mid: "#58708a", bot: "#cad7e6", path: "#eef2f7", tree: "#6a87a6" }
    };

    // Ambient seasonal particles
    const ambientFlakes = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random() * 460,
      y: Math.random() * 860,
      spdY: 0.55 + Math.random() * 1.1,
      spdX: (Math.random() - 0.5) * 0.6,
      size: 2 + Math.random() * 3.5,
      phase: i * 0.7
    }));

    // Runtime state
    const st = {
      phase: "cover", // cover | hop | tile_wait | tile_open | tile_sleep | fireworks | bedroom
      monthIdx: 0,
      cardIdx: 0,
      camX: NODES[0].wx,
      camY: NODES[0].wy,
      tick: 0,
      player: {
        wx: NODES[0].wx, wy: NODES[0].wy,
        fromX: NODES[0].wx, fromY: NODES[0].wy,
        toX: NODES[0].wx, toY: NODES[0].wy,
        hopT: 1,
        facingLeft: false
      },
      tileAnim: {
        pressBounce: 0, // spring dip when landing
        openT: 0,       // 0 closed -> 1 flipped open
        partnerPopT: 0,
        clapSpark: 0,
        rippleR: 0,
        rippleAlpha: 0
      },
      bedroom: {
        bedShake: 0,
        alarmRing: 0,
        screenShake: 0,
        tuckLevel: 0,
        hearts: 0,
        wakeCombo: 0,
        lastWakeAt: 0
      },
      rockets: [],
      particles: [],
      votes: {
        wake: GAME_CONFIG.counterApi.fallbackWake,
        tuck: GAME_CONFIG.counterApi.fallbackTuck,
        myCount: 0,
        cloudSynced: false
      }
    };

    // Load local fallback votes
    try {
      const saved = JSON.parse(localStorage.getItem("wqf_2026_hd2d_votes") || "null");
      if (saved) {
        st.votes.wake = saved.wake ?? st.votes.wake;
        st.votes.tuck = saved.tuck ?? st.votes.tuck;
        st.votes.myCount = saved.myCount ?? 0;
      }
    } catch (e) {}

    let counter = null;
    let counterState = null;
    const participantLine = document.getElementById("participantLine");
    const recentLine = document.getElementById("recentLine");
    const displayProgressKey = "wqf_2026_display_progress_v1";
    let savedDisplayProgress = null;
    try {
      const storageValue = localStorage.getItem(displayProgressKey);
      const cookieValue = (document.cookie || "").split(";").map(part => part.trim())
        .find(part => part.startsWith("wqf_2026_display_progress_v1="))?.slice("wqf_2026_display_progress_v1=".length);
      const value = JSON.parse(storageValue || (cookieValue ? decodeURIComponent(cookieValue) : "null"));
      if (value && ["wake", "tuck", "participants"].every(key => Number.isSafeInteger(value[key]) && value[key] >= 0)) {
        savedDisplayProgress = value;
      }
    } catch {}
    const liveDisplay = {
      ready: false,
      wake: savedDisplayProgress?.wake ?? null,
      tuck: savedDisplayProgress?.tuck ?? null,
      participants: savedDisplayProgress?.participants ?? null,
      shownWakeInt: null,
      shownTuckInt: null,
      serverWake: 0,
      serverTuck: 0,
      lastSnapAt: 0,
      wakeRateMs: 0,
      tuckRateMs: 0,
      driftWake: 0,
      driftTuck: 0,
      lastFrameAt: 0,
      localWokeOnce: false
    };
    try {
      liveDisplay.localWokeOnce = localStorage.getItem("wqf_2026_woke_once") === "1"
        || /(?:^|;\s*)wqf_2026_woke=1(?:;|$)/.test(document.cookie || "");
    } catch {}

    function saveDisplayProgress() {
      if (liveDisplay.wake === null || liveDisplay.tuck === null || liveDisplay.participants === null) return;
      const value = JSON.stringify({
        wake: Math.max(0, Math.floor(liveDisplay.wake)),
        tuck: Math.max(0, Math.floor(liveDisplay.tuck)),
        participants: Math.max(0, Math.floor(liveDisplay.participants)),
      });
      try { localStorage.setItem(displayProgressKey, value); } catch {}
      try { document.cookie = "wqf_2026_display_progress_v1=" + encodeURIComponent(value) + "; Max-Age=31536000; Path=/; SameSite=Lax"; } catch {}
    }
    window.addEventListener("pagehide", saveDisplayProgress);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveDisplayProgress();
    });

    function updateCounter(state) {
      counterState = state;
      const now = performance.now();
      if (state.wake !== null && state.tuck !== null) {
        const sWake = state.wake;
        const sTuck = state.tuck;
        const sPart = state.wakeParticipants ?? 0;

        if (!liveDisplay.ready) {
          liveDisplay.ready = true;
          liveDisplay.serverWake = sWake;
          liveDisplay.serverTuck = sTuck;
          liveDisplay.wake = Math.max(liveDisplay.wake ?? 0, sWake);
          liveDisplay.tuck = Math.max(liveDisplay.tuck ?? 0, sTuck);
          liveDisplay.participants = Math.max(liveDisplay.participants ?? 0, sPart);
          liveDisplay.lastSnapAt = now;
          liveDisplay.lastFrameAt = now;
        } else {
          const dt = Math.max(4_000, now - liveDisplay.lastSnapAt);
          const dWake = Math.max(0, sWake - liveDisplay.serverWake);
          const dTuck = Math.max(0, sTuck - liveDisplay.serverTuck);

          if (dWake > 0 || dTuck > 0) {
            const instWakeRate = Math.min(0.025, dWake / dt);
            const instTuckRate = Math.min(0.025, dTuck / dt);
            liveDisplay.wakeRateMs = liveDisplay.wakeRateMs > 0
              ? liveDisplay.wakeRateMs * 0.4 + instWakeRate * 0.6
              : instWakeRate;
            liveDisplay.tuckRateMs = liveDisplay.tuckRateMs > 0
              ? liveDisplay.tuckRateMs * 0.4 + instTuckRate * 0.6
              : instTuckRate;
            liveDisplay.serverWake = sWake;
            liveDisplay.serverTuck = sTuck;
            liveDisplay.driftWake = 0;
            liveDisplay.driftTuck = 0;
            liveDisplay.lastSnapAt = now;
          } else if (now - liveDisplay.lastSnapAt >= 12_000) {
            // Gently taper ambient rate when no new global activity arrived in the latest window
            liveDisplay.wakeRateMs *= 0.55;
            liveDisplay.tuckRateMs *= 0.55;
            if (liveDisplay.wakeRateMs < 0.00005) liveDisplay.wakeRateMs = 0;
            if (liveDisplay.tuckRateMs < 0.00005) liveDisplay.tuckRateMs = 0;
            liveDisplay.lastSnapAt = now;
          }
          liveDisplay.participants = Math.max(liveDisplay.participants ?? 0, sPart);
        }
      }
      saveDisplayProgress();
      updateSyncUI();
    }

    function stepLiveDisplay(now) {
      if (!counter || !liveDisplay.ready || st.phase !== "bedroom") {
        liveDisplay.lastFrameAt = now;
        return;
      }
      const dt = Math.min(200, Math.max(0, now - (liveDisplay.lastFrameAt || now)));
      liveDisplay.lastFrameAt = now;
      if (dt <= 0) return;

      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        liveDisplay.wake = Math.max(liveDisplay.wake, liveDisplay.serverWake);
        liveDisplay.tuck = Math.max(liveDisplay.tuck, liveDisplay.serverTuck);
      } else {
        // Wake: glide smoothly up to real server total, or gently continue at previous interval's growth rate
        if (liveDisplay.serverWake > liveDisplay.wake) {
          const catchup = Math.max(liveDisplay.wakeRateMs, (liveDisplay.serverWake - liveDisplay.wake) / 4_000, 0.0004);
          liveDisplay.wake = Math.min(liveDisplay.serverWake, liveDisplay.wake + catchup * dt);
        } else if (liveDisplay.wakeRateMs > 0) {
          const maxDrift = Math.max(6, liveDisplay.wakeRateMs * 14_000);
          if (liveDisplay.driftWake < maxDrift) {
            const inc = liveDisplay.wakeRateMs * 0.65 * dt;
            liveDisplay.wake += inc;
            liveDisplay.driftWake += inc;
          }
        }

        // Tuck: same smooth monotonic progression
        if (liveDisplay.serverTuck > liveDisplay.tuck) {
          const catchup = Math.max(liveDisplay.tuckRateMs, (liveDisplay.serverTuck - liveDisplay.tuck) / 4_000, 0.0004);
          liveDisplay.tuck = Math.min(liveDisplay.serverTuck, liveDisplay.tuck + catchup * dt);
        } else if (liveDisplay.tuckRateMs > 0) {
          const maxDrift = Math.max(6, liveDisplay.tuckRateMs * 14_000);
          if (liveDisplay.driftTuck < maxDrift) {
            const inc = liveDisplay.tuckRateMs * 0.65 * dt;
            liveDisplay.tuck += inc;
            liveDisplay.driftTuck += inc;
          }
        }
      }

      const wInt = Math.floor(liveDisplay.wake);
      const tInt = Math.floor(liveDisplay.tuck);
      if (wInt !== liveDisplay.shownWakeInt || tInt !== liveDisplay.shownTuckInt) {
        liveDisplay.shownWakeInt = wInt;
        liveDisplay.shownTuckInt = tInt;
        updateSyncUI();
      }
    }

    async function syncCloud(action = null) {
      if (previewMode || counter) return;
      if (!GAME_CONFIG.counterApi.enabled || !GAME_CONFIG.counterApi.endpoint) {
        updateSyncUI();
        return;
      }
      try {
        const res = await fetch(
          GAME_CONFIG.counterApi.endpoint,
          action
            ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }
            : { method: "GET" }
        );
        if (!res.ok) return;
        const j = await res.json();
        if (typeof j.wake === "number") st.votes.wake = j.wake;
        if (typeof j.tuck === "number") st.votes.tuck = j.tuck;
        st.votes.cloudSynced = true;
        updateSyncUI();
      } catch (e) {
        updateSyncUI();
      }
    }

    function spawnBurst(x, y, colors, count = 18, worldSpace = true) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.4 + Math.random() * 3.4;
        st.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 2.4,
          life: 30 + Math.random() * 20,
          col: colors[i % colors.length],
          size: 3.5 + Math.random() * 3.5,
          worldSpace
        });
      }
    }

    // =========================================================================
    // HD-2D ILLUSTRATED DRAWING HELPERS (Crisp Vectors + Soft Shadows)
    // =========================================================================
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    // Draw refined HD-2D storybook Q-version character (breathing, blinking, swaying scarf, squash & stretch)
    function drawHDChar(sx, sy, pal, pose = "idle", flip = false, stretchY = 1) {
      ctx.save();
      ctx.translate(sx, sy);
      const slot = pal.id ? "character." + pal.id : "character.qingfeng." + pose;
      const breath = pose === "idle" ? Math.sin(st.tick * 0.08 + (pal.id ? 1.4 : 0)) * 0.025 : 0;
      const scaleY = stretchY + breath;
      const scaleX = (1 / Math.sqrt(scaleY)) * (flip ? -1 : 1);
      ctx.scale(scaleX, scaleY);
      if (paintImage(slot, -24, -63, 48, 64)
        || (!pal.id && pose !== "idle" && paintImage("character.qingfeng.idle", -24, -63, 48, 64))) {
        ctx.restore();
        return;
      }

      // Ground contact shadow
      ctx.fillStyle = "rgba(25, 38, 32, 0.22)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.fillStyle = "#2d3834";
      const legLift = pose === "jump" ? -5 : 0;
      roundRect(-8, -11 + legLift, 6, 12, 3); ctx.fill();
      roundRect(2, -11 + (pose === "jump" ? -2 : 0), 6, 12, 3); ctx.fill();

      // Coat / Torso
      ctx.fillStyle = pal.coat;
      roundRect(-12, -30, 24, 21, 7);
      ctx.fill();
      // Subtle coat highlight
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      roundRect(-9, -28, 7, 15, 3);
      ctx.fill();

      // Arms
      ctx.fillStyle = pal.coat;
      if (pose === "clap") {
        // Raised front arm for high-five
        ctx.save();
        ctx.translate(10, -25);
        ctx.rotate(-0.75 + Math.sin(st.tick * 0.22) * 0.06);
        roundRect(-3, -15, 7, 16, 3.5);
        ctx.fill();
        ctx.fillStyle = "#fce2c8";
        ctx.beginPath(); ctx.arc(0.5, -15, 4, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        // Back arm relaxed
        roundRect(-15, -26, 6, 14, 3); ctx.fill();
      } else if (pose === "jump") {
        ctx.save(); ctx.translate(-11, -25); ctx.rotate(-0.55); roundRect(-3, -11, 6, 13, 3); ctx.fill(); ctx.restore();
        ctx.save(); ctx.translate(11, -25); ctx.rotate(0.55); roundRect(-3, -11, 6, 13, 3); ctx.fill(); ctx.restore();
      } else {
        roundRect(-15, -26, 6, 14, 3); ctx.fill();
        roundRect(9, -26, 6, 14, 3); ctx.fill();
        ctx.fillStyle = "#fce2c8";
        ctx.beginPath(); ctx.arc(-12, -12, 3, 0, Math.PI * 2); ctx.arc(12, -12, 3, 0, Math.PI * 2); ctx.fill();
      }

      // Warm Scarf (tail gently sways in the breeze!)
      ctx.fillStyle = pal.scarf;
      roundRect(-11, -33, 22, 6.5, 3);
      ctx.fill();
      ctx.save();
      ctx.translate(6.5, -30);
      ctx.rotate(Math.sin(st.tick * 0.1 + (pal.id ? 2 : 0)) * 0.16);
      roundRect(-2.5, 0, 5, 10, 2.5);
      ctx.fill();
      ctx.restore();

      // Head
      ctx.fillStyle = "#fce2c8";
      ctx.beginPath();
      ctx.arc(0, -43, 13.5, 0, Math.PI * 2);
      ctx.fill();

      // Soft hair cap + bangs
      ctx.fillStyle = pal.hair;
      ctx.beginPath();
      ctx.arc(0, -45.5, 14.2, Math.PI * 0.92, Math.PI * 2.08);
      ctx.fill();
      // Side hair & soft fringe
      roundRect(-14, -48, 5, 11, 2.5); ctx.fill();
      roundRect(9, -48, 5, 9, 2.5); ctx.fill();
      ctx.beginPath();
      ctx.arc(-5, -49, 5, 0, Math.PI * 2);
      ctx.arc(2, -50, 5.5, 0, Math.PI * 2);
      ctx.arc(8, -48.5, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Natural blinking eyes & rosy cheeks
      const blinkCycle = (st.tick + (pal.id ? 95 : 0)) % 210;
      const isBlinking = blinkCycle > 202;
      if (isBlinking) {
        ctx.strokeStyle = "#1d2622";
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-6.5, -42); ctx.lineTo(-2.5, -42);
        ctx.moveTo(2.8, -42); ctx.lineTo(6.8, -42);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#1d2622";
        ctx.beginPath();
        ctx.arc(-4.5, -42, 1.9, 0, Math.PI * 2);
        ctx.arc(4.8, -42, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-5.1, -42.7, 0.7, 0, Math.PI * 2);
        ctx.arc(4.2, -42.7, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Blush
      ctx.fillStyle = "rgba(235, 130, 118, 0.5)";
      ctx.beginPath();
      ctx.ellipse(-8.2, -39, 2.6, 1.5, 0, 0, Math.PI * 2);
      ctx.ellipse(8.2, -39, 2.6, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Gentle smile
      ctx.strokeStyle = "#8a5a44";
      ctx.lineWidth = 1.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0.2, -39.2, 2.8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      ctx.restore();
    }

    // Draw 2.5D Stepping Tile with 4-Shard Blooming Unfold Animation!
    function draw25DTile(sx, sy, node, isCurrent, isPast, openT, pressDip) {
      const m = node.data;
      const w = 78;
      const h = 42;
      const depth = 13;
      const y = sy + pressDip;
      const easeOpen = 1 - Math.pow(1 - Math.min(1, openT), 3);

      ctx.save();
      ctx.translate(sx, y);

      // Soft drop shadow beneath floating tile
      ctx.fillStyle = "rgba(25, 38, 32, 0.16)";
      roundRect(-w / 2 + 2 - easeOpen * 6, -h / 2 + depth + 4, w - 4 + easeOpen * 12, h, 16);
      ctx.fill();

      // Base glowing stage (replaces dark pit: warm sunlight halo for work, dreamy moonlight mist for sleep)
      if (openT > 0.02) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, easeOpen * 1.15);
        const stageR = 46 + easeOpen * 14;
        const glow = ctx.createRadialGradient(0, 2, 6, 0, 2, stageR);
        if (m.mode === "sleep") {
          glow.addColorStop(0, "rgba(232, 243, 255, 0.92)");
          glow.addColorStop(0.58, "rgba(176, 206, 238, 0.52)");
          glow.addColorStop(1, "rgba(176, 206, 238, 0)");
        } else {
          glow.addColorStop(0, "rgba(255, 248, 224, 0.95)");
          glow.addColorStop(0.58, "rgba(247, 213, 116, 0.48)");
          glow.addColorStop(1, "rgba(247, 213, 116, 0)");
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 2, stageR, stageR * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        // Soft floating stage platform (rounded pillow-like disc, never a dark box)
        ctx.fillStyle = m.mode === "sleep" ? "#e6f0fc" : "#fff7e2";
        ctx.strokeStyle = m.mode === "sleep" ? "rgba(110, 146, 189, 0.65)" : "rgba(217, 139, 36, 0.6)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 4, 38 + easeOpen * 6, 21 + easeOpen * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Rising golden light rays for work months
        if (m.mode === "work") {
          const beamGrad = ctx.createLinearGradient(0, 0, 0, -92);
          beamGrad.addColorStop(0, `rgba(255, 228, 148, ${(0.36 * easeOpen).toFixed(2)})`);
          beamGrad.addColorStop(1, "rgba(255, 228, 148, 0)");
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.moveTo(-26, 2);
          ctx.lineTo(26, 2);
          ctx.lineTo(44, -92);
          ctx.lineTo(-44, -92);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Closed 2.5D Tile Body (fades smoothly into shards as openT grows)
      if (openT < 0.25) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - openT * 4);
        // 2.5D Extruded Side Thickness
        ctx.fillStyle = isCurrent ? m.tileSide : isPast ? "#7ca38f" : "#bfb49f";
        roundRect(-w / 2, -h / 2 + depth, w, h, 13);
        ctx.fill();
        ctx.strokeStyle = "#24302a";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top face
        ctx.fillStyle = isCurrent
          ? (m.mode === "sleep" ? "#d5e4f5" : "#fcf4e1")
          : isPast ? "#dfeee6" : "#faf5ea";
        roundRect(-w / 2, -h / 2, w, h, 13);
        ctx.fill();
        ctx.strokeStyle = isCurrent ? m.tileColor : "#24302a";
        ctx.lineWidth = isCurrent ? 2.5 : 1.8;
        ctx.stroke();

        paintImage("tile." + m.mode, -w / 2, -h / 2, w, h);

        // Crisp Month Label on closed tile
        ctx.fillStyle = isCurrent ? m.tileSide : "#24302a";
        ctx.font = "700 14px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${m.month} 月`, 0, -2);
        ctx.fillStyle = "#707e77";
        ctx.font = "600 10px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillText(m.mode === "sleep" ? "休眠格" : "机关格", 0, 12);
        ctx.restore();
      }

      // 4-Shard Origami / Petal Unfold Effect when tile opens!
      if (openT > 0.02) {
        const shards = [
          // [dx, dy, rot, pts (relative to center)]
          { dx: -26, dy: -16, rot: -0.42, pts: [[-w / 2, -h / 2], [2, -h / 2], [-4, 0], [-w / 2, 2]] },
          { dx: 26, dy: -15, rot: 0.38, pts: [[2, -h / 2], [w / 2, -h / 2], [w / 2, 2], [-4, 0]] },
          { dx: -24, dy: 16, rot: 0.34, pts: [[-w / 2, 2], [-4, 0], [4, h / 2], [-w / 2, h / 2]] },
          { dx: 25, dy: 15, rot: -0.36, pts: [[-4, 0], [w / 2, 2], [w / 2, h / 2], [4, h / 2]] }
        ];
        const shardFill = m.mode === "sleep" ? "#dbe9fa" : "#fdf5e4";
        const shardEdge = isCurrent ? m.tileColor : "#466357";
        const floatBob = Math.sin(st.tick * 0.07) * 2.2;

        shards.forEach((sh, i) => {
          ctx.save();
          const spread = easeOpen;
          const fadeOut = Math.max(0.28, 1 - spread * 0.58);
          const scale = 1 - spread * 0.34;
          const bob = (i % 2 === 0 ? 1 : -1) * floatBob * spread;
          ctx.translate(sh.dx * spread, sh.dy * spread + bob);
          ctx.rotate(sh.rot * spread);
          ctx.scale(scale, scale);
          ctx.globalAlpha = fadeOut;

          // Subtle 3D thickness under each shard
          ctx.fillStyle = isCurrent ? m.tileSide : "#88a898";
          ctx.beginPath();
          sh.pts.forEach(([px, py], idx) => idx === 0 ? ctx.moveTo(px, py + 4) : ctx.lineTo(px, py + 4));
          ctx.closePath();
          ctx.fill();

          // Shard top face
          ctx.fillStyle = shardFill;
          ctx.strokeStyle = shardEdge;
          ctx.lineWidth = 1.6;
          ctx.lineJoin = "round";
          ctx.beginPath();
          sh.pts.forEach(([px, py], idx) => idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      }

      // If sleep tile is unfolded, render Qingfeng napping on a fluffy cloud cushion!
      if (m.mode === "sleep" && openT > 0.35) {
        ctx.globalAlpha = Math.min(1, (openT - 0.35) * 1.9);
        drawMiniBedOnTile(0, 2, st.tick);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }

    function drawMiniBedOnTile(cx, cy, tick) {
      if (paintImage("scene.miniBed", cx - 32, cy - 20, 64, 35)) return;
      ctx.save();
      const bob = Math.sin(tick * 0.06) * 2.2;
      ctx.translate(cx, cy + bob);

      // Soft puffy cloud cushion (organic rounded cloud circles, zero box/coffin feel!)
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#8cb0d9";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-20, 2, 11, 0, Math.PI * 2);
      ctx.arc(-7, -3, 14, 0, Math.PI * 2);
      ctx.arc(9, -2, 14, 0, Math.PI * 2);
      ctx.arc(22, 2, 11, 0, Math.PI * 2);
      ctx.arc(2, 6, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Clean inner cloud fill to hide internal strokes
      ctx.fillStyle = "#f7fbff";
      ctx.beginPath();
      ctx.ellipse(1, 1, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm yellow star pillow behind head
      ctx.fillStyle = "#fce49b";
      ctx.beginPath();
      ctx.arc(-14, -7, 9.5, 0, Math.PI * 2);
      ctx.fill();

      // Qingfeng curled up cozily on the cloud cushion
      ctx.fillStyle = "#fce2c8";
      ctx.beginPath(); ctx.arc(-10, -8, 8.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = QF_PAL.hair;
      ctx.beginPath(); ctx.arc(-12, -10, 9.2, Math.PI * 0.72, Math.PI * 1.95); ctx.fill();
      // Happy closed sleeping eyes + rosy cheek
      ctx.strokeStyle = "#1d2622"; ctx.lineWidth = 1.5; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(-8.5, -7.5, 2.3, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = "rgba(235, 130, 118, 0.55)";
      ctx.beginPath(); ctx.ellipse(-13, -5, 2.2, 1.3, 0, 0, Math.PI * 2); ctx.fill();

      // Round puffy pine-green blanket draped over curled body
      ctx.fillStyle = "#22604c";
      ctx.beginPath();
      ctx.ellipse(8, -4, 15, 10, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#dff0e8";
      ctx.beginPath();
      ctx.ellipse(-3, -5, 4.2, 8.5, -0.18, 0, Math.PI * 2);
      ctx.fill();
      // Little gold dots on blanket
      ctx.fillStyle = "#f5d784";
      ctx.beginPath();
      ctx.arc(8, -6, 1.8, 0, Math.PI * 2);
      ctx.arc(15, -2, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glowing crescent moon floating beside the cloud
      ctx.fillStyle = "#f9dc7a";
      ctx.beginPath();
      ctx.arc(25, -20, 5.5, 0.3, Math.PI * 1.7);
      ctx.arc(27, -21, 4.2, Math.PI * 1.65, 0.35, true);
      ctx.fill();

      // Floating crisp Zzz
      const p = (tick % 90) / 90;
      ctx.fillStyle = "#e8f1fc";
      ctx.font = "700 12px ui-monospace, monospace";
      ctx.fillText("z", -14, -22 - p * 16);
      ctx.font = "700 15px ui-monospace, monospace";
      ctx.fillText("Z", -3, -28 - ((p + 0.35) % 1) * 18);
      ctx.restore();
    }

    // =========================================================================
    // DRAW 2.5D SNAKE SEASONAL MAP
    // =========================================================================
    function drawMapWorld() {
      const curNode = NODES[st.monthIdx];
      const sea = SEASONS[curNode.data.season];
      const isNight = st.phase === "tile_sleep";

      // Sky gradient
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, isNight ? "#223347" : sea.top);
      bg.addColorStop(0.55, isNight ? "#3c526b" : sea.mid);
      bg.addColorStop(1, isNight ? "#526980" : sea.bot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Smooth 2D camera follow (both X and Y follow the snake path!)
      const targetX = curNode.wx * 0.42;
      const targetY = curNode.wy + H * 0.14;
      st.camX += (targetX - st.camX) * 0.09;
      st.camY += (targetY - st.camY) * 0.09;

      const sx = (wx) => W / 2 + (wx - st.camX);
      const sy = (wy) => H * 0.44 + (wy - st.camY);

      // Layer 1 (0.25x Parallax): Distant hills, drifting clouds & winter/night constellations
      const parX = -st.camX * 0.25;
      const parY = -st.camY * 0.22;
      if (isNight || curNode.data.season === "winter") {
        // Star constellation lines
        ctx.save();
        ctx.strokeStyle = "rgba(255, 240, 195, 0.22)";
        ctx.lineWidth = 1;
        const stars = [[48, 72], [96, 54], [148, 86], [220, 62], [288, 92], [336, 58]];
        ctx.beginPath();
        stars.forEach(([x, y], i) => {
          const rx = ((x + parX * 0.3) % W + W) % W;
          if (i === 0) ctx.moveTo(rx, y); else ctx.lineTo(rx, y);
        });
        ctx.stroke();
        stars.forEach(([x, y], i) => {
          const rx = ((x + parX * 0.3) % W + W) % W;
          const tw = 0.55 + 0.45 * Math.sin(st.tick * 0.06 + i * 1.3);
          ctx.fillStyle = `rgba(255, 244, 208, ${tw.toFixed(2)})`;
          ctx.beginPath(); ctx.arc(rx, y, 2, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
      } else {
        // Gentle parallax clouds
        ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
        const c1 = ((st.tick * 0.18 + parX) % (W + 120) + (W + 120)) % (W + 120) - 60;
        const c2 = ((st.tick * 0.11 + 190 + parX) % (W + 120) + (W + 120)) % (W + 120) - 60;
        ctx.beginPath(); ctx.ellipse(c1, 84, 44, 14, 0, 0, Math.PI * 2); ctx.ellipse(c1 + 22, 78, 28, 12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(c2, 132, 38, 12, 0, 0, Math.PI * 2); ctx.ellipse(c2 - 18, 126, 24, 10, 0, 0, Math.PI * 2); ctx.fill();
      }

      // Soft rolling hills (0.25x parallax)
      ctx.fillStyle = isNight ? "rgba(25, 38, 54, 0.3)" : "rgba(255, 255, 255, 0.26)";
      ctx.beginPath();
      ctx.ellipse(W * 0.22 + parX * 0.35, H * 0.28 + (parY % 60) * 0.2, 170, 68, 0, 0, Math.PI * 2);
      ctx.ellipse(W * 0.84 + parX * 0.25, H * 0.35 + (parY % 60) * 0.15, 185, 76, 0, 0, Math.PI * 2);
      ctx.fill();

      // Autumn soaring birds silhouette (echoing〈忘飞的鸽〉)
      if (!isNight && curNode.data.season === "autumn") {
        ctx.save();
        ctx.strokeStyle = "rgba(110, 74, 38, 0.48)";
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        for (let b = 0; b < 3; b++) {
          const bx = ((st.tick * 0.65 + b * 48) % (W + 80)) - 40;
          const by = 92 + b * 16 + Math.sin(st.tick * 0.08 + b) * 5;
          const flap = Math.sin(st.tick * 0.2 + b * 1.5) * 3.5;
          ctx.beginPath();
          ctx.moveTo(bx - 7, by + flap);
          ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
          ctx.quadraticCurveTo(bx + 3, by - 3, bx + 7, by + flap);
          ctx.stroke();
        }
        ctx.restore();
      }

      const coverArt = !coverScreen.classList.contains("away")
        && paintImage("cover.background", 0, 0, W, H, "cover");
      if (coverArt) return;
      paintImage("map.background." + (isNight ? "night" : curNode.data.season), 0, 0, W, H, "cover");

      // Helper: smooth curved musical-staff ribbon path between nodes
      function traceRibbon(fromIdx, toIdx, yOffset = 0) {
        ctx.beginPath();
        for (let i = fromIdx; i <= toIdx; i++) {
          const p = NODES[i];
          const x = sx(p.wx), y = sy(p.wy) + yOffset;
          if (i === fromIdx) {
            ctx.moveTo(x, y);
          } else {
            const prev = NODES[i - 1];
            const px0 = sx(prev.wx), py0 = sy(prev.wy) + yOffset;
            const midY = (py0 + y) / 2;
            ctx.bezierCurveTo(px0, midY, x, midY, x, y);
          }
        }
      }

      // Layer 2: Flowing Musical Staff Ribbon Road (Soft base + 5 staff lines + lit-up visited melody!)
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // Full soft ribbon base
      traceRibbon(0, NODES.length - 1, 0);
      ctx.strokeStyle = isNight ? "rgba(225, 236, 248, 0.22)" : sea.path;
      ctx.lineWidth = 28;
      ctx.stroke();

      // 5 delicate musical staff lines along the full path
      [-8, -4, 0, 4, 8].forEach((off) => {
        traceRibbon(0, NODES.length - 1, off);
        ctx.strokeStyle = isNight ? "rgba(255, 255, 255, 0.16)" : "rgba(34, 96, 76, 0.16)";
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // Lit-up golden/pine progress melody for months already walked!
      if (st.monthIdx > 0) {
        traceRibbon(0, st.monthIdx, 0);
        ctx.strokeStyle = isNight ? "rgba(245, 215, 132, 0.55)" : "rgba(34, 96, 76, 0.34)";
        ctx.lineWidth = 14;
        ctx.stroke();

        [-4, 0, 4].forEach((off) => {
          traceRibbon(0, st.monthIdx, off);
          ctx.strokeStyle = isNight ? "rgba(255, 232, 160, 0.85)" : "rgba(217, 139, 36, 0.72)";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        });
      }
      ctx.restore();

      // Seasonal roadside landmarks (Spring blossoms & puddles / Summer Qing-shan bamboo / Autumn trees / Winter warm-lit houses)
      NODES.forEach((n) => {
        const side = n.wx >= 0 ? 74 : -74;
        const tx = sx(n.wx + side);
        const ty = sy(n.wy - 14);
        if (ty < -80 || ty > H + 80) return;
        const sType = n.data.season;
        const sway = Math.sin(st.tick * 0.045 + n.index) * 3;

        if (sType === "summer") {
          // Swaying Hangzhou Qing-shan bamboo stalks
          ctx.save();
          [-7, 0, 7].forEach((bx, bi) => {
            const h = 36 + (bi % 2) * 10;
            ctx.strokeStyle = isNight ? "#2a4f46" : "#347a5b";
            ctx.lineWidth = 3.2;
            ctx.beginPath();
            ctx.moveTo(tx + bx, ty + 10);
            ctx.quadraticCurveTo(tx + bx + sway * 0.5, ty - h * 0.5, tx + bx + sway, ty - h);
            ctx.stroke();
            // Bamboo leaves
            ctx.fillStyle = isNight ? "#3a695d" : "#4ea17b";
            ctx.beginPath();
            ctx.ellipse(tx + bx + sway + 5, ty - h + 6, 6, 2.2, -0.4, 0, Math.PI * 2);
            ctx.ellipse(tx + bx + sway - 4, ty - h + 14, 5.5, 2, 0.4, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.restore();
        } else if (sType === "winter") {
          // Warm-lit little house silhouette (echoing HK stage "houses" & Qing Home)
          ctx.save();
          ctx.fillStyle = "#324457";
          roundRect(tx - 15, ty - 16, 30, 24, 3); ctx.fill();
          ctx.fillStyle = "#263647";
          ctx.beginPath(); ctx.moveTo(tx - 19, ty - 15); ctx.lineTo(tx, ty - 31); ctx.lineTo(tx + 19, ty - 15); ctx.closePath(); ctx.fill();
          // Glowing warm amber windows
          const glow = 0.82 + 0.18 * Math.sin(st.tick * 0.07 + n.index);
          ctx.fillStyle = `rgba(255, 212, 118, ${glow.toFixed(2)})`;
          roundRect(tx - 9, ty - 10, 7, 8, 1.5); ctx.fill();
          roundRect(tx + 2, ty - 10, 7, 8, 1.5); ctx.fill();
          ctx.restore();
        } else {
          // Spring blossom tree / Autumn golden tree
          ctx.fillStyle = "#75543a";
          roundRect(tx - 4, ty - 6, 8, 18, 3); ctx.fill();
          ctx.fillStyle = isNight ? "#2e4e4a" : SEASONS[sType].tree;
          ctx.beginPath();
          ctx.arc(tx + sway * 0.4, ty - 16, 16, 0, Math.PI * 2);
          ctx.arc(tx - 10 + sway * 0.3, ty - 10, 11, 0, Math.PI * 2);
          ctx.arc(tx + 10 + sway * 0.3, ty - 10, 11, 0, Math.PI * 2);
          ctx.fill();
          if (sType === "spring") {
            // Soft pink blossom buds + rain ripple puddle
            ctx.fillStyle = "#f7c4c9";
            ctx.beginPath(); ctx.arc(tx - 5, ty - 18, 2.5, 0, Math.PI * 2); ctx.arc(tx + 6, ty - 14, 2.2, 0, Math.PI * 2); ctx.fill();
            const rp = ((st.tick + n.index * 20) % 60) / 60;
            ctx.strokeStyle = `rgba(110, 165, 145, ${(1 - rp) * 0.45})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.ellipse(tx - side * 0.35, ty + 14, 4 + rp * 12, 2 + rp * 5, 0, 0, Math.PI * 2); ctx.stroke();
          }
        }
      });

      // Decay landing spring bounce
      if (st.tileAnim.pressBounce > 0.1) st.tileAnim.pressBounce *= 0.82;
      else st.tileAnim.pressBounce = 0;

      // Render 2.5D tiles back-to-front (higher index first since y decreases upward)
      for (let i = NODES.length - 1; i >= 0; i--) {
        const n = NODES[i];
        const x = sx(n.wx), y = sy(n.wy);
        if (y < -90 || y > H + 90) continue;
        const isCurrent = i === st.monthIdx;
        const isPast = i < st.monthIdx;
        const openT = isCurrent && (st.phase === "tile_open" || st.phase === "tile_sleep") ? st.tileAnim.openT : 0;
        const dip = isCurrent ? st.tileAnim.pressBounce : 0;
        draw25DTile(x, y, n, isCurrent, isPast, openT, dip);
      }

      // Advance player hop
      if (st.player.hopT < 1) {
        st.player.hopT = Math.min(1, st.player.hopT + 0.055);
        const t = st.player.hopT;
        st.player.wx = st.player.fromX + (st.player.toX - st.player.fromX) * t;
        st.player.wy = st.player.fromY + (st.player.toY - st.player.fromY) * t;
        if (st.player.hopT >= 1) onLandOnTile();
      }

      const px = sx(st.player.wx);
      const py = sy(st.player.wy);
      const hopLift = st.player.hopT < 1 ? Math.sin(st.player.hopT * Math.PI) * 48 : 0;

      // Golden ripple ring on landing / tile open
      if (st.tileAnim.rippleAlpha > 0.02) {
        st.tileAnim.rippleR += 2.6;
        st.tileAnim.rippleAlpha *= 0.91;
        ctx.save();
        ctx.strokeStyle = `rgba(245, 194, 76, ${st.tileAnim.rippleAlpha.toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(sx(curNode.wx), sy(curNode.wy) + 2, st.tileAnim.rippleR, st.tileAnim.rippleR * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Render characters on current tile
      if (st.phase === "tile_sleep") {
        if (st.tileAnim.openT < 1) st.tileAnim.openT = Math.min(1, st.tileAnim.openT + 0.08);
        if (st.tileAnim.openT < 0.5) {
          drawHDChar(px, py - 4, QF_PAL, "jump", st.player.facingLeft, 1.12);
        }
      } else if (st.phase === "tile_open") {
        if (st.tileAnim.openT < 1) st.tileAnim.openT = Math.min(1, st.tileAnim.openT + 0.085);
        if (st.tileAnim.openT > 0.35 && st.tileAnim.partnerPopT < 1) {
          st.tileAnim.partnerPopT = Math.min(1, st.tileAnim.partnerPopT + 0.08);
          if (st.tileAnim.partnerPopT >= 1 && st.tileAnim.clapSpark === 0) {
            st.tileAnim.clapSpark = 40;
            st.tileAnim.rippleR = 14;
            st.tileAnim.rippleAlpha = 0.95;
            spawnBurst(curNode.wx, curNode.wy - 34, ["#f5c24c", "#cf4c3a", "#fcf9f2", "#22604c"], 20, true);
          }
        }
        const popLift = Math.sin(st.tileAnim.partnerPopT * Math.PI) * 38;
        const clapped = st.tileAnim.partnerPopT >= 1;
        const bob = clapped ? Math.sin(st.tick * 0.12) * 2 : 0;

        drawHDChar(sx(curNode.wx) - 18, sy(curNode.wy) - 4 + bob, QF_PAL, clapped ? "clap" : "idle", false, 1);
        if (curNode.data.partner && st.tileAnim.partnerPopT > 0) {
          drawHDChar(sx(curNode.wx) + 19, sy(curNode.wy) - 4 - popLift + bob, curNode.data.partner, clapped ? "clap" : "jump", true, clapped ? 1 : 1.1);
        }

        // Crisp high-five ring & badge
        if (st.tileAnim.clapSpark > 0) {
          st.tileAnim.clapSpark--;
          const p = 1 - st.tileAnim.clapSpark / 40;
          ctx.save();
          ctx.strokeStyle = `rgba(207, 76, 58, ${(1 - p) * 0.8})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx(curNode.wx), sy(curNode.wy) - 34, 8 + p * 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#cf4c3a";
          ctx.font = "800 14px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("★ 啪！击掌！", sx(curNode.wx), sy(curNode.wy) - 68 - p * 10);
          ctx.restore();
        }
      } else {
        const pose = st.player.hopT < 1 ? "jump" : "idle";
        const stretch = st.player.hopT < 1
          ? (st.player.hopT < 0.25 || st.player.hopT > 0.75 ? 1.12 : 0.94)
          : (st.tileAnim.pressBounce > 1 ? 0.86 : 1);
        drawHDChar(px, py - 4 - hopLift + st.tileAnim.pressBounce, QF_PAL, pose, st.player.facingLeft, stretch);
      }

      // Draw seasonal ambient weather particles (rain / fireflies / leaves / snow)
      drawAmbientWeather(curNode.data.season, isNight);

      // Draw burst particles
      drawParticles(sx, sy);
    }

    function drawAmbientWeather(season, isNight) {
      ambientFlakes.forEach((f) => {
        f.y += f.spdY * (season === "spring" && !isNight ? 3.2 : 1);
        f.x += f.spdX + Math.sin(st.tick * 0.02 + f.phase) * 0.35;
        if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; }
        if (f.x < -12) f.x = W + 12;
        if (f.x > W + 12) f.x = -12;

        if (isNight || season === "summer") {
          ctx.fillStyle = isNight ? "rgba(255, 240, 185, 0.55)" : "rgba(245, 232, 130, 0.65)";
          ctx.beginPath(); ctx.arc(f.x, f.y, f.size * 0.55, 0, Math.PI * 2); ctx.fill();
        } else if (season === "spring") {
          ctx.strokeStyle = "rgba(110, 165, 145, 0.35)";
          ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - 3, f.y + 10); ctx.stroke();
        } else if (season === "autumn") {
          ctx.fillStyle = "rgba(218, 138, 48, 0.58)";
          ctx.beginPath(); ctx.ellipse(f.x, f.y, f.size, f.size * 0.55, f.phase, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
          ctx.beginPath(); ctx.arc(f.x, f.y, f.size * 0.65, 0, Math.PI * 2); ctx.fill();
        }
      });
    }

    // =========================================================================
    // FAKE FIREWORKS SCENE
    // =========================================================================
    function drawFireworks() {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#101926");
      g.addColorStop(1, "#22354a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      paintImage("scene.fireworks", 0, 0, W, H, "cover");

      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = "rgba(255, 244, 210, 0.65)";
        ctx.beginPath();
        ctx.arc((i * 53 + 17) % W, (i * 37 + 23) % (H * 0.65), 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Launch rising firework rockets with glowing trails!
      if (st.tick % 20 === 0) {
        const palettes = [
          ["#f7c959", "#ff7c66", "#fff6d9"],
          ["#7ee0b8", "#b3f0d8", "#ffffff"],
          ["#9cc4ff", "#e8b3ff", "#ffffff"]
        ];
        st.rockets.push({
          x: 60 + Math.random() * (W - 120),
          y: H * 0.78,
          vx: (Math.random() - 0.5) * 1.1,
          vy: -(7.2 + Math.random() * 2.4),
          targetY: 110 + Math.random() * (H * 0.28),
          cols: palettes[Math.floor(Math.random() * palettes.length)]
        });
      }

      st.rockets = st.rockets.filter((rk) => {
        rk.x += rk.vx;
        rk.y += rk.vy;
        rk.vy += 0.11;
        // Rocket trail glow
        ctx.strokeStyle = "rgba(255, 228, 156, 0.75)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(rk.x, rk.y);
        ctx.lineTo(rk.x - rk.vx * 4, rk.y - rk.vy * 3.5);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(rk.x, rk.y, 2.5, 0, Math.PI * 2); ctx.fill();

        if (rk.y <= rk.targetY || rk.vy >= -0.6) {
          spawnBurst(rk.x, rk.y, rk.cols, 28, false);
          spawnBurst(rk.x, rk.y, ["#ffffff", rk.cols[0]], 10, false);
          sfx.firework();
          return false;
        }
        return true;
      });

      // Rooftop silhouette + happy hopping Qingfeng watching fireworks!
      ctx.fillStyle = "#14202b";
      ctx.fillRect(0, H * 0.78, W, H * 0.22);
      const cheerHop = Math.abs(Math.sin(st.tick * 0.14)) * 12;
      drawHDChar(W / 2, H * 0.78 + 2 - cheerHop, QF_PAL, cheerHop > 5 ? "jump" : "clap", false, 1);

      drawParticles((x) => x, (y) => y);
    }

    // =========================================================================
    // MORNING BEDROOM SCENE (Crisp HD-2D Sunlit Room + Twin-Bell Alarm Clock)
    // =========================================================================
    function drawBedroom() {
      const sx = st.bedroom.screenShake > 0 ? Math.sin(st.tick * 2.4) * 4 : 0;
      if (st.bedroom.screenShake > 0) st.bedroom.screenShake--;

      ctx.save();
      ctx.translate(sx, 0);

      // Warm cream bedroom wall & wood floor
      const floorY = H * 0.62;
      ctx.fillStyle = "#f5ebd8";
      ctx.fillRect(0, 0, W, floorY);
      ctx.fillStyle = "#cfa77a";
      ctx.fillRect(0, floorY, W, H - floorY);
      ctx.fillStyle = "#ab8256";
      ctx.fillRect(0, floorY, W, 6);

      paintImage("scene.bedroom", 0, 0, W, H, "cover");

      // Sunlit Open Window
      const winW = 160, winH = 112;
      const winX = W / 2 - winW / 2;
      const winY = floorY - 210;
      if (!paintImage("scene.window", winX - 7, winY - 7, winW + 14, winH + 14)) {
        ctx.fillStyle = "#6c4b32";
        roundRect(winX - 7, winY - 7, winW + 14, winH + 14, 10); ctx.fill();
        ctx.fillStyle = "#b8dff2";
        roundRect(winX, winY, winW, winH, 6); ctx.fill();
        // Morning sun
        ctx.fillStyle = "#ffd66b";
        ctx.beginPath(); ctx.arc(winX + winW - 36, winY + 34, 18, 0, Math.PI * 2); ctx.fill();
        // Window crossbars
        ctx.fillStyle = "#6c4b32";
        ctx.fillRect(W / 2 - 3, winY, 6, winH);
        ctx.fillRect(winX, winY + winH / 2 - 3, winW, 6);

      }

      // Diagonal morning sunbeam
      ctx.fillStyle = "rgba(255, 232, 158, 0.24)";
      ctx.beginPath();
      ctx.moveTo(winX, winY + winH);
      ctx.lineTo(winX + winW, winY + winH);
      ctx.lineTo(W * 0.88, floorY + 30);
      ctx.lineTo(W * 0.12, floorY + 30);
      ctx.closePath();
      ctx.fill();

      // Nightstand + Retro Twin-Bell Alarm Clock
      const nsX = W / 2 + 86;
      const nsY = floorY - 58;
      ctx.fillStyle = "#8a6240";
      roundRect(nsX, nsY, 58, 62, 7); ctx.fill();
      ctx.fillStyle = "#704d30";
      roundRect(nsX + 7, nsY + 9, 44, 18, 4); ctx.fill();

      const ringJ = st.bedroom.alarmRing > 0 ? Math.sin(st.tick * 2.8) * 4 : 0;
      const isRinging = st.bedroom.alarmRing > 0;
      if (st.bedroom.alarmRing > 0) st.bedroom.alarmRing--;
      const cx = nsX + 29 + ringJ;
      const cy = nsY - 16;
      // Expanding soundwave arcs when alarm rings!
      if (isRinging) {
        const wv = (st.tick % 18) / 18;
        ctx.save();
        ctx.strokeStyle = `rgba(207, 76, 58, ${(1 - wv) * 0.85})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy - 4, 22 + wv * 18, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy - 4, 28 + wv * 22, -Math.PI * 0.8, -Math.PI * 0.2);
        ctx.stroke();
        ctx.restore();
      }
      if (!paintImage("scene.alarm", cx - 20, cy - 20, 40, 40)) {
        // Bells
        ctx.fillStyle = "#e59b32";
        ctx.beginPath(); ctx.arc(cx - 12, cy - 12, 7, 0, Math.PI * 2); ctx.arc(cx + 12, cy - 12, 7, 0, Math.PI * 2); ctx.fill();
        // Clock body
        ctx.fillStyle = "#cf4c3a";
        ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fffdf6";
        ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#1d2622"; ctx.lineWidth = 2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 7); ctx.moveTo(cx, cy); ctx.lineTo(cx + 6, cy + 2); ctx.stroke();

      }

      // Big Cozy Bed with Qingfeng!
      const bShake = st.bedroom.bedShake > 0 ? Math.sin(st.tick * 2.3) * 5 : 0;
      if (st.bedroom.bedShake > 0) st.bedroom.bedShake--;
      const bx = W / 2 - 120 + bShake;
      const by = floorY - 72;

      if (!paintImage("scene.bed", bx, by - 14, 190, 90)) {
        // Bed frame & headboard
        ctx.fillStyle = "#6b4a2f";
        roundRect(bx, by - 14, 16, 90, 6); ctx.fill();
        roundRect(bx + 174, by + 16, 16, 60, 6); ctx.fill();
        ctx.fillStyle = "#8a6240";
        roundRect(bx + 12, by + 42, 168, 28, 8); ctx.fill();
        // Mattress & pillow
        ctx.fillStyle = "#fcf9f2";
        roundRect(bx + 16, by + 26, 160, 22, 8); ctx.fill();
        ctx.fillStyle = "#ffffff";
        roundRect(bx + 20, by + 10, 42, 22, 10); ctx.fill();

        // Qingfeng resting on pillow
        ctx.fillStyle = "#fce2c8";
        ctx.beginPath(); ctx.arc(bx + 44, by + 18, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = QF_PAL.hair;
        ctx.beginPath(); ctx.arc(bx + 41, by + 14, 16.5, Math.PI * 0.78, Math.PI * 1.95); ctx.fill();
        // Eyes (scrunched when shaken, peaceful when resting)
        ctx.strokeStyle = "#1d2622"; ctx.lineWidth = 2; ctx.lineCap = "round";
        if (st.bedroom.bedShake > 0) {
          ctx.beginPath();
          ctx.moveTo(bx + 38, by + 17); ctx.lineTo(bx + 43, by + 20); ctx.lineTo(bx + 38, by + 23);
          ctx.moveTo(bx + 54, by + 17); ctx.lineTo(bx + 49, by + 20); ctx.lineTo(bx + 54, by + 23);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(bx + 38, by + 20); ctx.lineTo(bx + 44, by + 20);
          ctx.moveTo(bx + 49, by + 20); ctx.lineTo(bx + 55, by + 20);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(235, 130, 118, 0.5)";
        ctx.beginPath(); ctx.ellipse(bx + 35, by + 24, 3.5, 2, 0, 0, Math.PI * 2); ctx.fill();

        // Pine-green fluffy quilt
        const lift = Math.min(12, st.bedroom.tuckLevel * 2);
        ctx.fillStyle = "#22604c";
        roundRect(bx + 56 - lift, by + 12 - lift * 0.4, 120 + lift, 38 + lift * 0.4, 12); ctx.fill();
        ctx.fillStyle = "#e0efe9";
        roundRect(bx + 56 - lift, by + 12 - lift * 0.4, 14, 38 + lift * 0.4, 6); ctx.fill();
        // Quilt stars
        ctx.fillStyle = "#f5d784";
        ctx.beginPath();
        ctx.arc(bx + 98, by + 26, 3.5, 0, Math.PI * 2);
        ctx.arc(bx + 136, by + 32, 3.5, 0, Math.PI * 2);
        ctx.fill();

      }

      // Floating crisp Zzz or Hearts
      if (st.bedroom.hearts > 0) {
        st.bedroom.hearts--;
        ctx.fillStyle = "#e06d5c";
        ctx.font = "700 18px sans-serif";
        ctx.fillText("♥", bx + 66, by - 6 - (30 - st.bedroom.hearts) * 0.8);
        ctx.fillText("♥", bx + 106, by - 16 - (30 - st.bedroom.hearts) * 0.7);
      } else {
        const p = (st.tick % 90) / 90;
        ctx.fillStyle = "#45658a";
        ctx.font = "700 15px ui-monospace, monospace";
        ctx.fillText("z", bx + 62, by - 6 - p * 22);
        ctx.font = "700 19px ui-monospace, monospace";
        ctx.fillText("Z", bx + 80, by - 18 - ((p + 0.35) % 1) * 26);
      }

      drawParticles((x) => x, (y) => y);
      ctx.restore();
    }

    function drawParticles(mapX, mapY) {
      st.particles = st.particles.filter((p) => p.life > 0);
      st.particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.1;
        p.life--;
        const x = p.worldSpace ? mapX(p.x) : p.x;
        const y = p.worldSpace ? mapY(p.y) : p.y;
        ctx.fillStyle = p.col;
        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function loop() {
      stepLiveDisplay(performance.now());
      st.tick++;
      if (st.phase === "asset-detail") drawAssetDetail();
      else if (st.phase === "fireworks") drawFireworks();
      else if (st.phase === "bedroom") drawBedroom();
      else drawMapWorld();
      requestAnimationFrame(loop);
    }

    // =========================================================================
    // UI FLOW & MULTI-EVENT SWIPEABLE CARDS
    // =========================================================================
    const hudMonthText = document.getElementById("hudMonthText");
    const hudDots = document.getElementById("hudDots");
    const coverScreen = document.getElementById("coverScreen");
    const flipPromptBtn = document.getElementById("flipPromptBtn");
    const storySheet = document.getElementById("storySheet");
    const sheetTitle = document.getElementById("sheetTitle");
    const sheetBadge = document.getElementById("sheetBadge");
    const evDate = document.getElementById("evDate");
    const evPager = document.getElementById("evPager");
    const evCounter = document.getElementById("evCounter");
    const evHeading = document.getElementById("evHeading");
    const evBody = document.getElementById("evBody");
    const evDialogue = document.getElementById("evDialogue");
    const cardDots = document.getElementById("cardDots");
    const cardPrevBtn = document.getElementById("cardPrevBtn");
    const cardNextBtn = document.getElementById("cardNextBtn");
    const prevMonthBtn = document.getElementById("prevMonthBtn");
    const nextMonthBtn = document.getElementById("nextMonthBtn");
    const eventCardBox = document.getElementById("eventCardBox");

    const fwBanner = document.getElementById("fwBanner");
    const windowShutters = document.getElementById("windowShutters");
    const bedroomLayer = document.getElementById("bedroomLayer");
    const slamBtn = document.getElementById("slamBtn");
    const skipBtn = document.getElementById("skipBtn");

    function renderHUD() {
      if (st.phase === "bedroom") hudMonthText.textContent = "青 Home 卧室";
      else if (st.phase === "fireworks") hudMonthText.textContent = "2026 岁末";
      else hudMonthText.textContent = `${st.monthIdx + 1} 月 / 12 月`;

      if (skipBtn) {
        skipBtn.classList.toggle("hidden", st.phase === "bedroom" || st.phase === "fireworks");
      }

      hudDots.innerHTML = GAME_CONFIG.months
        .map((_, i) => {
          const cls = st.phase === "bedroom" || i < st.monthIdx ? "h-dot done" : i === st.monthIdx ? "h-dot now" : "h-dot";
          return `<button type="button" class="${cls}" data-midx="${i}" aria-label="跳去 ${i + 1} 月" title="跳去 ${i + 1} 月"></button>`;
        })
        .join("");
    }

    const comicBubbles = document.getElementById("comicBubbles");

    function clearComicBubbles() {
      if (comicBubbles) comicBubbles.replaceChildren();
    }

    function showComicBubbles(card, mode) {
      if (!comicBubbles) return;
      comicBubbles.replaceChildren();
      if (!card) return;
      if (card.dialogue) {
        const b1 = document.createElement("div");
        b1.className = "comic-bubble left";
        b1.innerHTML = `<span class="cb-speaker">青峰</span>${card.dialogue.qf.replace(/</g, "&lt;")}`;
        const b2 = document.createElement("div");
        b2.className = "comic-bubble right";
        b2.innerHTML = `<span class="cb-speaker">${card.dialogue.partnerName.replace(/</g, "&lt;")}</span>${card.dialogue.partner.replace(/</g, "&lt;")}`;
        comicBubbles.append(b1, b2);
        requestAnimationFrame(() => {
          setTimeout(() => b1.classList.add("pop"), 80);
          setTimeout(() => b2.classList.add("pop"), 460);
        });
      } else if (card.sleepLine || mode === "sleep") {
        const line = card.sleepLine || "Zzz… 休眠充电中…";
        const bc = document.createElement("div");
        bc.className = "comic-bubble cloud";
        bc.innerHTML = `<span class="cb-speaker">被窝梦话</span>${line.replace(/</g, "&lt;")}`;
        comicBubbles.append(bc);
        requestAnimationFrame(() => setTimeout(() => bc.classList.add("pop"), 120));
      }
    }

    function spawnFloatText(text, kind, xPct = 50, yPct = 70) {
      if (!comicBubbles) return;
      const el = document.createElement("div");
      el.className = "float-fx " + kind;
      el.textContent = text;
      el.style.left = (xPct + (Math.random() - 0.5) * 16) + "%";
      el.style.top = yPct + "%";
      comicBubbles.append(el);
      setTimeout(() => el.remove(), 920);
    }

    function hideBottomUI() {
      flipPromptBtn.classList.add("hidden");
      storySheet.classList.remove("visible");
      storySheet.classList.add("hidden");
      clearComicBubbles();
    }

    function hopToMonth(idx) {
      if (st.phase === "bedroom" || st.phase === "fireworks") {
        counter?.stop();
        fwBanner.classList.remove("show");
        windowShutters.classList.remove("active", "open");
        bedroomLayer.classList.remove("show");
        bedroomLayer.classList.add("hidden");
      }
      coverScreen.classList.add("away");
      const target = NODES[idx];
      st.player.facingLeft = target.wx < st.player.wx;
      st.monthIdx = idx;
      st.cardIdx = 0;
      st.phase = "hop";

      st.player.fromX = st.player.wx;
      st.player.fromY = st.player.wy;
      st.player.toX = target.wx;
      st.player.toY = target.wy;
      st.player.hopT = 0;

      st.tileAnim.openT = 0;
      st.tileAnim.partnerPopT = 0;
      st.tileAnim.clapSpark = 0;
      st.tileAnim.pressBounce = 0;

      hideBottomUI();
      renderHUD();
      sfx.hop();
    }

    function onLandOnTile() {
      const m = GAME_CONFIG.months[st.monthIdx];
      const n = NODES[st.monthIdx];
      st.tileAnim.pressBounce = 9; // Spring dip on landing!
      st.tileAnim.rippleR = 12;
      st.tileAnim.rippleAlpha = 0.85;
      // Soft landing dust puffs
      spawnBurst(n.wx, n.wy + 2, ["#ffffff", "#efe8d8", "#dce8df"], 8, true);
      st.phase = "tile_wait";
      flipPromptBtn.textContent = m.mode === "sleep" ? `踩开 ${m.month} 月休眠格` : `踩开 ${m.month} 月机关格！`;
      flipPromptBtn.classList.remove("hidden");
    }

    function openCurrentTile() {
      if (st.phase !== "tile_wait") return;
      const m = GAME_CONFIG.months[st.monthIdx];
      const n = NODES[st.monthIdx];
      flipPromptBtn.classList.add("hidden");
      st.tileAnim.pressBounce = 7;

      if (m.mode === "work") {
        st.phase = "tile_open";
        sfx.flip();
        spawnBurst(n.wx, n.wy - 10, [m.tileColor, "#f7d574", "#fcf9f2", "#22604c"], 22, true);
        setTimeout(() => showStorySheet(m), 320);
      } else {
        st.phase = "tile_sleep";
        sfx.sleep();
        spawnBurst(n.wx, n.wy - 8, ["#a7c4e5", "#fcf9f2", "#f5d784"], 14, true);
        setTimeout(() => showStorySheet(m), 300);
      }
    }

    function appendDialogue(className, name, line) {
      const container = document.createElement("div");
      const speaker = document.createElement("strong");
      speaker.className = className;
      speaker.textContent = name;
      container.append(speaker, line);
      evDialogue.append(container);
    }

    function renderEventCard() {
      const m = GAME_CONFIG.months[st.monthIdx];
      const cards = m.cards;
      const c = cards[st.cardIdx];

      evDate.textContent = c.date;
      evHeading.textContent = c.heading;
      evBody.textContent = c.body;

      // Trigger smooth slide-in on card switch & sync overhead comic speech bubbles!
      eventCardBox.classList.remove("card-anim");
      void eventCardBox.offsetWidth;
      eventCardBox.classList.add("card-anim");
      showComicBubbles(c, m.mode);

      evDialogue.replaceChildren();
      if (c.dialogue) {
        appendDialogue("qf", "青峰：", c.dialogue.qf);
        appendDialogue("pt", c.dialogue.partnerName + "：", c.dialogue.partner);
      } else if (c.sleepLine) {
        appendDialogue("sl", "被窝梦话：", c.sleepLine);
      }
      evDialogue.classList.toggle("hidden", !c.dialogue && !c.sleepLine);

      if (cards.length > 1) {
        evPager.classList.remove("hidden");
        evCounter.textContent = `${st.cardIdx + 1} / ${cards.length}`;
        cardPrevBtn.disabled = st.cardIdx === 0;
        cardNextBtn.disabled = st.cardIdx === cards.length - 1;
        cardDots.classList.remove("hidden");
        cardDots.innerHTML = cards
          .map((_, i) => `<button type="button" class="c-dot ${i === st.cardIdx ? "active" : ""}" data-cidx="${i}" aria-label="第${i + 1}张"></button>`)
          .join("");
      } else {
        evPager.classList.add("hidden");
        cardDots.classList.add("hidden");
      }
    }

    function showStorySheet(m) {
      st.cardIdx = 0;
      sheetTitle.textContent = m.title;
      if (m.mode === "work") {
        sheetBadge.textContent = `击掌：${m.partner.name}`;
        sheetBadge.className = "sheet-badge work";
      } else {
        sheetBadge.textContent = "休眠睡觉月";
        sheetBadge.className = "sheet-badge sleep";
      }
      prevMonthBtn.disabled = st.monthIdx === 0;
      nextMonthBtn.textContent = st.monthIdx === 11 ? "和 2026 说再见 →" : `跳去 ${m.month + 1} 月 →`;

      renderEventCard();
      storySheet.classList.remove("hidden");
      requestAnimationFrame(() => storySheet.classList.add("visible"));
    }

    function triggerFinaleTransition() {
      hideBottomUI();
      st.phase = "fireworks";
      renderHUD();
      fwBanner.classList.add("show");
      // Pre-warm global counter snapshot during the 2.3s fireworks so numbers are ready when shutters open
      counter?.start();

      setTimeout(() => {
        if (st.phase !== "fireworks") return;
        fwBanner.classList.remove("show");
        windowShutters.classList.add("active");
        windowShutters.classList.remove("open");

        setTimeout(() => {
          st.phase = "bedroom";
          renderHUD();
          liveDisplay.lastFrameAt = performance.now();
          updateSyncUI();
          counter?.start();
          windowShutters.classList.add("open");
          bedroomLayer.classList.remove("hidden");
          requestAnimationFrame(() => bedroomLayer.classList.add("show"));
          sfx.slam();
          st.bedroom.alarmRing = 28;
          st.bedroom.bedShake = 20;

          setTimeout(() => windowShutters.classList.remove("active"), 1000);
        }, 420);
      }, 2300);
    }

    function updateSyncUI() {
      const wake = counter ? (liveDisplay.wake === null ? null : Math.floor(liveDisplay.wake)) : st.votes.wake;
      const tuck = counter ? (liveDisplay.tuck === null ? null : Math.floor(liveDisplay.tuck)) : st.votes.tuck;
      const total = (wake ?? 0) + (tuck ?? 0);
      const wakePercent = total ? Math.round(wake / total * 100) : 50;
      document.getElementById("wakeNum").textContent = wake === null ? "—" : wake.toLocaleString("zh-CN");
      document.getElementById("tuckNum").textContent = tuck === null ? "—" : tuck.toLocaleString("zh-CN");
      document.getElementById("barWake").style.width = wakePercent + "%";
      document.getElementById("barTuck").style.width = (100 - wakePercent) + "%";
      const syncStatus = document.getElementById("syncStatus");

      if (previewMode) {
        syncStatus.textContent = "素材预览";
        return;
      }
      if (counter) {
        const myWake = counterState?.localWake ?? 0;
        const myTuck = counterState?.localTuck ?? 0;
        const partCount = liveDisplay.participants ?? counterState?.wakeParticipants ?? null;
        participantLine.hidden = false;
        recentLine.hidden = false;
        document.getElementById("participantNum").textContent = partCount === null ? "—" : partCount.toLocaleString("zh-CN");
        recentLine.textContent = "全网歌迷实时叫醒中";
        if (myWake + myTuck === 0) {
          syncStatus.textContent = "快拍响大闹钟，叫醒休眠中的青峰！";
        } else if (myWake > 0 && myTuck > 0) {
          syncStatus.textContent = `你已拍响 ${myWake} 次闹钟 · 盖了 ${myTuck} 次被子`;
        } else if (myWake > 0) {
          syncStatus.textContent = `你已拍响 ${myWake} 次闹钟`;
        } else {
          syncStatus.textContent = `你已悄悄帮他盖了 ${myTuck} 次被子`;
        }
        return;
      }
      syncStatus.textContent = st.votes.myCount > 0
        ? `你已互动 ${st.votes.myCount} 次`
        : "快拍响大闹钟，叫醒休眠中的青峰！";
    }

    function voteBedroom(kind) {
      if (counter) {
        counter.record(kind);
        // Immediate optimistic +1 on screen so every tap feels instant with zero sync lag
        if (kind === "wake") {
          liveDisplay.wake = (liveDisplay.wake ?? (counterState?.wake ?? 0)) + 1;
          liveDisplay.shownWakeInt = Math.floor(liveDisplay.wake);
          if (!liveDisplay.localWokeOnce) {
            liveDisplay.localWokeOnce = true;
            try {
              localStorage.setItem("wqf_2026_woke_once", "1");
              document.cookie = "wqf_2026_woke=1; Max-Age=31536000; Path=/; SameSite=Lax";
            } catch {}
            liveDisplay.participants = Math.max(liveDisplay.participants ?? 0, (counterState?.wakeParticipants ?? 0) + 1);
          }
        } else {
          liveDisplay.tuck = (liveDisplay.tuck ?? (counterState?.tuck ?? 0)) + 1;
          liveDisplay.shownTuckInt = Math.floor(liveDisplay.tuck);
        }
      } else if (!previewMode) {
        st.votes[kind]++;
        st.votes.myCount++;
        try { localStorage.setItem("wqf_2026_hd2d_votes", JSON.stringify(st.votes)); } catch {}
        syncCloud(kind);
      }
      saveDisplayProgress();
      updateSyncUI();

      const q = document.getElementById("bedQuote");
      if (kind === "wake") {
        const now = Date.now();
        st.bedroom.wakeCombo = (now - st.bedroom.lastWakeAt < 1800) ? st.bedroom.wakeCombo + 1 : 1;
        st.bedroom.lastWakeAt = now;
        slamBtn.classList.add("pressed");
        setTimeout(() => slamBtn.classList.remove("pressed"), 110);
        st.bedroom.bedShake = 24;
        st.bedroom.alarmRing = 34;
        st.bedroom.screenShake = 12;
        spawnBurst(W / 2 + 115, H * 0.62 - 74, ["#cf4c3a", "#f5c24c", "#fff6d9"], 18, false);
        const comboMsg = st.bedroom.wakeCombo >= 5
          ? `连击 ×${st.bedroom.wakeCombo}！闹钟要拍烂啦！`
          : st.bedroom.wakeCombo >= 2
          ? `啪！连击 ×${st.bedroom.wakeCombo}！`
          : "啪！叫起床 +1";
        spawnFloatText(comboMsg, "wake", 50, 68);
        sfx.slam();
        q.textContent = GAME_CONFIG.wakeReplies[Math.floor(Math.random() * GAME_CONFIG.wakeReplies.length)];
      } else {
        st.bedroom.tuckLevel = Math.min(6, st.bedroom.tuckLevel + 1);
        st.bedroom.hearts = 30;
        spawnBurst(W / 2 - 20, H * 0.62 - 44, ["#7ea6d6", "#e0efe9", "#f28c7d"], 12, false);
        spawnFloatText("盖好被子 +1 ♥", "tuck", 44, 72);
        sfx.tuck();
        q.textContent = GAME_CONFIG.tuckReplies[Math.floor(Math.random() * GAME_CONFIG.tuckReplies.length)];
      }
    }

    // Touch swipe for multi-event cards!
    let touchStartX = 0;
    eventCardBox.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
    eventCardBox.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - touchStartX;
      const cards = GAME_CONFIG.months[st.monthIdx].cards;
      if (dx < -36 && st.cardIdx < cards.length - 1) { st.cardIdx++; renderEventCard(); }
      else if (dx > 36 && st.cardIdx > 0) { st.cardIdx--; renderEventCard(); }
    }, { passive: true });

    // Button bindings
    document.getElementById("startBtn").addEventListener("click", () => {
      coverScreen.classList.add("away");
      hopToMonth(0);
    });

    flipPromptBtn.addEventListener("click", openCurrentTile);
    hudDots.addEventListener("click", (e) => {
      const dot = e.target.closest("[data-midx]");
      if (!dot) return;
      const idx = Number(dot.dataset.midx);
      if (idx >= 0 && idx < NODES.length) hopToMonth(idx);
    });
    canvas.addEventListener("click", (e) => {
      if (st.phase === "cover" || st.phase === "fireworks" || st.phase === "bedroom" || st.phase === "hop") return;
      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      // Allow tapping ANY visible stepping stone (ahead or behind!) to jump straight there
      for (let i = 0; i < NODES.length; i++) {
        const n = NODES[i];
        const nx = W / 2 + (n.wx - st.camX);
        const ny = H * 0.44 + (n.wy - st.camY);
        if (Math.abs(clickX - nx) <= 46 && Math.abs(clickY - ny) <= 32) {
          if (i === st.monthIdx) {
            if (st.phase === "tile_wait") openCurrentTile();
            return;
          }
          hopToMonth(i);
          return;
        }
      }
      if (st.phase === "tile_wait") openCurrentTile();
    });

    cardPrevBtn.addEventListener("click", () => { if (st.cardIdx > 0) { st.cardIdx--; renderEventCard(); } });
    cardNextBtn.addEventListener("click", () => {
      const len = GAME_CONFIG.months[st.monthIdx].cards.length;
      if (st.cardIdx < len - 1) { st.cardIdx++; renderEventCard(); }
    });
    cardDots.addEventListener("click", (e) => {
      const d = e.target.closest("[data-cidx]");
      if (d) { st.cardIdx = Number(d.dataset.cidx); renderEventCard(); }
    });

    prevMonthBtn.addEventListener("click", () => { if (st.monthIdx > 0) hopToMonth(st.monthIdx - 1); });
    nextMonthBtn.addEventListener("click", () => {
      if (st.monthIdx === 11) triggerFinaleTransition();
      else hopToMonth(st.monthIdx + 1);
    });

    document.getElementById("skipBtn").addEventListener("click", () => {
      coverScreen.classList.add("away");
      hideBottomUI();
      triggerFinaleTransition();
    });

    document.getElementById("soundBtn").addEventListener("click", (e) => {
      soundOn = !soundOn;
      e.currentTarget.textContent = soundOn ? "音效 开" : "音效 关";
    });

    slamBtn.addEventListener("click", () => voteBedroom("wake"));
    document.getElementById("tuckBtn").addEventListener("click", () => voteBedroom("tuck"));

    document.getElementById("replayBtn").addEventListener("click", () => {
      counter?.stop();
      bedroomLayer.classList.remove("show");
      bedroomLayer.classList.add("hidden");
      st.player.wx = NODES[0].wx;
      st.player.wy = NODES[0].wy;
      hopToMonth(0);
    });

    function selectScene(scene) {
      const [kind, slug] = scene.split(":");
      const months = GAME_CONFIG.months;
      let index = Number(slug) - 1;
      if (kind === "map") index = months.findIndex(month => slug === "night" ? month.mode === "sleep" : month.season === slug);
      if (kind === "tile") index = months.findIndex(month => month.mode === slug);
      if (!(index >= 0 && index < months.length)) index = 0;
      const node = NODES[index];
      st.monthIdx = index;
      st.cardIdx = 0;
      st.player.hopT = 1;
      st.player.wx = node.wx;
      st.player.wy = node.wy;
      st.camX = node.wx * 0.42;
      st.camY = node.wy + H * 0.14;
      st.particles = [];
      Object.assign(st.tileAnim, { openT: 0, pressBounce: 0, partnerPopT: 0, clapSpark: 0 });
      hideBottomUI();
      coverScreen.classList.toggle("away", kind !== "cover");
      bedroomLayer.classList.toggle("hidden", kind !== "bedroom");
      bedroomLayer.classList.toggle("show", kind === "bedroom");
      fwBanner.classList.toggle("show", kind === "fireworks");
      windowShutters.classList.remove("open");
      windowShutters.classList.toggle("active", kind === "shutter");

      if (["bedroom", "fireworks"].includes(kind)) st.phase = kind;
      else if (kind === "character" || kind === "partner" || kind === "tile") {
        st.phase = "asset-detail";
        st.assetDetail = { kind, slug, node };
      } else if (kind === "month" || slug === "night") {
        st.phase = node.data.mode === "sleep" ? "tile_sleep" : "tile_open";
        Object.assign(st.tileAnim, { openT: 1, partnerPopT: 1 });
        if (kind === "month") showStorySheet(node.data);
      } else st.phase = "tile_wait";
      renderHUD();
      updateSyncUI();
    }

    function drawAssetDetail() {
      const { kind, slug, node } = st.assetDetail;
      ctx.fillStyle = "#e7eee6";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H * 0.62);
      ctx.scale(3.1, 3.1);
      if (kind === "tile") draw25DTile(0, 0, node, true, false, 0, 0);
      else drawHDChar(0, 0, kind === "partner" ? node.data.partner : QF_PAL, slug === "jump" || slug === "clap" ? slug : "idle");
      ctx.restore();
    }

    async function startReport() {
      if (previewMode) {
        document.documentElement.classList.add("in-workbench");
        document.getElementById("startBtn").disabled = true;
        selectScene("cover");
        window.addEventListener("message", event => {
          if (event.source !== window.parent || event.origin !== location.origin
            || event.data?.type !== "year:asset-preview") return;
          try {
            selectManifest(event.data.manifest);
            selectScene(event.data.scene);
            window.parent.postMessage({ type: "year:asset-preview-ready" }, location.origin);
          } catch (error) {
            window.parent.postMessage({ type: "year:asset-preview-error", message: error.message }, location.origin);
          }
        });
        return;
      }

      if (location.protocol !== "file:") {
        const request = new AbortController();
        const timeout = setTimeout(() => request.abort(), 5000);
        try {
          const response = await fetch("./report-assets.json", { cache: "no-cache", signal: request.signal });
          if (response.ok) selectManifest(await response.json());
        } catch (error) {
          console.warn("素材清单未载入，使用原稿。", error.message);
        } finally {
          clearTimeout(timeout);
        }
      }

      const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
      const experiment = local && new URLSearchParams(location.search).get("counter-lab") === "1";
      const production = ["newbeginning574.top", "www.newbeginning574.top", "qinghome.top", "www.qinghome.top"].includes(location.hostname);
      const productionApi = production ? "https://api.newbeginning574.top/api/v1" : "";
      let apiBase = GAME_CONFIG.counterApi.apiBase ?? productionApi;
      if (experiment) apiBase = "http://" + location.hostname + ":8787/api/v1";

      if (apiBase && globalThis.YearCounter) {
        counter = YearCounter.create({ apiBase, onChange: updateCounter });
        // Start fetching global snapshot immediately on page load so mobile networks have plenty of time before bedroom
        counter.start();
        updateSyncUI();
      } else {
        syncCloud();
      }
    }

    renderHUD();
    startReport().catch(error => console.warn("报告初始化失败。", error.message));
    requestAnimationFrame(loop);
})();
