/* ==========================================================================
   DJ & MC SION - OFFICIAL PORTFOLIO (CARL COX SIGNATURE DARK STYLE)
   Interactive Engine, Adaptive 60fps Default PerformanceEngine & Lazy Loaders
   ========================================================================== */

/* ==========================================================================
   0. PERFORMANCE ENGINE — 60FPS DEFAULT, DELTA-TIME & REFRESH RATE ADAPTER
   ========================================================================== */
const PerformanceEngine = (() => {
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReducedMotion = reducedMotionQuery.matches;
  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);

  // Mặc định 60fps trên mọi máy tính & điện thoại (ổn định, mát máy, không tụt frame)
  const state = {
    nativeHz: 60,
    targetFps: 60,
    tier: (isReducedMotion || saveData || cores <= 2 || memory <= 2) ? 'eco-60' : 'standard-60',
    isReducedMotion,
    isMobile,
    isTabVisible: document.visibilityState !== 'hidden'
  };

  const tierListeners = new Set();

  function applyTierClasses() {
    const root = document.documentElement;
    root.classList.remove('perf-tier-60', 'perf-tier-eco', 'perf-tier-120', 'reduced-motion');
    if (state.isReducedMotion) {
      root.classList.add('reduced-motion', 'perf-tier-eco');
    } else if (state.tier === 'eco-60') {
      root.classList.add('perf-tier-eco');
    } else if (state.targetFps >= 120 && state.nativeHz >= 110) {
      root.classList.add('perf-tier-120');
    } else {
      root.classList.add('perf-tier-60');
    }
    root.dataset.fpsTarget = String(state.targetFps);
    root.dataset.nativeHz = String(state.nativeHz);
  }

  function setTier(nextTier) {
    if (state.tier === nextTier) return;
    state.tier = nextTier;
    applyTierClasses();
    tierListeners.forEach((cb) => {
      try { cb(state.tier, state); } catch (_) { }
    });
  }

  function setTargetFps(fps) {
    const clamped = Math.max(30, Math.min(120, Number(fps) || 60));
    state.targetFps = clamped;
    applyTierClasses();
  }

  // Đo tần số quét thực tế của màn hình (60Hz / 90Hz / 120Hz / 144Hz)
  function detectNativeRefreshRate() {
    if (state.isReducedMotion) return;
    const samples = [];
    let lastTs = 0;
    let count = 0;

    function probe(ts) {
      if (lastTs > 0) {
        const delta = ts - lastTs;
        if (delta > 3 && delta < 40) {
          samples.push(delta);
        }
      }
      lastTs = ts;
      count++;
      if (count < 24) {
        requestAnimationFrame(probe);
      } else if (samples.length >= 8) {
        samples.sort((a, b) => a - b);
        const median = samples[Math.floor(samples.length / 2)];
        const hz = Math.round(1000 / median);
        if (hz >= 135) state.nativeHz = 144;
        else if (hz >= 110) state.nativeHz = 120;
        else if (hz >= 82) state.nativeHz = 90;
        else state.nativeHz = 60;
        applyTierClasses();
      }
    }

    requestAnimationFrame(probe);
  }

  document.addEventListener('visibilitychange', () => {
    state.isTabVisible = document.visibilityState !== 'hidden';
  });

  /**
   * Tạo vòng lặp rAF khóa nhịp mặc định 60fps + chuẩn hóa deltaTime (giây)
   * Tự tạm dừng khi ẩn tab hoặc khi phần tử quan sát ra khỏi viewport.
   * Có Watchdog tự hạ sang eco-60 nếu phát hiện thiết bị bị tụt khung hình liên tục.
   */
  function createPacedLoop(callback, options = {}) {
    const observeEl = options.observeEl || null;
    let rafId = null;
    let running = false;
    let inViewport = !observeEl;
    let lastDrawTs = 0;
    let slowFrameCount = 0;
    let sampleWindowCount = 0;

    function tick(now) {
      if (!running) return;
      rafId = requestAnimationFrame(tick);

      if (!state.isTabVisible || !inViewport) {
        lastDrawTs = 0;
        return;
      }

      const frameInterval = 1000 / state.targetFps;
      if (lastDrawTs === 0) {
        lastDrawTs = now;
        callback(1 / state.targetFps, now);
        return;
      }

      const elapsed = now - lastDrawTs;
      // Khóa nhịp 60fps trên màn hình 120Hz/144Hz (với dung sai 0.85 để không bị skip sai nhịp)
      if (elapsed < frameInterval * 0.85) {
        return;
      }

      // Watchdog kiểm soát frame budget để giữ tối thiểu 60fps ổn định
      if (state.tier !== 'eco-60') {
        sampleWindowCount++;
        const budgetLimit = Math.max(22, frameInterval * 1.45);
        if (elapsed > budgetLimit && elapsed < 200) {
          slowFrameCount++;
        }
        if (sampleWindowCount >= 90) {
          if (slowFrameCount >= 22) {
            setTier('eco-60');
          }
          sampleWindowCount = 0;
          slowFrameCount = 0;
        }
      }

      const dt = Math.min(elapsed / 1000, 0.05);
      lastDrawTs = now;
      callback(dt, now);
    }

    function start() {
      if (running) return;
      running = true;
      lastDrawTs = 0;
      rafId = requestAnimationFrame(tick);
    }

    function stop() {
      running = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastDrawTs = 0;
    }

    if (observeEl && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        const entry = entries[0];
        inViewport = Boolean(entry && entry.isIntersecting);
        if (inViewport && !running && !state.isReducedMotion) {
          start();
        } else if (!inViewport && running) {
          stop();
        }
      }, { rootMargin: '120px 0px' });
      io.observe(observeEl);
    }

    document.addEventListener('visibilitychange', () => {
      if (state.isTabVisible && inViewport && !state.isReducedMotion) {
        start();
      } else {
        stop();
      }
    });

    return { start, stop };
  }

  applyTierClasses();
  detectNativeRefreshRate();

  const api = {
    get state() { return state; },
    get nativeHz() { return state.nativeHz; },
    get targetFps() { return state.targetFps; },
    get tier() { return state.tier; },
    get isReducedMotion() { return state.isReducedMotion; },
    get isMobile() { return state.isMobile; },
    setTargetFps,
    setTier,
    onTierChange(cb) { tierListeners.add(cb); },
    createPacedLoop
  };

  window.SionPerf = api;
  return api;
})();

