/**
 * Diaries — Interactive Cursor Physics, Ambient Sunlight & Reader Logic
 */
(() => {
  const data = window.DIARY_CONTENT;
  if (!data) return;

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isFinePointer = window.matchMedia("(pointer: fine)").matches;

  // DOM refs
  const root = document.documentElement;
  const body = document.body;
  const brandLink = document.getElementById("brandLink");
  const missPulseBtn = document.getElementById("missPulseBtn");
  const pulseText = document.getElementById("pulseText");
  const diaryNav = document.getElementById("diaryNav");
  const dynamicCaption = document.getElementById("dynamicCaption");
  const metaRight = document.getElementById("metaRight");

  const portraitStage = document.getElementById("portraitStage");
  const portraitCard = document.getElementById("portraitCard");
  const portraitImg = document.getElementById("portraitImg");
  const portraitSheen = document.getElementById("portraitSheen");
  const portraitHalo = document.getElementById("portraitHalo");
  const portraitWhisper = document.getElementById("portraitWhisper");

  const cursorDot = document.getElementById("cursorDot");
  const cursorRing = document.getElementById("cursorRing");
  const cursorLabel = document.getElementById("cursorLabel");
  const rippleLayer = document.getElementById("rippleLayer");
  const canvas = document.getElementById("dustCanvas");

  // Reader refs
  const reader = document.getElementById("reader");
  const readerBackdrop = document.getElementById("readerBackdrop");
  const readerShell = document.getElementById("readerShell");
  const readerProgress = document.getElementById("readerProgress");
  const readerClose = document.getElementById("readerClose");
  const readerEyebrow = document.getElementById("readerEyebrow");
  const readerBody = document.getElementById("readerBody");
  const readerTitle = document.getElementById("readerTitle");
  const readerIndex = document.getElementById("readerIndex");
  const readerLead = document.getElementById("readerLead");
  const readerEntries = document.getElementById("readerEntries");
  const readerLinkSlot = document.getElementById("readerLinkSlot");
  const readerClosing = document.getElementById("readerClosing");
  const readerNote = document.getElementById("readerNote");
  const readerPrev = document.getElementById("readerPrev");
  const readerNext = document.getElementById("readerNext");
  const readerPrevLabel = document.getElementById("readerPrevLabel");
  const readerNextLabel = document.getElementById("readerNextLabel");
  const readerCounter = document.getElementById("readerCounter");

  // Hydrate static content
  brandLink.textContent = data.brand;
  metaRight.textContent = data.year;
  dynamicCaption.textContent = data.defaultCaption;
  portraitWhisper.textContent = data.portraitHoverWhisper;
  pulseText.textContent = data.pulseLabel;

  const defaultAccent = "234, 200, 154";
  let currentAccentRgb = defaultAccent;
  let currentSectionIndex = -1;
  let pulseIdx = 0;
  let captionTimer = null;

  function setAccent(rgb) {
    currentAccentRgb = rgb || defaultAccent;
    root.style.setProperty("--accent-rgb", currentAccentRgb);
  }

  function swapCaption(text, isWhisper = false) {
    if (dynamicCaption.textContent === text) return;
    clearTimeout(captionTimer);
    dynamicCaption.classList.add("is-swapping");
    captionTimer = setTimeout(() => {
      dynamicCaption.textContent = text;
      dynamicCaption.classList.toggle("is-whisper", isWhisper);
      dynamicCaption.classList.remove("is-swapping");
    }, 150);
  }

  // Render diary menu items
  const menuButtons = [];
  data.sections.forEach((section, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "diary-item";
    if (section.title.length > 13) btn.classList.add("is-long");
    btn.dataset.style = section.style;
    btn.dataset.id = section.id;
    btn.dataset.cursor = "read";
    btn.style.animationDelay = `${0.16 + idx * 0.08}s`;

    const label = document.createElement("span");
    label.className = "diary-item-label";
    label.textContent = section.title;

    const num = document.createElement("span");
    num.className = "diary-item-index";
    num.textContent = section.index;

    btn.appendChild(label);
    btn.appendChild(num);

    // Magnetic hover state
    const mag = { x: 0, y: 0, tx: 0, ty: 0 };

    btn.addEventListener("pointerenter", () => {
      diaryNav.classList.add("has-hover");
      btn.classList.add("is-active");
      setAccent(section.accentRgb);
      swapCaption(section.whisper, true);
      setCursorMode("active", "READ");
    });

    btn.addEventListener("pointermove", (e) => {
      if (prefersReduced || !isFinePointer) return;
      const r = btn.getBoundingClientRect();
      const relX = (e.clientX - r.left) / r.width - 0.5;
      const relY = (e.clientY - r.top) / r.height - 0.5;
      mag.tx = Math.max(-14, Math.min(18, relX * 22 + 8));
      mag.ty = Math.max(-6, Math.min(6, relY * 10));
    });

    btn.addEventListener("pointerleave", () => {
      btn.classList.remove("is-active");
      mag.tx = 0;
      mag.ty = 0;
      if (!diaryNav.querySelector(".is-active")) {
        diaryNav.classList.remove("has-hover");
        setAccent(defaultAccent);
        swapCaption(data.defaultCaption, false);
      }
      resetCursorMode();
    });

    btn.addEventListener("click", () => {
      openReader(idx);
    });

    diaryNav.appendChild(btn);
    menuButtons.push({ btn, label, mag });
  });

  // Top-right gentle interactive pulse button cycles longing whispers & emits ripple
  missPulseBtn.addEventListener("click", (e) => {
    spawnRipple(e.clientX, e.clientY);
    pulseIdx = (pulseIdx + 1) % data.pulseMessages.length;
    pulseText.classList.add("swapping");
    setTimeout(() => {
      pulseText.textContent = data.pulseMessages[pulseIdx];
      pulseText.classList.remove("swapping");
    }, 220);
  });

  brandLink.addEventListener("click", (e) => {
    e.preventDefault();
    if (body.classList.contains("reader-open")) closeReader();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // --------------------------------------------------------------------------
  // Pointer Tracking & Smooth Spring Physics
  // --------------------------------------------------------------------------
  let vw = window.innerWidth;
  let vh = window.innerHeight;

  const pointer = {
    tx: vw * 0.5,
    ty: vh * 0.45,
    x: vw * 0.5,
    y: vh * 0.45,
    ringX: vw * 0.5,
    ringY: vh * 0.45,
    vx: 0,
    vy: 0,
    inside: false
  };

  const portraitPhysics = {
    rx: 0, ry: 0, trx: 0, try: 0,
    px: 0, py: 0, tpx: 0, tpy: 0,
    hx: 0, hy: 0,
    sx: 50, sy: 40, tsx: 50, tsy: 40,
    hovered: false
  };

  function setCursorMode(mode, label = "") {
    if (!isFinePointer || prefersReduced) return;
    body.classList.remove("cursor-active", "cursor-portrait");
    if (mode === "active") {
      body.classList.add("cursor-active");
      cursorLabel.textContent = label;
    } else if (mode === "portrait") {
      body.classList.add("cursor-portrait");
      cursorLabel.textContent = "";
    } else {
      cursorLabel.textContent = "";
    }
  }

  function resetCursorMode() {
    setCursorMode("default", "");
  }

  // Hover cursor cues for non-menu interactive elements
  portraitStage.addEventListener("pointerenter", () => {
    portraitPhysics.hovered = true;
    portraitStage.classList.add("is-hovered");
    setCursorMode("portrait");
  });
  portraitStage.addEventListener("pointerleave", () => {
    portraitPhysics.hovered = false;
    portraitStage.classList.remove("is-hovered");
    resetCursorMode();
  });

  [
    { el: readerClose, label: "CLOSE" },
    { el: readerPrev, label: "PREV" },
    { el: readerNext, label: "NEXT" },
    { el: missPulseBtn, label: "FEEL" },
    { el: brandLink, label: "TOP" }
  ].forEach(({ el, label }) => {
    el.addEventListener("pointerenter", () => setCursorMode("active", label));
    el.addEventListener("pointerleave", resetCursorMode);
  });

  // Track global pointer
  window.addEventListener("pointermove", (e) => {
    pointer.vx = e.clientX - pointer.tx;
    pointer.vy = e.clientY - pointer.ty;
    pointer.tx = e.clientX;
    pointer.ty = e.clientY;
    if (!pointer.inside && isFinePointer) {
      pointer.inside = true;
      body.classList.add("cursor-visible");
    }

    // Update reader subtle radial glow when open
    if (body.classList.contains("reader-open")) {
      const rr = readerShell.getBoundingClientRect();
      const rx = ((e.clientX - rr.left) / rr.width) * 100;
      const ry = ((e.clientY - rr.top) / rr.height) * 100;
      readerShell.style.setProperty("--rmx", `${rx}%`);
      readerShell.style.setProperty("--rmy", `${ry}%`);
    }
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    pointer.inside = false;
    body.classList.remove("cursor-visible");
  });

  window.addEventListener("pointerdown", (e) => {
    body.classList.add("cursor-pressing");
    // Quiet warm ripple when clicking empty space
    if (!e.target.closest("button, a, .reader-body")) {
      spawnRipple(e.clientX, e.clientY);
    }
  });

  window.addEventListener("pointerup", () => {
    body.classList.remove("cursor-pressing");
  });

  function spawnRipple(x, y) {
    if (prefersReduced) return;
    const el = document.createElement("span");
    el.className = "touch-ripple";
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    rippleLayer.appendChild(el);
    setTimeout(() => el.remove(), 1350);
  }

  // --------------------------------------------------------------------------
  // Delicate Sunlit Dust Motes Canvas
  // --------------------------------------------------------------------------
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let particles = [];

  function initCanvas() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.floor(vw * dpr);
    canvas.height = Math.floor(vh * dpr);
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(68, Math.max(28, Math.floor((vw * vh) / 22000)));
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * vw,
      y: Math.random() * vh,
      r: 0.7 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.18,
      vy: -0.06 - Math.random() * 0.18,
      alpha: 0.12 + Math.random() * 0.32,
      phase: Math.random() * Math.PI * 2,
      depth: 0.4 + Math.random() * 1.2
    }));
  }

  initCanvas();
  window.addEventListener("resize", initCanvas);

  // --------------------------------------------------------------------------
  // Main Animation Loop
  // --------------------------------------------------------------------------
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function tick(now) {
    // Smooth cursor position
    pointer.x = lerp(pointer.x, pointer.tx, 0.11);
    pointer.y = lerp(pointer.y, pointer.ty, 0.11);
    pointer.ringX = lerp(pointer.ringX, pointer.tx, 0.16);
    pointer.ringY = lerp(pointer.ringY, pointer.ty, 0.16);
    pointer.vx *= 0.88;
    pointer.vy *= 0.88;

    // Ambient sunlight gradient follows eased pointer
    root.style.setProperty("--mx", `${pointer.x.toFixed(1)}px`);
    root.style.setProperty("--my", `${pointer.y.toFixed(1)}px`);

    // Custom cursor transform
    if (isFinePointer && !prefersReduced) {
      cursorDot.style.transform = `translate3d(${pointer.tx.toFixed(1)}px, ${pointer.ty.toFixed(1)}px, 0)`;
      cursorRing.style.transform = `translate3d(${pointer.ringX.toFixed(1)}px, ${pointer.ringY.toFixed(1)}px, 0)`;
    }

    // 3D chiaroscuro portrait reaction (reacts globally, stronger when hovered)
    if (!prefersReduced && !body.classList.contains("reader-open")) {
      const pr = portraitStage.getBoundingClientRect();
      const cx = pr.left + pr.width / 2;
      const cy = pr.top + pr.height / 2;
      const nx = Math.max(-1.4, Math.min(1.4, (pointer.x - cx) / (vw * 0.45)));
      const ny = Math.max(-1.4, Math.min(1.4, (pointer.y - cy) / (vh * 0.45)));

      const tiltStrength = portraitPhysics.hovered ? 9.5 : 4.2;
      portraitPhysics.trx = -ny * tiltStrength;
      portraitPhysics.try = nx * tiltStrength;
      portraitPhysics.tpx = -nx * (portraitPhysics.hovered ? 14 : 7);
      portraitPhysics.tpy = -ny * (portraitPhysics.hovered ? 12 : 6);

      // Local sheen coordinates inside portrait
      portraitPhysics.tsx = ((pointer.x - pr.left) / Math.max(1, pr.width)) * 100;
      portraitPhysics.tsy = ((pointer.y - pr.top) / Math.max(1, pr.height)) * 100;

      portraitPhysics.rx = lerp(portraitPhysics.rx, portraitPhysics.trx, 0.09);
      portraitPhysics.ry = lerp(portraitPhysics.ry, portraitPhysics.try, 0.09);
      portraitPhysics.px = lerp(portraitPhysics.px, portraitPhysics.tpx, 0.08);
      portraitPhysics.py = lerp(portraitPhysics.py, portraitPhysics.tpy, 0.08);
      portraitPhysics.hx = lerp(portraitPhysics.hx, nx * 24, 0.07);
      portraitPhysics.hy = lerp(portraitPhysics.hy, ny * 20, 0.07);
      portraitPhysics.sx = lerp(portraitPhysics.sx, portraitPhysics.tsx, 0.12);
      portraitPhysics.sy = lerp(portraitPhysics.sy, portraitPhysics.tsy, 0.12);

      portraitCard.style.transform =
        `rotateX(${portraitPhysics.rx.toFixed(2)}deg) rotateY(${portraitPhysics.ry.toFixed(2)}deg)`;
      portraitImg.style.transform =
        `scale(1.075) translate3d(${portraitPhysics.px.toFixed(2)}px, ${portraitPhysics.py.toFixed(2)}px, 0)`;
      portraitHalo.style.transform =
        `translate3d(${portraitPhysics.hx.toFixed(1)}px, ${portraitPhysics.hy.toFixed(1)}px, 0)`;

      portraitSheen.style.background =
        `radial-gradient(380px circle at ${portraitPhysics.sx.toFixed(1)}% ${portraitPhysics.sy.toFixed(1)}%, rgba(${currentAccentRgb}, 0.34), rgba(255, 244, 224, 0.06) 38%, transparent 72%)`;
    }

    // Magnetic diary menu typography
    for (const item of menuButtons) {
      item.mag.x = lerp(item.mag.x, item.mag.tx, 0.14);
      item.mag.y = lerp(item.mag.y, item.mag.ty, 0.14);
      item.label.style.transform =
        `translate3d(${item.mag.x.toFixed(2)}px, ${item.mag.y.toFixed(2)}px, 0)`;
    }

    // Draw sunlit dust motes reacting smoothly to cursor proximity & velocity
    if (!prefersReduced) {
      ctx.clearRect(0, 0, vw, vh);
      const t = now * 0.001;

      for (const p of particles) {
        // Gentle autonomous drift
        p.x += p.vx + Math.sin(t * 0.45 + p.phase) * 0.08 * p.depth;
        p.y += p.vy;

        // Cursor proximity interaction (warm swirl / gentle attraction)
        const dx = pointer.x - p.x;
        const dy = pointer.y - p.y;
        const dist = Math.hypot(dx, dy);
        let boost = 0;

        if (dist < 220 && dist > 1) {
          const force = (1 - dist / 220);
          boost = force * 0.52;
          // Soft tangential drift + gentle pull toward the light beam
          p.x += (dx / dist) * force * 0.18 + pointer.vx * force * 0.015 * p.depth;
          p.y += (dy / dist) * force * 0.18 + pointer.vy * force * 0.015 * p.depth;
        }

        // Wrap around edges
        if (p.y < -12) { p.y = vh + 12; p.x = Math.random() * vw; }
        if (p.x < -12) p.x = vw + 12;
        if (p.x > vw + 12) p.x = -12;

        const twinkle = 0.72 + Math.sin(t * 1.1 + p.phase) * 0.28;
        const alpha = Math.min(0.88, p.alpha * twinkle + boost);
        const radius = p.r + boost * 1.4;

        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${currentAccentRgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);

  // --------------------------------------------------------------------------
  // Editorial Reader Overlay
  // --------------------------------------------------------------------------
  function renderReaderSection(idx) {
    const total = data.sections.length;
    currentSectionIndex = (idx + total) % total;
    const section = data.sections[currentSectionIndex];

    setAccent(section.accentRgb);
    readerEyebrow.textContent = section.eyebrow;
    readerTitle.textContent = section.title;
    readerTitle.className = `reader-title ${section.style === "serif" ? "is-serif" : "is-sans"}`;
    readerIndex.textContent = section.index;
    readerLead.textContent = section.lead;
    readerClosing.textContent = section.closing;
    readerNote.textContent = section.note;
    readerCounter.textContent = `${String(currentSectionIndex + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;

    // Build entry cards
    readerEntries.innerHTML = "";
    section.entries.forEach((entry, i) => {
      const card = document.createElement("section");
      card.className = "entry-card";
      card.style.animationDelay = `${0.06 + i * 0.08}s`;

      const dateEl = document.createElement("p");
      dateEl.className = "entry-date";
      dateEl.textContent = entry.date;

      const headingEl = document.createElement("h3");
      headingEl.className = "entry-heading";
      headingEl.textContent = entry.heading;

      const bodyEl = document.createElement("p");
      bodyEl.className = "entry-body";
      bodyEl.textContent = entry.body;

      card.appendChild(dateEl);
      card.appendChild(headingEl);
      card.appendChild(bodyEl);
      readerEntries.appendChild(card);
    });

    // Optional external link card (e.g. Notion journal)
    readerLinkSlot.innerHTML = "";
    if (section.externalLink && section.externalLink.url) {
      const link = document.createElement("a");
      link.className = "reader-link-card";
      link.href = section.externalLink.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.animationDelay = `${0.08 + section.entries.length * 0.08}s`;

      const top = document.createElement("span");
      top.className = "reader-link-eyebrow";
      top.textContent = section.externalLink.eyebrow || "External Page";

      const titleRow = document.createElement("span");
      titleRow.className = "reader-link-title-row";

      const linkTitle = document.createElement("span");
      linkTitle.className = "reader-link-title";
      linkTitle.textContent = section.externalLink.title;

      const arrow = document.createElement("span");
      arrow.className = "reader-link-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";

      titleRow.appendChild(linkTitle);
      titleRow.appendChild(arrow);

      const desc = document.createElement("span");
      desc.className = "reader-link-desc";
      desc.textContent = section.externalLink.description || "";

      const cta = document.createElement("span");
      cta.className = "reader-link-cta";
      cta.textContent = section.externalLink.cta || "Open link";

      link.appendChild(top);
      link.appendChild(titleRow);
      if (section.externalLink.description) link.appendChild(desc);
      link.appendChild(cta);

      link.addEventListener("pointerenter", () => setCursorMode("active", "OPEN"));
      link.addEventListener("pointerleave", resetCursorMode);

      readerLinkSlot.appendChild(link);
    }

    // Prev / Next labels
    const prevSec = data.sections[(currentSectionIndex - 1 + total) % total];
    const nextSec = data.sections[(currentSectionIndex + 1) % total];
    readerPrevLabel.textContent = prevSec.title;
    readerNextLabel.textContent = nextSec.title;

    readerBody.scrollTop = 0;
    updateReaderProgress();
  }

  function openReader(idx) {
    renderReaderSection(idx);
    body.classList.add("reader-open");
    reader.classList.add("is-open");
    reader.setAttribute("aria-hidden", "false");
    resetCursorMode();
    readerClose.focus({ preventScroll: true });
    history.replaceState(null, "", `#${data.sections[currentSectionIndex].id}`);
  }

  function closeReader() {
    body.classList.remove("reader-open");
    reader.classList.remove("is-open");
    reader.setAttribute("aria-hidden", "true");
    setAccent(defaultAccent);
    resetCursorMode();
    history.replaceState(null, "", window.location.pathname + window.location.search);
    if (menuButtons[currentSectionIndex]) {
      menuButtons[currentSectionIndex].btn.focus({ preventScroll: true });
    }
  }

  function updateReaderProgress() {
    const maxScroll = readerBody.scrollHeight - readerBody.clientHeight;
    if (maxScroll <= 4) {
      readerProgress.style.width = "100%";
      return;
    }
    const pct = Math.min(100, Math.max(0, (readerBody.scrollTop / maxScroll) * 100));
    readerProgress.style.width = `${pct.toFixed(1)}%`;
  }

  readerBody.addEventListener("scroll", updateReaderProgress, { passive: true });
  readerClose.addEventListener("click", closeReader);
  readerBackdrop.addEventListener("click", closeReader);
  readerPrev.addEventListener("click", () => renderReaderSection(currentSectionIndex - 1));
  readerNext.addEventListener("click", () => renderReaderSection(currentSectionIndex + 1));

  window.addEventListener("keydown", (e) => {
    if (!body.classList.contains("reader-open")) return;
    if (e.key === "Escape") closeReader();
    if (e.key === "ArrowLeft") renderReaderSection(currentSectionIndex - 1);
    if (e.key === "ArrowRight") renderReaderSection(currentSectionIndex + 1);
  });

  // Open directly from hash if shared (e.g. #letters)
  if (window.location.hash) {
    const targetId = window.location.hash.slice(1);
    const foundIdx = data.sections.findIndex((s) => s.id === targetId);
    if (foundIdx !== -1) {
      setTimeout(() => openReader(foundIdx), 250);
    }
  }
})();
