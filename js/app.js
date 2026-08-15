(() => {
  "use strict";
  const CFG = window.SITE_CONFIG;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $all = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    data: null,
    ownerToken: localStorage.getItem("ownerToken") || null,
    vip: JSON.parse(localStorage.getItem("vipSession") || "null"), // {hasRole, username, avatar, ...} decoded client-side copy
    vipToken: localStorage.getItem("vipToken") || null,
    storeFilter: "Tous",
  };

  // ---------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._h);
    toast._h = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function esc(str) {
    return (str || "").toString().replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function uid() {
    return (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + Math.random().toString(16).slice(2));
  }

  async function api(path, opts = {}) {
    const res = await fetch(`/api/${path}`, {
      ...opts,
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    });
    let body = null;
    try { body = await res.json(); } catch { /* no body */ }
    if (!res.ok) throw new Error((body && body.error) || `Erreur ${res.status}`);
    return body;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadImage(file) {
    if (!file.type.startsWith("image/")) throw new Error("Seules les images sont acceptées.");
    if (file.size > 3.5 * 1024 * 1024) throw new Error("Image trop lourde (3,5 Mo max).");
    const dataBase64 = await fileToBase64(file);
    const res = await api("upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${state.ownerToken}` },
      body: JSON.stringify({ dataBase64, contentType: file.type }),
    });
    return res.url;
  }

  // ---- Item preview carousel (multi-photos + vidéo) ----
  function videoEmbed(url) {
    const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
    if (yt) {
      return `<iframe src="https://www.youtube.com/embed/${yt[1]}" title="video" frameborder="0"
        allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen
        style="width:100%;height:100%;border:0;"></iframe>`;
    }
    return `<video src="${esc(url)}" controls style="width:100%;height:100%;object-fit:contain;background:#000;"></video>`;
  }

  // Modale de preview générique (photos + vidéo, swipe) — utilisée par le Store et les Projets
  function showItemPreview(item, opts = {}) {
    const images = (item.images && item.images.length) ? item.images : (item.image ? [item.image] : []);
    const hasVideo = !!(item.video && item.video.trim());
    const slideCount = images.length + (hasVideo ? 1 : 0);

    const slidesHtml = images.map((url) =>
      `<div class="item-slide" style="background-image:url('${esc(url)}')"></div>`
    ).join("") + (hasVideo ? `<div class="item-slide item-slide-video">${videoEmbed(item.video.trim())}</div>` : "");

    const dotsHtml = Array.from({ length: slideCount }).map((_, i) =>
      `<span class="${i === 0 ? "active" : ""}"></span>`
    ).join("");

    const tagsHtml = `
      ${item.category ? `<span class="tag">${esc(item.category)}</span>` : ""}
      ${item.engine ? `<span class="tag">${esc(item.engine)}</span>` : ""}
      ${(item.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}`;

    $("#itemModalBody").innerHTML = `
      ${slideCount ? `
        <div class="item-carousel">
          <div class="item-carousel-track">${slidesHtml}</div>
          ${slideCount > 1 ? `
            <button type="button" class="item-carousel-arrow prev" data-carousel-prev>‹</button>
            <button type="button" class="item-carousel-arrow next" data-carousel-next>›</button>
            <div class="item-carousel-dots">${dotsHtml}</div>` : ""}
        </div>` : ""}
      <h3 style="margin:16px 0 8px;">${esc(item.title)}</h3>
      <div class="tags" style="margin-bottom:12px;">${tagsHtml}</div>
      <p style="color:var(--text-dim); line-height:1.6;">${esc(item.desc || "")}</p>
      ${opts.showPrice ? `
        <div class="price" style="font-size:20px; margin-top:14px;">${item.price ? esc(item.price) + "€" : "Gratuit"}</div>
        <a class="btn btn-primary" href="${esc(CFG.discordInviteUrl || "#")}" target="_blank" rel="noopener" style="width:100%; justify-content:center; margin-top:16px;">🎮 Acheter sur Discord</a>` : ""}`;

    openModal("itemModal");
    wireItemCarousel($("#itemModalBody"));
    // swipe tactile entre les slides
    wireCarouselSwipe($("#itemModalBody"));
  }

  function wireCarouselSwipe(root) {
    const wrap = $(".item-carousel", root);
    const track = $(".item-carousel-track", root);
    if (!wrap || !track) return;
    let startX = 0, deltaX = 0, dragging = false;
    const threshold = 40;

    function onStart(x) { dragging = true; startX = x; deltaX = 0; track.style.transition = "none"; }
    function onMove(x) {
      if (!dragging) return;
      deltaX = x - startX;
    }
    function onEnd() {
      if (!dragging) return;
      dragging = false;
      track.style.transition = "";
      if (Math.abs(deltaX) > threshold) {
        const btn = deltaX > 0 ? $("[data-carousel-prev]", root) : $("[data-carousel-next]", root);
        if (btn) btn.click();
      }
      deltaX = 0;
    }

    wrap.addEventListener("touchstart", (e) => onStart(e.touches[0].clientX), { passive: true });
    wrap.addEventListener("touchmove", (e) => onMove(e.touches[0].clientX), { passive: true });
    wrap.addEventListener("touchend", onEnd);

    wrap.addEventListener("mousedown", (e) => { e.preventDefault(); onStart(e.clientX); });
    window.addEventListener("mousemove", (e) => onMove(e.clientX));
    window.addEventListener("mouseup", onEnd);
  }

  function wireItemCarousel(root) {
    const track = $(".item-carousel-track", root);
    if (!track) return;
    const slides = $all(".item-slide", track);
    const dots = $all(".item-carousel-dots span", root);
    let idx = 0;
    function show(i) {
      idx = (i + slides.length) % slides.length;
      track.style.transform = `translateX(-${idx * 100}%)`;
      dots.forEach((d, di) => d.classList.toggle("active", di === idx));
    }
    const prevBtn = $("[data-carousel-prev]", root);
    const nextBtn = $("[data-carousel-next]", root);
    if (prevBtn) prevBtn.addEventListener("click", () => show(idx - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => show(idx + 1));
    dots.forEach((d, di) => d.addEventListener("click", () => show(di)));
  }

  function openModal(id) { $("#" + id).classList.add("open"); }
  function closeModal(id) { $("#" + id).classList.remove("open"); }
  $all("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
  $all(".modal-overlay").forEach((ov) => ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.remove("open"); }));

  // ---------------------------------------------------------------
  // Loader
  // ---------------------------------------------------------------
  window.addEventListener("load", () => {
    setTimeout(() => $("#loader").classList.add("hide"), 1400);
  });

  // ---------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------
  function showView(name) {
    $all(".view").forEach((v) => v.classList.remove("active"));
    const el = $("#view-" + name);
    if (el) el.classList.add("active");
    $all("nav.links a").forEach((a) => a.classList.toggle("active", a.dataset.nav === name));
    $("#navLinks").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }

  $all("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      showView(el.dataset.nav);
    });
  });

  $("#mobileToggle").addEventListener("click", () => $("#navLinks").classList.toggle("open"));

  // ---------------------------------------------------------------
  // Header links from config
  // ---------------------------------------------------------------
  $("#discordBtn").href = CFG.discordInviteUrl;

  function renderContactActions() {
    const html = `
      <a class="btn btn-primary" href="mailto:${esc(CFG.contactEmail)}">✉ ${esc(CFG.contactEmail)}</a>
      <a class="btn" href="${esc(CFG.youtubeUrl)}" target="_blank" rel="noopener">▶ YouTube</a>
      <a class="btn" href="${esc(CFG.discordUrl)}" target="_blank" rel="noopener">◈ Discord</a>`;
    $("#contactActions").innerHTML = html;
    $("#contactActionsHome").innerHTML = html;
  }

  // ---------------------------------------------------------------
  // Hero carousel
  // ---------------------------------------------------------------
  let heroTimer = null;
  function renderHero() {
    const frame = $("#heroFrame");
    const images = (state.data.hero && state.data.hero.images) || [];
    $all(".slide", frame).forEach((n) => n.remove());
    const dotsWrap = $("#heroDots");
    dotsWrap.innerHTML = "";
    $("#heroPlaceholder").style.display = images.length ? "none" : "flex";
    if (!images.length) return;

    images.forEach((url, i) => {
      const slide = document.createElement("div");
      slide.className = "slide" + (i === 0 ? " active" : "");
      slide.style.backgroundImage = `url("${url}")`;
      frame.insertBefore(slide, dotsWrap);
      const dot = document.createElement("span");
      if (i === 0) dot.className = "active";
      dotsWrap.appendChild(dot);
    });

    if (images.length < 2) return;
    let idx = 0;
    clearInterval(heroTimer);
    heroTimer = setInterval(() => {
      idx = (idx + 1) % images.length;
      $all(".slide", frame).forEach((s, i) => s.classList.toggle("active", i === idx));
      $all("span", dotsWrap).forEach((d, i) => d.classList.toggle("active", i === idx));
    }, 4200);
  }

  // ---------------------------------------------------------------
  // Ticker / announcements
  // ---------------------------------------------------------------
  function renderTicker() {
    const items = state.data.announcements || [];
    const track = $("#tickerTrack");
    if (!items.length) {
      track.innerHTML = `<div class="ticker-item">Aucune annonce pour le moment.</div>`;
      return;
    }
    const chunk = items.map((a) => `
      <div class="ticker-item">
        ${a.tag ? `<span class="tag">${esc(a.tag)}</span>` : ""}
        <span>${esc(a.text)}</span>
      </div>`).join("");
    // duplicate for seamless loop
    track.innerHTML = chunk + chunk;
  }

  // ---------------------------------------------------------------
  // Store
  // ---------------------------------------------------------------
  function storeCard(item) {
    const badgeClass = item.badgeType === "free" ? "free" : "paid";
    const badgeLabel = item.badgeType === "free" ? "FREE" : "PAID";
    return `
      <div class="card" data-preview="${esc(item.id)}">
        <div class="thumb" style="background-image:url('${esc(item.image || "")}')">
          <div class="badges">
            ${item.category ? `<span class="badge type">${esc(item.category)}</span>` : ""}
            <span class="badge ${badgeClass}">${badgeLabel}</span>
          </div>
          ${item.engine ? `<div class="engine">${esc(item.engine)}</div>` : ""}
        </div>
        <div class="card-body">
          <h4>${esc(item.title)}</h4>
          <p>${esc(item.desc || "")}</p>
          <div class="card-foot">
            <span class="price">${item.price ? esc(item.price) + "€" : "Gratuit"}</span>
          </div>
        </div>
      </div>`;
  }

  function renderStore() {
    const items = state.data.store || [];
    $("#storePreview").innerHTML = items.slice(0, 3).map(storeCard).join("") ||
      `<p class="section-sub">Aucun article publié pour le moment.</p>`;

    const categories = ["Tous", ...new Set(items.map((i) => i.category).filter(Boolean))];
    $("#storeFilters").innerHTML = categories.map((c) =>
      `<button class="filter-chip ${c === state.storeFilter ? "active" : ""}" data-filter="${esc(c)}">${esc(c)}</button>`
    ).join("");

    const filtered = state.storeFilter === "Tous" ? items : items.filter((i) => i.category === state.storeFilter);
    $("#storeGrid").innerHTML = filtered.map(storeCard).join("") ||
      `<p class="section-sub">Aucun article dans cette catégorie.</p>`;

    $all("[data-preview]").forEach((card) => card.addEventListener("click", () => {
      const item = items.find((i) => i.id === card.dataset.preview);
      if (item) showItemPreview(item, { showPrice: true });
    }));

    $all("[data-filter]").forEach((chip) => chip.addEventListener("click", () => {
      state.storeFilter = chip.dataset.filter;
      renderStore();
    }));
  }

  // ---------------------------------------------------------------
  // Projects
  // ---------------------------------------------------------------
  function projectCard(p) {
    const thumb = p.image || (p.images && p.images[0]) || "";
    return `
      <div class="card" data-project-preview="${esc(p.id)}">
        <div class="thumb" style="background-image:url('${esc(thumb)}')"></div>
        <div class="card-body">
          <h4>${esc(p.title)}</h4>
          <p>${esc(p.desc || "")}</p>
          <div class="tags">${(p.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
        </div>
      </div>`;
  }

  function renderProjects() {
    const items = state.data.projects || [];
    $("#projectsPreview").innerHTML = items.slice(0, 4).map(projectCard).join("") ||
      `<p class="section-sub">Aucun projet publié pour le moment.</p>`;
    $("#projectsGrid").innerHTML = items.map(projectCard).join("") ||
      `<p class="section-sub">Aucun projet publié pour le moment.</p>`;

    $all("[data-project-preview]").forEach((card) => card.addEventListener("click", () => {
      const item = items.find((i) => i.id === card.dataset.projectPreview);
      if (item) showItemPreview(item, { showPrice: false });
    }));
  }

  // ---------------------------------------------------------------
  // Reviews
  // ---------------------------------------------------------------
  function reviewCard(r) {
    const initial = esc((r.name || "?")[0].toUpperCase());
    return `
      <div class="review-card">
        <div class="stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</div>
        <p>"${esc(r.text)}"</p>
        <div class="reviewer">
          <span class="avatar-chip">${initial}</span>
          <b>${esc(r.name)} / ${esc(r.role || "").toUpperCase()}</b>
        </div>
      </div>`;
  }

  function renderReviews() {
    const items = state.data.reviews || [];
    $("#reviewsPreview").innerHTML = items.slice(0, 3).map(reviewCard).join("") ||
      `<p class="section-sub">Soyez le premier à laisser un avis.</p>`;
    $("#reviewsGrid").innerHTML = items.map(reviewCard).join("") ||
      `<p class="section-sub">Soyez le premier à laisser un avis.</p>`;
  }

  function wireReviewModal() {
    ["#openReviewBtn", "#openReviewBtnHome"].forEach((sel) => {
      const b = $(sel);
      if (b) b.addEventListener("click", () => openModal("reviewModal"));
    });
    $("#submitReviewBtn").addEventListener("click", async () => {
      const name = $("#reviewName").value.trim();
      const role = $("#reviewRole").value.trim();
      const rating = parseInt($("#reviewRating").value, 10);
      const text = $("#reviewText").value.trim();
      if (!name || !text) return toast("Merci de remplir votre nom et votre avis.");
      try {
        await api("reviews", { method: "POST", body: JSON.stringify({ name, role, rating, text }) });
        toast("Merci pour votre avis !");
        closeModal("reviewModal");
        $("#reviewName").value = ""; $("#reviewRole").value = ""; $("#reviewText").value = "";
        await refreshData();
      } catch (e) {
        toast(e.message);
      }
    });
  }

  // ---------------------------------------------------------------
  // VIP
  // ---------------------------------------------------------------
  function vipCard(v) {
    return `
      <div class="card">
        ${v.image ? `<div class="thumb" style="background-image:url('${esc(v.image)}')"></div>` : ""}
        <div class="card-body">
          <h4>${esc(v.title)}</h4>
          <p>${esc(v.text || "")}</p>
        </div>
      </div>`;
  }

  function renderVip() {
    const vipLink = $("#vipLink");
    const hasRole = state.vip && state.vip.hasRole;
    vipLink.classList.toggle("show", !!hasRole);

    const wrap = $("#vipContent");
    if (hasRole) {
      const items = state.data.vip || [];
      wrap.innerHTML = `
        <div class="vip-banner">✓ Connecté en tant que ${esc(state.vip.username || "membre VIP")} — accès débloqué.</div>
        <div class="grid grid-3">${items.map(vipCard).join("") || `<p class="section-sub">Aucun contenu VIP pour le moment.</p>`}</div>`;
    } else if (state.vip && state.vip.hasRole === false) {
      wrap.innerHTML = `
        <div class="vip-locked">
          <h2>Rôle requis manquant</h2>
          <p>Votre compte Discord ne possède pas le rôle donnant accès à cet onglet.</p>
        </div>`;
    } else {
      wrap.innerHTML = `
        <div class="vip-locked">
          <h2>Accès réservé</h2>
          <p>Cet onglet est réservé aux membres possédant le rôle dédié sur notre serveur Discord.</p>
          <br>
          <button class="btn btn-primary" id="vipDiscordBtn">SE CONNECTER AVEC DISCORD</button>
        </div>`;
    }
    const btn = $("#vipDiscordBtn");
    if (btn) btn.addEventListener("click", startDiscordLogin);
  }

  function startDiscordLogin() {
    const url = new URL("https://discord.com/api/oauth2/authorize");
    url.searchParams.set("client_id", CFG.discordClientId);
    url.searchParams.set("redirect_uri", CFG.discordRedirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "identify");
    window.location.href = url.toString();
  }

  function handleVipRedirect() {
    const params = new URLSearchParams(window.location.search);
    const vipStatus = params.get("vip");
    const session = params.get("session");
    if (!vipStatus) return;

    if (session) {
      // decode the (server-signed) payload just to read display fields client-side
      try {
        let b64 = session.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
        while (b64.length % 4) b64 += "=";
        const payloadJson = decodeURIComponent(escape(atob(b64)));
        const payload = JSON.parse(payloadJson);
        state.vip = payload;
        state.vipToken = session;
        localStorage.setItem("vipSession", JSON.stringify(payload));
        localStorage.setItem("vipToken", session);
      } catch { /* ignore */ }
    }
    if (vipStatus === "ok") toast("Connexion Discord réussie !");
    if (vipStatus === "denied") toast("Rôle Discord requis introuvable sur votre compte.");
    if (vipStatus === "error") toast("Erreur de connexion Discord. Réessayez.");

    params.delete("vip"); params.delete("session");
    const clean = window.location.pathname + (params.toString() ? "?" + params.toString() : "");
    history.replaceState({}, "", clean);
    showView("vip");
  }

  // ---------------------------------------------------------------
  // Owner: auth
  // ---------------------------------------------------------------
  function isOwner() { return !!state.ownerToken; }

  $("#ownerBtn").addEventListener("click", async () => {
    if (!state.data) {
      try { await refreshData(); } catch { toast("Impossible de charger le contenu du site, réessayez."); }
    }
    if (isOwner()) { showView("owner"); renderOwnerPanel(); }
    else openModal("ownerLoginModal");
  });

  $("#ownerLoginSubmit").addEventListener("click", async () => {
    const password = $("#ownerPasswordInput").value;
    try {
      const res = await api("owner-login", { method: "POST", body: JSON.stringify({ password }) });
      state.ownerToken = res.token;
      localStorage.setItem("ownerToken", res.token);
      $("#ownerLoginError").style.display = "none";
      $("#ownerPasswordInput").value = "";
      closeModal("ownerLoginModal");
      if (!state.data) { try { await refreshData(); } catch { /* handled elsewhere */ } }
      showView("owner");
      renderOwnerPanel();
    } catch (e) {
      $("#ownerLoginError").textContent = e.message;
      $("#ownerLoginError").style.display = "block";
    }
  });

  $("#ownerLogoutBtn").addEventListener("click", () => {
    state.ownerToken = null;
    localStorage.removeItem("ownerToken");
    showView("home");
  });

  async function saveSection(section, value) {
    await api("data", {
      method: "POST",
      headers: { Authorization: `Bearer ${state.ownerToken}` },
      body: JSON.stringify({ section, value }),
    });
  }

  // ---------------------------------------------------------------
  // Owner: panel tabs
  // ---------------------------------------------------------------
  $all(".owner-tab-btn").forEach((btn) => btn.addEventListener("click", () => {
    $all(".owner-tab-btn").forEach((b) => b.classList.remove("active"));
    $all(".owner-panel-section").forEach((s) => s.classList.remove("active"));
    btn.classList.add("active");
    $("#tab-" + btn.dataset.tab).classList.add("active");
  }));

  // ---- Hero images tab (drag & drop upload) ----
  function renderHeroThumbs() {
    const images = (state.data.hero && state.data.hero.images) || [];
    $("#heroThumbs").innerHTML = images.map((url, i) => `
      <div class="hero-thumb" style="background-image:url('${esc(url)}')">
        <button data-remove-hero="${i}" title="Retirer">×</button>
      </div>`).join("");
    $all("[data-remove-hero]").forEach((b) => b.addEventListener("click", async () => {
      const images = [...(state.data.hero.images || [])];
      images.splice(parseInt(b.dataset.removeHero, 10), 1);
      try {
        await saveSection("hero", { images });
        state.data.hero = { images };
        renderHeroThumbs();
        renderHero();
        toast("Image retirée.");
      } catch (e) { toast(e.message); }
    }));
  }

  async function addHeroImages(files) {
    if (!state.data) {
      toast("Chargement en cours, réessayez dans un instant.");
      return;
    }
    const status = $("#heroUploadStatus");
    const images = [...((state.data.hero && state.data.hero.images) || [])];
    let done = 0;
    for (const file of files) {
      status.textContent = `Envoi ${++done}/${files.length}...`;
      try {
        const url = await uploadImage(file);
        images.push(url);
      } catch (e) {
        toast(e.message);
      }
    }
    status.textContent = "";
    try {
      await saveSection("hero", { images });
      state.data.hero = { images };
      renderHeroThumbs();
      renderHero();
      toast("Images ajoutées.");
    } catch (e) { toast(e.message); }
  }

  function wireHeroDropzone() {
    const dz = $("#heroDropzone");
    const input = $("#heroFileInput");
    dz.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      if (input.files.length) addHeroImages(Array.from(input.files));
      input.value = "";
    });
    ["dragenter", "dragover"].forEach((evt) => dz.addEventListener(evt, (e) => {
      e.preventDefault(); dz.classList.add("dragover");
    }));
    ["dragleave", "drop"].forEach((evt) => dz.addEventListener(evt, (e) => {
      e.preventDefault(); dz.classList.remove("dragover");
    }));
    dz.addEventListener("drop", (e) => {
      const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith("image/"));
      if (files.length) addHeroImages(files);
    });
  }
  wireHeroDropzone();

  // ---- Generic list admin (store / projects / announcements / vip) ----
  const ENTITY_SCHEMAS = {
    store: {
      title: "un article du store",
      fields: [
        { key: "title", label: "Titre", type: "text" },
        { key: "price", label: "Prix (nombre, vide = gratuit)", type: "text" },
        { key: "badgeType", label: "Type", type: "select", options: [["paid", "Payant"], ["free", "Gratuit"]] },
        { key: "category", label: "Catégorie (ex: 3D MODEL, UI DESIGN)", type: "text" },
        { key: "engine", label: "Moteur (ex: UEFN)", type: "text" },
        { key: "images", label: "Photos (plusieurs possibles)", type: "gallery" },
        { key: "video", label: "Vidéo (lien YouTube ou fichier .mp4, optionnel)", type: "text" },
        { key: "desc", label: "Description", type: "textarea" },
      ],
      rowTitle: (i) => i.title,
      rowSub: (i) => `${i.category || ""} • ${i.price ? i.price + "€" : "Gratuit"}`,
    },
    projects: {
      title: "un projet",
      fields: [
        { key: "title", label: "Titre", type: "text" },
        { key: "images", label: "Photos (plusieurs possibles)", type: "gallery" },
        { key: "video", label: "Vidéo (lien YouTube ou fichier .mp4, optionnel)", type: "text" },
        { key: "desc", label: "Description", type: "textarea" },
        { key: "tags", label: "Tags (séparés par des virgules)", type: "tags" },
      ],
      rowTitle: (i) => i.title,
      rowSub: (i) => (i.tags || []).join(", "),
    },
    announcements: {
      title: "une annonce",
      fields: [
        { key: "text", label: "Texte", type: "text" },
        { key: "tag", label: "Étiquette (optionnel)", type: "text" },
        { key: "link", label: "Lien (optionnel)", type: "text" },
      ],
      rowTitle: (i) => i.text,
      rowSub: (i) => i.tag || "",
    },
    vip: {
      title: "un contenu VIP",
      fields: [
        { key: "title", label: "Titre", type: "text" },
        { key: "image", label: "Image (optionnel)", type: "image" },
        { key: "text", label: "Texte", type: "textarea" },
      ],
      rowTitle: (i) => i.title,
      rowSub: () => "",
    },
  };

  let editorState = { section: null, item: null };

  function openEditor(section, item) {
    const schema = ENTITY_SCHEMAS[section];
    editorState = { section, item: item ? { ...item } : { id: uid() } };
    $("#editorTitle").textContent = item ? `Modifier ${schema.title}` : `Ajouter ${schema.title}`;
    $("#editorFields").innerHTML = schema.fields.map((f) => {
      const val = editorState.item[f.key];
      if (f.type === "textarea") {
        return `<div class="field"><label>${esc(f.label)}</label><textarea data-field="${f.key}">${esc(val || "")}</textarea></div>`;
      }
      if (f.type === "select") {
        return `<div class="field"><label>${esc(f.label)}</label><select data-field="${f.key}">${f.options.map(([v, l]) => `<option value="${v}" ${val === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>`;
      }
      if (f.type === "tags") {
        return `<div class="field"><label>${esc(f.label)}</label><input data-field="${f.key}" value="${esc((val || []).join(", "))}"></div>`;
      }
      if (f.type === "image") {
        const hasImg = !!val;
        return `
          <div class="field">
            <label>${esc(f.label)}</label>
            <div class="dropzone ${hasImg ? "has-image" : ""}" data-imgfield="${f.key}" style="${hasImg ? `` : ""}">
              <input type="file" accept="image/*" hidden>
              <div class="dz-preview" style="background-image:url('${esc(val || "")}')"></div>
              <div class="dz-text">📷 Glissez une image ou cliquez pour parcourir</div>
              <div class="dz-hint">JPG / PNG / WebP — 3,5 Mo max</div>
            </div>
          </div>`;
      }
      if (f.type === "gallery") {
        return `
          <div class="field">
            <label>${esc(f.label)}</label>
            <div class="gallery-editor" data-galleryfield="${f.key}">
              <div class="hero-drop-grid gallery-thumbs"></div>
              <div class="dropzone" data-gallery-drop>
                <input type="file" accept="image/*" multiple hidden>
                <div class="dz-text">📷 Glissez une ou plusieurs images ou cliquez pour parcourir</div>
                <div class="dz-hint">JPG / PNG / WebP — 3,5 Mo max par image</div>
              </div>
            </div>
          </div>`;
      }
      return `<div class="field"><label>${esc(f.label)}</label><input data-field="${f.key}" value="${esc(val || "")}"></div>`;
    }).join("");

    // wire up image dropzones for this editor instance
    schema.fields.filter((f) => f.type === "image").forEach((f) => {
      const dz = $(`[data-imgfield="${f.key}"]`, $("#editorFields"));
      const input = $("input[type=file]", dz);
      const preview = $(".dz-preview", dz);

      const setImage = async (file) => {
        try {
          $(".dz-text", dz).textContent = "Envoi en cours...";
          const url = await uploadImage(file);
          editorState.item[f.key] = url;
          preview.style.backgroundImage = `url('${url}')`;
          dz.classList.add("has-image");
          $(".dz-text", dz).textContent = "📷 Image chargée — cliquez pour remplacer";
        } catch (e) {
          toast(e.message);
          $(".dz-text", dz).textContent = "📷 Glissez une image ou cliquez pour parcourir";
        }
      };

      dz.addEventListener("click", () => input.click());
      input.addEventListener("change", () => { if (input.files[0]) setImage(input.files[0]); });
      ["dragenter", "dragover"].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.add("dragover"); }));
      ["dragleave", "drop"].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.remove("dragover"); }));
      dz.addEventListener("drop", (e) => {
        const file = e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) setImage(file);
      });
    });

    // wire up gallery (multi-image) fields for this editor instance
    schema.fields.filter((f) => f.type === "gallery").forEach((f) => {
      const wrap = $(`[data-galleryfield="${f.key}"]`, $("#editorFields"));
      const dz = $("[data-gallery-drop]", wrap);
      const input = $("input[type=file]", dz);
      const dzText = $(".dz-text", dz);
      const thumbs = $(".gallery-thumbs", wrap);

      if (!editorState.item[f.key] || !editorState.item[f.key].length) {
        editorState.item[f.key] = editorState.item.image ? [editorState.item.image] : [];
      }

      function renderThumbs() {
        const imgs = editorState.item[f.key] || [];
        thumbs.innerHTML = imgs.map((url, i) => `
          <div class="hero-thumb" style="background-image:url('${esc(url)}')">
            <button type="button" data-remove-gallery="${i}">×</button>
          </div>`).join("");
        $all("[data-remove-gallery]", thumbs).forEach((b) => b.addEventListener("click", () => {
          imgs.splice(parseInt(b.dataset.removeGallery, 10), 1);
          renderThumbs();
        }));
      }
      renderThumbs();

      const addFiles = async (files) => {
        for (const file of files) {
          try {
            dzText.textContent = "Envoi en cours...";
            const url = await uploadImage(file);
            (editorState.item[f.key] = editorState.item[f.key] || []).push(url);
            renderThumbs();
          } catch (e) {
            toast(e.message);
          }
        }
        dzText.textContent = "📷 Glissez une ou plusieurs images ou cliquez pour parcourir";
      };

      dz.addEventListener("click", () => input.click());
      input.addEventListener("change", () => {
        if (input.files.length) addFiles(Array.from(input.files));
        input.value = "";
      });
      ["dragenter", "dragover"].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.add("dragover"); }));
      ["dragleave", "drop"].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.remove("dragover"); }));
      dz.addEventListener("drop", (e) => {
        const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith("image/"));
        if (files.length) addFiles(files);
      });
    });

    openModal("editorModal");
  }

  $("#editorSaveBtn").addEventListener("click", async () => {
    const { section, item } = editorState;
    const schema = ENTITY_SCHEMAS[section];
    schema.fields.forEach((f) => {
      if (f.type === "image" || f.type === "gallery") return; // already set live
      const el = $(`[data-field="${f.key}"]`, $("#editorFields"));
      if (f.type === "tags") item[f.key] = el.value.split(",").map((s) => s.trim()).filter(Boolean);
      else item[f.key] = el.value;
    });
    if (schema.fields.some((f) => f.type === "gallery")) {
      item.image = (item.images && item.images[0]) || "";
    }

    const list = [...(state.data[section] || [])];
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) list[idx] = item; else list.push(item);

    try {
      await saveSection(section, list);
      state.data[section] = list;
      closeModal("editorModal");
      toast("Enregistré.");
      renderAll();
      renderOwnerPanel();
    } catch (e) { toast(e.message); }
  });

  async function deleteEntity(section, id) {
    const list = (state.data[section] || []).filter((x) => x.id !== id);
    try {
      await saveSection(section, list);
      state.data[section] = list;
      toast("Supprimé.");
      renderAll();
      renderOwnerPanel();
    } catch (e) { toast(e.message); }
  }

  function renderAdminList(section, containerId) {
    const schema = ENTITY_SCHEMAS[section];
    const items = state.data[section] || [];
    $(containerId).innerHTML = items.map((i) => `
      <div class="admin-row">
        ${i.image ? `<img src="${esc(i.image)}">` : `<div style="width:52px;height:52px;border-radius:8px;background:var(--panel-2);"></div>`}
        <div class="grow">
          <b>${esc(schema.rowTitle(i))}</b>
          <span>${esc(schema.rowSub(i))}</span>
        </div>
        <div class="actions">
          <button class="small-btn" data-edit="${esc(i.id)}">Modifier</button>
          <button class="small-btn danger" data-del="${esc(i.id)}">Supprimer</button>
        </div>
      </div>`).join("") || `<p class="section-sub">Rien ici pour le moment.</p>`;

    $all("[data-edit]", $(containerId)).forEach((b) => b.addEventListener("click", () =>
      openEditor(section, items.find((i) => i.id === b.dataset.edit))));
    $all("[data-del]", $(containerId)).forEach((b) => b.addEventListener("click", () => {
      if (confirm("Supprimer cet élément ?")) deleteEntity(section, b.dataset.del);
    }));
  }

  $("#addStoreItemBtn").addEventListener("click", () => openEditor("store", null));
  $("#addProjectBtn").addEventListener("click", () => openEditor("projects", null));
  $("#addAnnouncementBtn").addEventListener("click", () => openEditor("announcements", null));
  $("#addVipBtn").addEventListener("click", () => openEditor("vip", null));

  function renderOwnerReviewsAdmin() {
    const items = state.data.reviews || [];
    $("#reviewsAdminList").innerHTML = items.map((r) => `
      <div class="admin-row">
        <div style="width:52px;height:52px;border-radius:8px;background:var(--panel-2);display:flex;align-items:center;justify-content:center;font-weight:800;color:var(--cyan);">${esc((r.name || "?")[0].toUpperCase())}</div>
        <div class="grow">
          <b>${esc(r.name)} — ${"★".repeat(r.rating)}</b>
          <span>${esc(r.text)}</span>
        </div>
        <div class="actions"><button class="small-btn danger" data-del-review="${esc(r.id)}">Supprimer</button></div>
      </div>`).join("") || `<p class="section-sub">Aucun avis pour le moment.</p>`;

    $all("[data-del-review]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Supprimer cet avis ?")) return;
      try {
        await api(`reviews?id=${encodeURIComponent(b.dataset.delReview)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${state.ownerToken}` },
        });
        toast("Avis supprimé.");
        await refreshData();
        renderOwnerPanel();
      } catch (e) { toast(e.message); }
    }));
  }

  function renderOwnerPanel() {
    if (!state.data) return;
    renderHeroThumbs();
    renderAdminList("store", "#storeAdminList");
    renderAdminList("projects", "#projectsAdminList");
    renderAdminList("announcements", "#announcementsAdminList");
    renderAdminList("vip", "#vipAdminList");
    renderOwnerReviewsAdmin();
  }

  // ---------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------
  function renderAll() {
    renderHero();
    renderTicker();
    renderStore();
    renderProjects();
    renderReviews();
    renderVip();
  }

  async function refreshData() {
    state.data = await api("data");
    renderAll();
  }

  async function init() {
    $("#year").textContent = new Date().getFullYear();
    renderContactActions();
    wireReviewModal();
    try {
      await refreshData();
    } catch (e) {
      toast("Impossible de charger le contenu du site.");
    }
    handleVipRedirect();
    if (!$(".view.active") || $(".view.active").id === "view-owner") showView("home");
  }

  init();
})();