function initAll() {
  initHeroResponsiveImage();
  initHeroCanvasParticles();
  initHeroParallax();
  initAudioVisualizer();
  initDJSoundboard();
  initGalleryModal();
  initBookingForm();
  initCyberEffects();
  initPreloader();
  initScrollReveal();
  initScrollParallax();
  initMobileUI();
  initPosterNav();
  initCardStageEffects();
  initLazySmokeVideo();
  initOffscreenAnimationPause();
  initLazySoundCloud();
}

/* ==========================================================================
   HERO SINGLE-IMAGE SYNC (Tránh decode 2 lần ảnh gốc 49.72MB)
   ========================================================================== */
function initHeroResponsiveImage() {
  const heroImgs = document.querySelectorAll('#hero img[data-hero-src]');
  if (heroImgs.length === 0) return;

  function syncHeroImg() {
    const mode = window.innerWidth <= 768 ? 'mobile' : 'desktop';
    heroImgs.forEach((img) => {
      if (img.dataset.heroMode === mode && !img.getAttribute('src')) {
        img.setAttribute('src', img.dataset.heroSrc);
      }
    });
  }

  syncHeroImg();
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(syncHeroImg, 150);
  }, { passive: true });
}

/* ==========================================================================
   LAZY SMOKE VIDEO (Chỉ tải & phát khi cuộn gần tới #profile)
   ========================================================================== */
function initLazySmokeVideo() {
  const video = document.querySelector('#profile .smoke-video');
  const profileSection = document.getElementById('profile');
  if (!video || !profileSection) return;

  let hasLoadedSrc = Boolean(video.getAttribute('src'));

  function loadAndPlay() {
    if (PerformanceEngine.isReducedMotion) return;
    if (!hasLoadedSrc && video.dataset.src) {
      video.src = video.dataset.src;
      video.load();
      hasLoadedSrc = true;
    }
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => { });
    }
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (entry.isIntersecting) {
        loadAndPlay();
      } else if (hasLoadedSrc && !video.paused) {
        video.pause();
      }
    }, { rootMargin: '350px 0px' });
    io.observe(profileSection);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && !video.paused) {
        video.pause();
      }
    });
  } else {
    loadAndPlay();
  }
}

/* ==========================================================================
   PAUSE OFFSCREEN CONTINUOUS CSS ANIMATIONS
   ========================================================================== */
function initOffscreenAnimationPause() {
  if (!('IntersectionObserver' in window)) return;
  const targets = document.querySelectorAll('#hero, #profile, #experience');
  if (targets.length === 0) return;

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      entry.target.classList.toggle('is-paused-anim', !entry.isIntersecting);
    });
  }, { rootMargin: '150px 0px' });

  targets.forEach((el) => io.observe(el));
}

/* ==========================================================================
   MOBILE UI — Device Detection, Hamburger Menu, Header Shrink
   ========================================================================== */
function initMobileUI() {
  // --- 1. Device Detection ---
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) {
    document.body.classList.add('iphone-layout');
  } else if (/SM-|SamsungBrowser|Galaxy/i.test(ua)) {
    document.body.classList.add('samsung-layout');
  } else if (/Android/i.test(ua)) {
    document.body.classList.add('android-layout');
  }

  // --- 2. Hamburger Menu Toggle ---
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const mobileNavOverlay = document.getElementById('mobile-nav-overlay');
  const mobileNavClose = document.getElementById('mobile-nav-close');
  const mobileNavLinks = document.querySelectorAll('.mobile-nav-link');

  function openMobileMenu() {
    hamburgerBtn.classList.add('open');
    mobileNavOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeMobileMenu() {
    hamburgerBtn.classList.remove('open');
    mobileNavOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  if (hamburgerBtn) hamburgerBtn.addEventListener('click', openMobileMenu);
  if (mobileNavClose) mobileNavClose.addEventListener('click', closeMobileMenu);

  mobileNavLinks.forEach(link => {
    link.addEventListener('click', closeMobileMenu);
  });

  // --- 3. Header Shrink on Scroll (Chống DOM write thừa mỗi frame) ---
  const header = document.querySelector('.header-topbar');
  if (header) {
    let isScrolled = false;
    let rafPending = false;
    window.addEventListener('scroll', () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const nextScrolled = window.scrollY > 60;
        if (nextScrolled !== isScrolled) {
          isScrolled = nextScrolled;
          header.classList.toggle('scrolled', isScrolled);
        }
      });
    }, { passive: true });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAll);
} else {
  initAll();
}

/* ==========================================================================
   1. WEB AUDIO SYNTHESIS & DJ SOUNDBOARD
   ========================================================================== */
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSynthBassDrop() {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 1.2);

    gain.gain.setValueAtTime(0.8, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.2);
  } catch (e) { }
}

function playSynthAirhorn() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    [280, 280, 280, 280].forEach((freq, i) => {
      const startTime = now + i * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.5, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.1);
    });
  } catch (e) { }
}

function playSynthScratch() {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(200, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(800, ctx.currentTime + 0.1);
    osc.frequency.linearRampToValueAtTime(150, ctx.currentTime + 0.25);

    gain.gain.setValueAtTime(0.6, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch (e) { }
}

function playSynthCheer() {
  try {
    const ctx = getAudioContext();
    const bufferSize = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1000;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.5);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start();
    noise.stop(ctx.currentTime + 1.5);
  } catch (e) { }
}

function initDJSoundboard() {
  const pads = document.querySelectorAll('.sound-pad-carl');
  pads.forEach(pad => {
    pad.addEventListener('click', () => {
      const type = pad.dataset.sound;
      switch (type) {
        case 'airhorn': playSynthAirhorn(); break;
        case 'bassdrop': playSynthBassDrop(); break;
        case 'scratch': playSynthScratch(); break;
        case 'cheer': playSynthCheer(); break;
        default: playSynthBassDrop(); break;
      }
    });
  });
}

/* ==========================================================================
   2. AUDIO EQUALIZER CANVAS VISUALIZER (60FPS DELTA-TIME PACED)
   ========================================================================== */
function initAudioVisualizer() {
  const canvas = document.getElementById('audio-visualizer-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width = canvas.width = canvas.parentElement.clientWidth;
  let height = canvas.height = canvas.parentElement.clientHeight;

  window.addEventListener('resize', () => {
    width = canvas.width = canvas.parentElement.clientWidth;
    height = canvas.height = canvas.parentElement.clientHeight;
  }, { passive: true });

  const barCount = 40;
  const bars = Array.from({ length: barCount }, () => Math.random() * 0.4 + 0.1);
  let isPlaying = false;

  const playBtn = document.getElementById('main-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      isPlaying = !isPlaying;
      playBtn.innerHTML = isPlaying ? '<i class="fas fa-pause"></i>' : '<i class="fas fa-play"></i>';
      if (isPlaying) playSynthBassDrop();
    });
  }

  const loop = PerformanceEngine.createPacedLoop((dt) => {
    const step = dt * 60;
    ctx.clearRect(0, 0, width, height);
    const barWidth = (width / barCount) - 3;
    ctx.fillStyle = isPlaying ? '#e60023' : '#333338';

    for (let i = 0; i < barCount; i++) {
      if (isPlaying) {
        bars[i] += (Math.random() - 0.48) * 0.15 * step;
        if (bars[i] < 0.05) bars[i] = 0.05;
        if (bars[i] > 0.95) bars[i] = 0.95;
      } else {
        bars[i] = Math.max(0.05, bars[i] - 0.02 * step);
      }

      const barHeight = bars[i] * height;
      const x = i * (barWidth + 3);
      const y = height - barHeight;
      ctx.fillRect(x, y, barWidth, barHeight);
    }
  }, { observeEl: canvas });

  loop.start();
}

/* ==========================================================================
   3. GALLERY LIGHTBOX MODAL & BOOKING FORM (Kèm preload slide kế tiếp)
   ========================================================================== */
function initGalleryModal() {
  const modal = document.getElementById('gallery-modal');
  const modalBody = document.getElementById('modal-body-content');
  const closeBtn = document.getElementById('modal-close-btn');

  if (!modal || !modalBody || !closeBtn) return;

  let currentList = [];
  let currentIndex = 0;

  function preloadNeighborSlides() {
    if (currentList.length <= 1) return;
    const neighborIndices = [
      (currentIndex + 1) % currentList.length,
      (currentIndex - 1 + currentList.length) % currentList.length
    ];
    neighborIndices.forEach((idx) => {
      const item = currentList[idx];
      if (!item || (item.dataset.type || 'image') !== 'image') return;
      const src = item.dataset.src || item.src;
      if (src) {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    });
  }

  function renderSlide(direction = '') {
    const item = currentList[currentIndex];
    if (!item) return;

    const type = item.dataset.type || 'image';
    const src = item.dataset.src || item.src;
    const downloadSrc = item.dataset.download || src;
    const title = item.dataset.title || item.alt || '';
    const hasGalleryNav = currentList.length > 1;
    const slideClass = direction === 'next' ? 'modal-slide-next' : (direction === 'prev' ? 'modal-slide-prev' : '');

    if (type === 'video') {
      modalBody.innerHTML = `
        <div style="text-align:center;">
          <div class="modal-media-stage ${slideClass}">
            <video src="${src}" controls autoplay style="width:100%; max-height:72vh; border-radius:8px; border:1px solid #e60023;"></video>
          </div>
          <h3 style="margin-top:0.85rem; font-family:'Montserrat',sans-serif; color:#ffffff;">${title}</h3>
          ${hasGalleryNav ? buildNavHtml(downloadSrc, title, false) : ''}
        </div>
      `;
    } else {
      modalBody.innerHTML = `
        <div style="text-align:center;">
          <div class="modal-media-stage ${slideClass}">
            <img src="${src}" alt="${title}" decoding="async" style="max-width:100%; max-height:70vh; border-radius:10px; border:1px solid rgba(230,0,35,0.55); object-fit:contain;" />
          </div>
          <h3 style="margin-top:0.85rem; font-family:'Montserrat',sans-serif; color:#ffffff;">${title}</h3>
          ${buildNavHtml(downloadSrc, title, true)}
        </div>
      `;
    }

    attachModalInteractions();
    preloadNeighborSlides();
  }

  function buildNavHtml(src, title, showDownload) {
    const hasNav = currentList.length > 1;
    return `
      <div class="modal-nav-row">
        ${hasNav ? `<button type="button" class="modal-nav-btn" id="modal-prev-btn" aria-label="Previous"><i class="fas fa-chevron-left"></i></button>` : ''}
        ${hasNav ? `<span class="modal-counter-pill">${currentIndex + 1} / ${currentList.length}</span>` : ''}
        ${hasNav ? `<button type="button" class="modal-nav-btn" id="modal-next-btn" aria-label="Next"><i class="fas fa-chevron-right"></i></button>` : ''}
        ${showDownload ? `
          <a href="${src}" download="${title || 'SION-Photo'}" class="btn btn-outline" style="padding:0.45rem 1.25rem; font-size:0.78rem; display:inline-flex; align-items:center; gap:0.5rem; border-color:#00c8ff; color:#00c8ff; border-radius:6px;">
            <i class="fas fa-download"></i> TẢI ẢNH GỐC (HD)
          </a>
        ` : ''}
      </div>
    `;
  }

  function stepSlide(delta) {
    if (currentList.length <= 1) return;
    currentIndex = (currentIndex + delta + currentList.length) % currentList.length;
    renderSlide(delta > 0 ? 'next' : 'prev');
  }

  function attachModalInteractions() {
    const prev = document.getElementById('modal-prev-btn');
    const next = document.getElementById('modal-next-btn');
    if (prev) prev.addEventListener('click', (e) => { e.stopPropagation(); stepSlide(-1); });
    if (next) next.addEventListener('click', (e) => { e.stopPropagation(); stepSlide(1); });

    const stage = modalBody.querySelector('.modal-media-stage');
    const media = stage ? stage.querySelector('img, video') : null;
    if (!stage || !media || currentList.length <= 1) return;

    let startX = 0;
    let startY = 0;
    let deltaX = 0;
    let dragging = false;

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      deltaX = 0;
      dragging = true;
      stage.classList.add('is-swiping');
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dx) > Math.abs(dy)) {
        deltaX = dx;
        const opacity = Math.max(0.35, 1 - Math.abs(dx) / 320);
        media.style.transform = `translate3d(${dx * 0.65}px, 0, 0) scale(${1 - Math.min(0.06, Math.abs(dx) / 1800)})`;
        media.style.opacity = String(opacity);
      }
    }, { passive: true });

    stage.addEventListener('touchend', () => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('is-swiping');
      if (Math.abs(deltaX) > 45) {
        stepSlide(deltaX < 0 ? 1 : -1);
      } else {
        media.style.transform = '';
        media.style.opacity = '';
      }
    });
  }

  function openGalleryAt(list, index) {
    currentList = list;
    currentIndex = index;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    renderSlide('');
  }

  function closeModal() {
    modal.classList.remove('active');
    modalBody.innerHTML = '';
    document.body.style.overflow = '';
  }

  closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('active')) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'ArrowRight') stepSlide(1);
    if (e.key === 'ArrowLeft') stepSlide(-1);
  });

  document.querySelectorAll('.gallery-item-carl, .poster-item-carl, .artist-portrait').forEach(item => {
    item.addEventListener('click', () => {
      const container = item.closest('.poster-scroll-carl');
      if (container) {
        const siblings = Array.from(container.querySelectorAll('.gallery-item-carl, .poster-item-carl'));
        const idx = siblings.indexOf(item);
        openGalleryAt(siblings, idx >= 0 ? idx : 0);
      } else {
        openGalleryAt([item], 0);
      }
    });
  });
}

function initBookingForm() {
  const form = document.getElementById('booking-form');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    playSynthAirhorn();
    alert('🚀 CẢM ƠN BẠN! Yêu cầu Booking của bạn đã được gửi thành công tới Quản lý của DJ & MC Sion.');
    form.reset();
  });
}

/* ==========================================================================
   4. HERO DYNAMIC EFFECTS (60FPS DEFAULT CANVAS, DELTA-TIME, PARALLAX)
   ========================================================================== */
function initHeroCanvasParticles() {
  const canvas = document.getElementById('hero-particles');
  const hero = document.getElementById('hero');
  if (!canvas || !hero) return;
  const ctx = canvas.getContext('2d', { alpha: true });

  let width = 0;
  let height = 0;
  let dpr = 1;

  function resizeCanvas() {
    const parent = canvas.parentElement;
    if (!parent) return;
    dpr = Math.min(window.devicePixelRatio || 1, PerformanceEngine.tier === 'eco-60' ? 1 : 1.5);
    width = parent.clientWidth || window.innerWidth;
    height = parent.clientHeight || window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resizeCanvas();
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeCanvas, 120);
  }, { passive: true });

  function getTargetParticleCount() {
    if (PerformanceEngine.isReducedMotion) return 40;
    if (PerformanceEngine.tier === 'eco-60') return PerformanceEngine.isMobile ? 28 : 45;
    return PerformanceEngine.isMobile ? 65 : 135;
  }

  let activeCount = getTargetParticleCount();
  const maxParticles = 140;
  const particles = [];

  for (let i = 0; i < maxParticles; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      // Pixels mỗi giây (chuẩn hóa từ vận tốc 60fps gốc)
      vx: (Math.random() - 0.5) * 90,
      vy: (Math.random() - 0.5) * 90,
      radius: Math.random() * 1.8 + 0.4,
      alpha: Math.random() * 0.5 + 0.15
    });
  }

  PerformanceEngine.onTierChange(() => {
    activeCount = getTargetParticleCount();
    resizeCanvas();
  });

  const shootingStars = [];
  const starColors = ['255, 255, 255', '230, 0, 35', '0, 200, 255', '168, 85, 247', '255, 215, 0'];
  const allowMouseRepel = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  let mouseX = -9999;
  let mouseY = -9999;
  let heroRect = canvas.getBoundingClientRect();

  if (allowMouseRepel) {
    hero.addEventListener('mouseenter', () => {
      heroRect = canvas.getBoundingClientRect();
    }, { passive: true });

    hero.addEventListener('mousemove', (e) => {
      mouseX = e.clientX - heroRect.left;
      mouseY = e.clientY - heroRect.top;
    }, { passive: true });

    hero.addEventListener('mouseleave', () => {
      mouseX = -9999;
      mouseY = -9999;
    }, { passive: true });
  }

  function renderFrame(dt) {
    ctx.clearRect(0, 0, width, height);

    const count = Math.min(activeCount, particles.length);
    const repelRadiusSq = 10000; // 100^2
    const repelStrength = Math.min(1, dt * 3);

    // Vẽ hạt bằng 3 nhóm alpha cố định giúp giảm số lần đổi fillStyle & beginPath
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (allowMouseRepel && mouseX > -500) {
        const dx = mouseX - p.x;
        const dy = mouseY - p.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < repelRadiusSq) {
          p.x -= dx * repelStrength;
          p.y -= dy * repelStrength;
        }
      }

      if (p.x < 0) p.x = width;
      else if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      else if (p.y > height) p.y = 0;

      ctx.fillStyle = `rgba(255,255,255,${p.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shooting stars (chuẩn hóa tỷ lệ xuất hiện & tốc độ theo giây)
    if (PerformanceEngine.tier !== 'eco-60') {
      const spawnChance = 1 - Math.pow(1 - 0.04, dt * 60);
      if (shootingStars.length < 4 && Math.random() < spawnChance) {
        shootingStars.push({
          x: Math.random() * width * 1.4,
          y: -40,
          len: Math.random() * 80 + 25,
          speed: (Math.random() * 10 + 10) * 60, // px/giây
          opacity: Math.random() * 0.5 + 0.5,
          color: starColors[Math.floor(Math.random() * starColors.length)]
        });
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const star = shootingStars[i];
        const move = star.speed * dt;
        star.x -= move;
        star.y += move;

        const grad = ctx.createLinearGradient(star.x, star.y, star.x + star.len, star.y - star.len);
        grad.addColorStop(0, `rgba(${star.color}, ${star.opacity})`);
        grad.addColorStop(1, `rgba(${star.color}, 0)`);

        ctx.beginPath();
        ctx.moveTo(star.x, star.y);
        ctx.lineTo(star.x + star.len, star.y - star.len);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.stroke();

        if (star.x < -100 || star.y > height + 100) {
          shootingStars.splice(i, 1);
        }
      }
    }
  }

  if (PerformanceEngine.isReducedMotion) {
    renderFrame(0);
    return;
  }

  const loop = PerformanceEngine.createPacedLoop(renderFrame, { observeEl: hero });
  loop.start();
}

function initHeroParallax() {
  if (PerformanceEngine.isReducedMotion) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const hero = document.getElementById('hero');
  if (!hero) return;

  const parallaxEls = Array.from(hero.querySelectorAll('[data-parallax-speed]')).map((el) => ({
    el,
    speed: parseFloat(el.getAttribute('data-parallax-speed')) || 0
  }));
  if (parallaxEls.length === 0) return;

  let rafId = null;
  let lastX = 0;
  let lastY = 0;
  let rect = hero.getBoundingClientRect();

  function applyParallax() {
    rafId = null;
    const deltaX = lastX - rect.width / 2;
    const deltaY = lastY - rect.height / 2;
    for (let i = 0; i < parallaxEls.length; i++) {
      const item = parallaxEls[i];
      item.el.style.transform = `translate3d(${(deltaX * item.speed).toFixed(2)}px, ${(deltaY * item.speed).toFixed(2)}px, 0)`;
    }
  }

  hero.addEventListener('mouseenter', () => {
    rect = hero.getBoundingClientRect();
    parallaxEls.forEach(({ el }) => {
      el.style.transition = 'none';
    });
  }, { passive: true });

  hero.addEventListener('mousemove', (e) => {
    lastX = e.clientX - rect.left;
    lastY = e.clientY - rect.top;
    if (rafId === null) {
      rafId = requestAnimationFrame(applyParallax);
    }
  }, { passive: true });

  hero.addEventListener('mouseleave', () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    parallaxEls.forEach(({ el }) => {
      el.style.transition = 'transform 0.45s ease-out';
      el.style.transform = 'translate3d(0, 0, 0)';
    });
  }, { passive: true });
}

function initHeroTypewriter() {
  const quoteEl = document.getElementById('hero-quote');
  if (!quoteEl) return;

  const text = quoteEl.getAttribute('data-quote') || '';
  if (PerformanceEngine.isReducedMotion) {
    quoteEl.textContent = text;
    return;
  }

  quoteEl.textContent = '';
  let i = 0;

  setTimeout(() => {
    const interval = setInterval(() => {
      if (i < text.length) {
        quoteEl.textContent += text.charAt(i);
        i++;
      } else {
        clearInterval(interval);
      }
    }, 38);
  }, 120);
}

/* ==========================================================================
   5. ULTIMATE CYBERPUNK EFFECTS
   ========================================================================== */
function initCyberEffects() {
  const heroLinks = document.querySelectorAll('a[href="#hero"]');
  heroLinks.forEach(el => {
    el.addEventListener('click', () => {
      const left = document.querySelector('.hero-carl-left');
      const right = document.querySelector('.hero-carl-right');
      if (left && right) {
        left.style.animation = 'none';
        right.style.animation = 'none';
        void left.offsetWidth;
        left.style.animation = '';
        right.style.animation = '';
      }
    });
  });
}

/* ==========================================================================
   6. FAST UNIVERSE PRELOADER & SCROLL REVEAL (KHÔNG CÒN CHẶN 2.5 GIÂY)
   ========================================================================== */
function initPreloader() {
  const preloader = document.getElementById('universe-preloader');
  if (!preloader) {
    document.body.classList.add('loaded');
    initHeroTypewriter();
    return;
  }

  let seenIntro = false;
  try {
    seenIntro = sessionStorage.getItem('sion_intro_seen') === '1';
  } catch (_) { }

  if (PerformanceEngine.isReducedMotion || seenIntro) {
    preloader.remove();
    document.body.classList.add('loaded');
    initHeroTypewriter();
    return;
  }

  try {
    sessionStorage.setItem('sion_intro_seen', '1');
  } catch (_) { }

  // Thoát nhanh ~450ms (thay vì 2000ms) để LCP hiển thị sớm nhưng vẫn giữ hiệu ứng intro gọn
  setTimeout(() => {
    preloader.classList.add('flash-exit');
    document.body.classList.add('loaded');
    initHeroTypewriter();

    setTimeout(() => {
      preloader.remove();
    }, 320);
  }, 450);
}

function initScrollReveal() {
  const revealElements = document.querySelectorAll('.reveal-up, .reveal-right');
  if (revealElements.length === 0) return;

  if (PerformanceEngine.isReducedMotion || !('IntersectionObserver' in window)) {
    revealElements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const options = {
    root: null,
    rootMargin: '0px 0px -8% 0px',
    threshold: 0.08
  };

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        obs.unobserve(entry.target);
      }
    });
  }, options);

  revealElements.forEach(el => observer.observe(el));
}

function initScrollParallax() {
  if (PerformanceEngine.isReducedMotion) return;
  const rawEls = document.querySelectorAll('[data-scroll-parallax]');
  if (rawEls.length === 0) return;

  const items = Array.from(rawEls).map((el) => ({
    el,
    speed: parseFloat(el.getAttribute('data-scroll-parallax')) || 0
  }));

  let rafPending = false;

  function updateParallax() {
    rafPending = false;
    const vh = window.innerHeight;
    const halfVh = vh / 2;

    // Pha 1: Gom toàn bộ DOM reads để tránh layout thrashing
    const measurements = items.map((item) => item.el.getBoundingClientRect());

    // Pha 2: Gom toàn bộ DOM writes bằng translate3d trên GPU
    for (let i = 0; i < items.length; i++) {
      const rect = measurements[i];
      if (rect.top < vh && rect.bottom > 0) {
        const yPos = (rect.top - halfVh) * items[i].speed;
        items[i].el.style.transform = `translate3d(0, ${yPos.toFixed(2)}px, 0)`;
      }
    }
  }

  window.addEventListener('scroll', () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(updateParallax);
  }, { passive: true });
}

/* ==========================================================================
   7. LAZY SOUNDCLOUD PROFILE & FEATURED PLAYER
   ========================================================================== */
function initLazySoundCloud() {
  const tracksSection = document.getElementById('tracks');
  if (!tracksSection) return;

  let started = false;
  let scApiPromise = null;

  function loadSoundCloudApiScript() {
    if (window.SC && window.SC.Widget) return Promise.resolve();
    if (scApiPromise) return scApiPromise;
    scApiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      script.async = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    return scApiPromise;
  }

  async function bootstrapSoundCloud() {
    if (started) return;
    started = true;

    const profileCard = document.getElementById('profile-card');
    const playlistItems = document.getElementById('gp-playlist-items');

    try {
      const apiBase = window.location.protocol.startsWith('http') ? '' : 'https://sionweb-git-main-khannnnnai.vercel.app';
      const [response] = await Promise.all([
        fetch(`${apiBase}/api/soundcloud-profile?url=https://soundcloud.com/sionnnoke`),
        loadSoundCloudApiScript()
      ]);

      if (!response.ok) throw new Error('API error');
      const data = await response.json();

      if (profileCard) {
        profileCard.innerHTML = `
          <div class="sc-header">
            <img class="sc-avatar" src="${data.avatar}" alt="${data.username}" loading="lazy" decoding="async">
            <div class="sc-info">
              <h3 class="sc-username">${data.username}</h3>
              <div class="sc-stats">
                <span><strong>${data.followers}</strong> Followers</span>
                <span><strong>${data.trackCount}</strong> Tracks</span>
              </div>
            </div>
            <a href="${data.profileUrl}" target="_blank" class="sc-open-btn">OPEN SOUNDCLOUD ↗</a>
          </div>
        `;
      }

      const tracks = data.tracks || [];
      if (window.initFeaturedPlayer) {
        window.initFeaturedPlayer(tracks);
      }
    } catch (err) {
      console.error(err);
      if (profileCard) {
        profileCard.innerHTML = `<div class="loading" style="color:#ff4d4d;">Lỗi tải SoundCloud.</div>`;
      }
      if (playlistItems) {
        playlistItems.innerHTML = `<div class="loading" style="padding:20px; text-align:center; color:#ff4d4d;">Lỗi tải danh sách nhạc.</div>`;
      }
    }
  }

  // Nạp ngay nếu người dùng bấm link nhảy tới #tracks (VD: LISTEN MIXTAPES)
  document.querySelectorAll('a[href="#tracks"]').forEach((link) => {
    link.addEventListener('click', bootstrapSoundCloud, { passive: true });
  });

  // Nạp khi cuộn đến gần #tracks (~800px trước khi xuất hiện)
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries[0] && entries[0].isIntersecting) {
        io.disconnect();
        bootstrapSoundCloud();
      }
    }, { rootMargin: '800px 0px' });
    io.observe(tracksSection);
  } else {
    bootstrapSoundCloud();
  }

  // Fallback idle sau khi trang tải xong để không bao giờ trống nếu người dùng đợi sẵn
  window.addEventListener('load', () => {
    if (started) return;
    if ('requestIdleCallback' in window) {
      requestIdleCallback(() => bootstrapSoundCloud(), { timeout: 3500 });
    } else {
      setTimeout(bootstrapSoundCloud, 2500);
    }
  }, { once: true });
}

window.initFeaturedPlayer = function (tracks) {
  if (!tracks || tracks.length === 0) return;

  const defaultCover = 'Asset/Logo/logo_final-removebg-preview.webp';
  let currentTrackIndex = 0;

  const iframeSlot = document.getElementById('featured-sc-widget-slot');
  if (!iframeSlot) return;

  const playerContainer = document.getElementById('featured-player');
  const btnPlay = document.getElementById('gp-play');
  const btnPrev = document.getElementById('gp-prev');
  const btnNext = document.getElementById('gp-next');
  const btnShuffle = document.getElementById('gp-shuffle');
  const btnRepeat = document.getElementById('gp-repeat');

  const uiCover = document.getElementById('gp-cover');
  const uiTitle = document.getElementById('gp-title');
  const uiTimeCurrent = document.getElementById('gp-time-current');
  const uiTimeTotal = document.getElementById('gp-time-total');
  const uiProgressFill = document.getElementById('gp-progress-fill');
  const uiProgressBar = document.getElementById('gp-progress-bar-container');
  const uiPlaylistItems = document.getElementById('gp-playlist-items');

  let widget = null;
  let isPlaying = false;
  let duration = 0;
  let isShuffle = false;
  let isRepeat = false;

  if (btnRepeat) {
    btnRepeat.addEventListener('click', () => {
      isRepeat = !isRepeat;
      btnRepeat.style.color = isRepeat ? '#e60023' : '#ccc';
    });
  }

  const formatTime = (ms) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = Math.floor(totalSeconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const updateTrackUI = (index) => {
    const track = tracks[index];
    if (!track) return;

    const artworkUrl = track.artwork || defaultCover;
    uiCover.src = artworkUrl;
    uiTitle.textContent = track.title;

    if (track.duration) {
      duration = track.duration;
      uiTimeTotal.textContent = formatTime(duration);
    } else {
      uiTimeTotal.textContent = '0:00';
    }

    uiTimeCurrent.textContent = '0:00';
    uiProgressFill.style.width = '0%';

    const items = uiPlaylistItems.querySelectorAll('.gp-track-item');
    items.forEach((item, i) => {
      if (i === index) {
        item.classList.add('playing');
      } else {
        item.classList.remove('playing');
        item.classList.remove('is-active-playing');
      }
    });
  };

  const togglePlayState = (playing) => {
    isPlaying = playing;
    btnPlay.innerHTML = isPlaying ? '<i class="fas fa-pause"></i>' : '<i class="fas fa-play"></i>';

    const activeItem = uiPlaylistItems.querySelector('.gp-track-item.playing');
    if (activeItem) {
      activeItem.classList.toggle('is-active-playing', playing);
    }

    const layout = document.querySelector('.featured-layout');
    if (layout) {
      layout.classList.toggle('is-playing', playing);
    }
  };

  const createNewIframe = (trackUrl, autoPlay) => {
    const oldIframe = iframeSlot.querySelector('iframe');
    if (oldIframe) oldIframe.remove();

    const newIframe = document.createElement('iframe');
    newIframe.id = 'featured-sc-widget';
    newIframe.scrolling = 'no';
    newIframe.frameBorder = 'no';
    newIframe.setAttribute('allow', 'autoplay; encrypted-media');
    const encodedUrl = encodeURIComponent(trackUrl);
    newIframe.src = `https://w.soundcloud.com/player/?url=${encodedUrl}&color=%23ff0000&auto_play=${autoPlay}&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`;
    iframeSlot.appendChild(newIframe);

    widget = SC.Widget(newIframe);

    widget.bind(SC.Widget.Events.READY, () => {
      playerContainer.classList.remove('is-loading');
      bindWidgetEvents();
      if (autoPlay) {
        widget.play();
      }
    });
  };

  const loadTrack = (index, autoPlay = true) => {
    currentTrackIndex = index;
    const track = tracks[index];
    if (!track) return;

    updateTrackUI(index);
    if (autoPlay) {
      playerContainer.classList.add('is-loading');
    }
    createNewIframe(track.url, autoPlay);
  };

  function bindWidgetEvents() {
    widget.bind(SC.Widget.Events.PLAY, () => togglePlayState(true));
    widget.bind(SC.Widget.Events.PAUSE, () => togglePlayState(false));

    widget.bind(SC.Widget.Events.PLAY_PROGRESS, (progress) => {
      const currentMs = progress.currentPosition;
      uiTimeCurrent.textContent = formatTime(currentMs);
      if (duration > 0) {
        const percent = (currentMs / duration) * 100;
        uiProgressFill.style.width = `${percent}%`;
      }
    });

    widget.bind(SC.Widget.Events.LOAD_PROGRESS, () => {
      widget.getDuration((ms) => {
        duration = ms;
        uiTimeTotal.textContent = formatTime(ms);
      });
    });

    widget.bind(SC.Widget.Events.FINISH, () => {
      if (isRepeat) {
        loadTrack(currentTrackIndex, true);
        return;
      }
      if (isShuffle && tracks.length > 1) {
        let nextIndex;
        do {
          nextIndex = Math.floor(Math.random() * tracks.length);
        } while (nextIndex === currentTrackIndex);
        loadTrack(nextIndex, true);
      } else if (currentTrackIndex < tracks.length - 1) {
        loadTrack(currentTrackIndex + 1, true);
      } else {
        loadTrack(0, false);
        togglePlayState(false);
      }
    });
  }

  // Render Playlist ngay lập tức (không phải chờ iframe READY lần đầu)
  let playlistHtml = '';
  tracks.forEach((track, i) => {
    const thumb = track.artwork || defaultCover;
    playlistHtml += `
      <div class="gp-track-item" data-index="${i}">
        <div class="gp-track-index-box">
           <span class="gp-track-index">${(i + 1).toString().padStart(2, '0')}</span>
           <i class="fas fa-play gp-track-play-icon"></i>
           <div class="gp-track-eq">
              <span></span><span></span><span></span>
           </div>
        </div>
        <div class="gp-track-thumb">
           <img src="${thumb}" alt="Thumb" loading="lazy" decoding="async">
        </div>
        <div class="gp-track-info">
          <div class="gp-track-name">${track.title}</div>
          <div class="gp-track-artist">SION</div>
        </div>
        <div class="gp-track-status">${track.duration ? formatTime(track.duration) : ''}</div>
      </div>
    `;
  });
  uiPlaylistItems.innerHTML = playlistHtml;

  const items = uiPlaylistItems.querySelectorAll('.gp-track-item');
  items.forEach(item => {
    item.addEventListener('click', () => {
      const index = parseInt(item.getAttribute('data-index'), 10);
      loadTrack(index, true);
      togglePlayState(true);
    });
  });

  // Cập nhật UI bài đầu tiên, chỉ tạo iframe thật sự khi user nhấn Play / chọn bài
  updateTrackUI(0);

  btnPlay.addEventListener('click', () => {
    if (!widget) {
      loadTrack(currentTrackIndex, true);
    } else {
      widget.toggle();
    }
  });

  btnPrev.addEventListener('click', () => {
    if (currentTrackIndex > 0) {
      loadTrack(currentTrackIndex - 1, true);
    }
  });

  btnNext.addEventListener('click', () => {
    if (isShuffle && tracks.length > 1) {
      let nextIndex;
      do {
        nextIndex = Math.floor(Math.random() * tracks.length);
      } while (nextIndex === currentTrackIndex);
      loadTrack(nextIndex, true);
    } else if (currentTrackIndex < tracks.length - 1) {
      loadTrack(currentTrackIndex + 1, true);
    }
  });

  btnShuffle.addEventListener('click', () => {
    isShuffle = !isShuffle;
    btnShuffle.style.color = isShuffle ? '#e60023' : '#ccc';

    if (isShuffle && tracks.length > 1) {
      let nextIndex;
      do {
        nextIndex = Math.floor(Math.random() * tracks.length);
      } while (nextIndex === currentTrackIndex);
      loadTrack(nextIndex, true);
    }
  });

  uiProgressBar.addEventListener('click', (e) => {
    if (!widget || duration <= 0) return;
    const rect = uiProgressBar.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = clickX / rect.width;
    widget.seekTo(percent * duration);
  });
};


/* ==========================================================================
   POSTER & GALLERY CAROUSEL NAVIGATION (CACHED GEOMETRY, ZERO LAYOUT THRASH)
   ========================================================================== */
function initPosterNav() {
  const carousels = [
    {
      scrollEl: document.querySelector('#posters .poster-scroll-carl'),
      itemSelector: '.poster-item-carl'
    },
    {
      scrollEl: document.getElementById('gallery-scroll'),
      itemSelector: '.gallery-item-carl'
    },
    {
      scrollEl: document.getElementById('photo-scroll'),
      itemSelector: '.poster-item-carl'
    },
    {
      scrollEl: document.getElementById('achievement-scroll'),
      itemSelector: '.poster-item-carl'
    }
  ];

  carousels.forEach(({ scrollEl, itemSelector }) => {
    if (!scrollEl) return;
    const items = Array.from(scrollEl.querySelectorAll(itemSelector));
    if (items.length === 0) return;

    scrollEl.classList.add('mobile-carousel-ready');

    const stageWrap = document.createElement('div');
    stageWrap.className = 'carousel-stage-wrap';
    scrollEl.parentNode.insertBefore(stageWrap, scrollEl);
    stageWrap.appendChild(scrollEl);

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'carousel-side-btn carousel-side-prev';
    prevBtn.setAttribute('aria-label', 'Ảnh trước');
    prevBtn.innerHTML = '<i class="fas fa-chevron-left"></i>';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'carousel-side-btn carousel-side-next';
    nextBtn.setAttribute('aria-label', 'Ảnh tiếp theo');
    nextBtn.innerHTML = '<i class="fas fa-chevron-right"></i>';

    stageWrap.appendChild(prevBtn);
    stageWrap.appendChild(nextBtn);

    const indicatorBar = document.createElement('div');
    indicatorBar.className = 'mobile-carousel-indicators';

    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'mobile-carousel-dots';

    const dots = items.map((_, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'mobile-carousel-dot';
      dot.setAttribute('aria-label', `Slide ${idx + 1}`);
      dot.addEventListener('click', () => scrollToIndex(idx));
      dotsWrap.appendChild(dot);
      return dot;
    });

    const counterEl = document.createElement('span');
    counterEl.className = 'mobile-carousel-counter';

    indicatorBar.appendChild(dotsWrap);
    indicatorBar.appendChild(counterEl);
    stageWrap.insertAdjacentElement('afterend', indicatorBar);

    let activeIndex = -1;
    let rafId = null;

    // Cache kích thước/tâm mỗi item để không đọc offsetLeft/offsetWidth trong từng frame cuộn
    let cachedIsMobile = window.innerWidth <= 768;
    let cachedClientWidth = scrollEl.clientWidth || 1;
    let cachedScrollWidth = scrollEl.scrollWidth || 1;
    let cachedStepWidth = 320;
    let itemCenters = [];
    let itemLefts = [];
    let itemWidths = [];

    function measureLayout() {
      cachedIsMobile = window.innerWidth <= 768;
      cachedClientWidth = scrollEl.clientWidth || 1;
      cachedScrollWidth = scrollEl.scrollWidth || 1;
      itemLefts = items.map((el) => el.offsetLeft);
      itemWidths = items.map((el) => el.offsetWidth || cachedClientWidth * 0.84);
      itemCenters = items.map((_, i) => itemLefts[i] + itemWidths[i] / 2);
      cachedStepWidth = Math.max(1, (itemWidths[0] || cachedClientWidth * 0.84) + 12);
    }

    function scrollToIndex(index) {
      const clamped = Math.max(0, Math.min(items.length - 1, index));
      const targetLeft = (itemLefts[clamped] || 0) - (cachedClientWidth - (itemWidths[clamped] || 0)) / 2;
      scrollEl.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }

    function stepDesktop(direction) {
      const step = Math.max(300, (itemWidths[0] || 320) + 24);
      scrollEl.scrollBy({ left: direction * step, behavior: 'smooth' });
    }

    function updateCarouselVisuals() {
      rafId = null;
      const scrollLeft = scrollEl.scrollLeft;
      const viewportCenter = scrollLeft + cachedClientWidth / 2;

      let closestIndex = 0;
      let minDist = Infinity;

      for (let idx = 0; idx < items.length; idx++) {
        const dist = itemCenters[idx] - viewportCenter;
        const absDist = Math.abs(dist);
        if (absDist < minDist) {
          minDist = absDist;
          closestIndex = idx;
        }

        if (cachedIsMobile) {
          const norm = Math.max(-1.3, Math.min(1.3, dist / cachedStepWidth));
          const factor = Math.min(1, Math.abs(norm));
          const scale = 1 - factor * 0.12;
          const opacity = 1 - factor * 0.45;
          const rotate = Math.max(-6, Math.min(6, -norm * 5.5));

          const style = items[idx].style;
          style.setProperty('--slide-scale', scale.toFixed(3));
          style.setProperty('--slide-opacity', opacity.toFixed(3));
          style.setProperty('--slide-rotate', `${rotate.toFixed(2)}deg`);
        }
      }

      // Chỉ ghi DOM class/text khi slide đang focus thực sự thay đổi
      if (closestIndex !== activeIndex) {
        if (activeIndex >= 0 && items[activeIndex]) {
          items[activeIndex].classList.remove('is-active-slide');
          if (dots[activeIndex]) dots[activeIndex].classList.remove('active');
        }
        activeIndex = closestIndex;
        items[activeIndex].classList.add('is-active-slide');
        if (dots[activeIndex]) dots[activeIndex].classList.add('active');
        counterEl.textContent = `${activeIndex + 1} / ${items.length}`;
      }

      if (cachedIsMobile) {
        prevBtn.classList.toggle('is-hidden', activeIndex === 0);
        nextBtn.classList.toggle('is-hidden', activeIndex === items.length - 1);
      } else {
        const atStart = scrollLeft <= 8;
        const atEnd = scrollLeft + cachedClientWidth >= cachedScrollWidth - 8;
        prevBtn.classList.toggle('is-hidden', atStart);
        nextBtn.classList.toggle('is-hidden', atEnd);
      }
    }

    function scheduleUpdate() {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(updateCarouselVisuals);
    }

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        measureLayout();
        scheduleUpdate();
      }, 120);
    }, { passive: true });

    scrollEl.addEventListener('scroll', scheduleUpdate, { passive: true });

    prevBtn.addEventListener('click', () => {
      if (cachedIsMobile) {
        scrollToIndex(activeIndex - 1);
      } else {
        stepDesktop(-1);
      }
    });

    nextBtn.addEventListener('click', () => {
      if (cachedIsMobile) {
        scrollToIndex(activeIndex + 1);
      } else {
        stepDesktop(1);
      }
    });

    measureLayout();
    updateCarouselVisuals();

    // Re-measure khi section hiện ra (quan trọng khi dùng content-visibility: auto) hoặc đổi kích thước
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        measureLayout();
        scheduleUpdate();
      });
      ro.observe(scrollEl);
    }

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        if (entries[0] && entries[0].isIntersecting) {
          measureLayout();
          scheduleUpdate();
        }
      }, { rootMargin: '200px 0px' });
      io.observe(scrollEl);
    }

    // Đo lại sau khi ảnh gốc lazy-load xong làm thay đổi width nếu có
    window.addEventListener('load', () => {
      measureLayout();
      updateCarouselVisuals();
    }, { once: true });
  });
}

/* ==========================================================================
   3D STAGE TILT & CURSOR SPOTLIGHT FOR GALLERY CARDS (DESKTOP)
   ========================================================================== */
function initCardStageEffects() {
  if (PerformanceEngine.isReducedMotion) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const cards = document.querySelectorAll('.gallery-item-carl, .poster-item-carl');
  cards.forEach((card) => {
    let rafId = null;
    let lastEvent = null;
    let rect = null;

    function updateTilt() {
      rafId = null;
      if (!lastEvent || !rect || !rect.width || !rect.height || window.innerWidth <= 768) return;

      const nx = Math.max(-0.5, Math.min(0.5, (lastEvent.clientX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, (lastEvent.clientY - rect.top) / rect.height - 0.5));

      card.style.setProperty('--mx', `${((nx + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${((ny + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty('--ry', `${(nx * 10).toFixed(2)}deg`);
      card.style.setProperty('--rx', `${(-ny * 10).toFixed(2)}deg`);
      card.style.setProperty('--lift', '-6px');
    }

    card.addEventListener('mouseenter', () => {
      if (window.innerWidth <= 768 || PerformanceEngine.tier === 'eco-60') return;
      rect = card.getBoundingClientRect();
      card.style.transition = 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.35s ease, box-shadow 0.35s ease';
    }, { passive: true });

    card.addEventListener('mousemove', (e) => {
      if (window.innerWidth <= 768 || PerformanceEngine.tier === 'eco-60') return;
      lastEvent = e;
      if (rafId === null) {
        rafId = requestAnimationFrame(updateTilt);
      }
    }, { passive: true });

    card.addEventListener('mouseleave', () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastEvent = null;
      rect = null;
      card.style.transition = '';
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--lift', '0px');
      card.style.setProperty('--mx', '50%');
      card.style.setProperty('--my', '50%');
    }, { passive: true });
  });
}
