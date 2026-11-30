// Единый классический скрипт (без type="module") — гарантированно работает
// как через http://, так и при прямом открытии HTML через file:///

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Navigation (Mobile Menu + Desktop Services Dropdown)
     ------------------------------------------------------------------------ */
  function initNavigation() {
    const header = document.querySelector(".site-header");
    const menuBtn = header?.querySelector(".menu-button");
    const menu = document.getElementById("site-menu");
    const dropdown = header?.querySelector(".nav-dropdown");
    const dropdownTrigger = header?.querySelector(".dropdown-trigger");
    const submenu = document.getElementById("services-menu");

    if (!header || !menuBtn || !menu || !dropdown || !dropdownTrigger || !submenu) return;

    const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

    const closeMobileMenu = () => {
      menu.classList.remove("is-open");
      menuBtn.setAttribute("aria-expanded", "false");
    };

    const syncSubmenuForViewport = () => {
      if (isDesktop()) {
        closeMobileMenu();
        submenu.hidden = false;
        dropdown.classList.remove("is-open");
        dropdownTrigger.setAttribute("aria-expanded", "false");
      } else {
        submenu.hidden = true;
        dropdown.classList.remove("is-open");
        dropdownTrigger.setAttribute("aria-expanded", "false");
      }
    };

    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains("is-open");
      menu.classList.toggle("is-open", willOpen);
      menuBtn.setAttribute("aria-expanded", String(willOpen));
    });

    dropdownTrigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isDesktop()) {
        const willOpen = !dropdown.classList.contains("is-open");
        dropdown.classList.toggle("is-open", willOpen);
        dropdownTrigger.setAttribute("aria-expanded", String(willOpen));
      } else {
        const willOpen = submenu.hidden;
        submenu.hidden = !willOpen;
        dropdownTrigger.setAttribute("aria-expanded", String(willOpen));
      }
    });

    // Close menus when clicking outside or pressing Escape
    document.addEventListener("click", (e) => {
      if (!header.contains(e.target)) {
        closeMobileMenu();
        dropdown.classList.remove("is-open");
        dropdownTrigger.setAttribute("aria-expanded", "false");
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeMobileMenu();
        dropdown.classList.remove("is-open");
        dropdownTrigger.setAttribute("aria-expanded", "false");
      }
    });

    menu.addEventListener("click", (e) => {
      if (e.target.closest("a")) {
        closeMobileMenu();
        dropdown.classList.remove("is-open");
        dropdownTrigger.setAttribute("aria-expanded", "false");
      }
    });

    syncSubmenuForViewport();
    window.addEventListener("resize", syncSubmenuForViewport);
  }

  /* ------------------------------------------------------------------------
     2. Gallery Slider in "01 · О предприятии" (Scroll-snap + Buttons + Thumbs)
     ------------------------------------------------------------------------ */
  function initGallerySliders() {
    const sliders = document.querySelectorAll("[data-gallery-slider]");
    sliders.forEach((slider) => {
      const track = slider.querySelector(".gallery-track");
      const slides = [...slider.querySelectorAll(".gallery-slide")];
      const thumbs = [...slider.querySelectorAll(".gallery-thumb")];
      const prevBtn = slider.querySelector("[data-slider-prev]");
      const nextBtn = slider.querySelector("[data-slider-next]");
      const counter = slider.querySelector("[data-slider-counter]");
      const caption = slider.querySelector("[data-slider-caption]");
      const zoomBtn = slider.querySelector("[data-slider-zoom]");

      if (!track || !slides.length) return;

      let currentIndex = 0;

      const updateUI = (index) => {
        currentIndex = Math.max(0, Math.min(index, slides.length - 1));
        if (counter) {
          const num = String(currentIndex + 1).padStart(2, "0");
          const total = String(slides.length).padStart(2, "0");
          counter.textContent = `${num} / ${total}`;
        }
        if (caption) {
          caption.textContent = slides[currentIndex].dataset.caption || "";
        }
        thumbs.forEach((t, idx) => {
          t.setAttribute("aria-current", idx === currentIndex ? "true" : "false");
        });
      };

      const goTo = (index) => {
        const target = (index + slides.length) % slides.length;
        const slideWidth = track.clientWidth;
        track.scrollTo({ left: target * slideWidth, behavior: "smooth" });
        updateUI(target);
      };

      if (prevBtn) prevBtn.addEventListener("click", () => goTo(currentIndex - 1));
      if (nextBtn) nextBtn.addEventListener("click", () => goTo(currentIndex + 1));

      thumbs.forEach((thumb, idx) => {
        thumb.addEventListener("click", () => goTo(idx));
      });

      let scrollTimer;
      track.addEventListener("scroll", () => {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          if (!track.clientWidth) return;
          const idx = Math.round(track.scrollLeft / track.clientWidth);
          updateUI(idx);
        }, 60);
      });

      if (zoomBtn) {
        zoomBtn.addEventListener("click", () => {
          const pages = slides.map((s) => ({
            src: s.querySelector("img")?.getAttribute("src") || "",
            alt: s.querySelector("img")?.getAttribute("alt") || "",
            caption: s.dataset.caption || ""
          }));
          openMediaViewer({
            meta: "Фотогалерея объектов ЗАО «СМХЗ»",
            title: pages[currentIndex].caption || "Фотография объекта",
            pages,
            startIndex: currentIndex,
            text: ""
          });
        });
      }

      updateUI(0);
    });
  }

  /* ------------------------------------------------------------------------
     3. Filter Bars (#services-filter, #projects-filter, #reviews-filter)
     ------------------------------------------------------------------------ */
  function initFilterGroup(barId, gridId, itemSelector, dataAttr) {
    const bar = document.getElementById(barId);
    const grid = document.getElementById(gridId);
    if (!bar || !grid) return;

    bar.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-filter-value]");
      if (!btn) return;
      const value = btn.dataset.filterValue;

      bar.querySelectorAll("button[data-filter-value]").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip === btn));
      });

      grid.querySelectorAll(itemSelector).forEach((card) => {
        const cardVal = card.getAttribute(dataAttr) || "";
        const match = value === "all" || cardVal.split(",").includes(value);
        card.hidden = !match;
      });
    });
  }

  /* ------------------------------------------------------------------------
     4. Native <dialog> Modals (Service Details + Document/Review/Photo Viewer)
     ------------------------------------------------------------------------ */
  function initDialogLightDismiss() {
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
        pressedOutside = false;
      });
    });
  }

  let viewerState = { pages: [], index: 0, text: "" };

  function renderViewerPage() {
    const modal = document.getElementById("media-modal");
    if (!modal) return;
    const imgEl = modal.querySelector("[data-viewer-img]");
    const pagerEl = modal.querySelector("[data-viewer-pager]");
    const pageLabel = modal.querySelector("[data-viewer-page-label]");
    const prevBtn = modal.querySelector("[data-viewer-prev]");
    const nextBtn = modal.querySelector("[data-viewer-next]");
    const fullLink = modal.querySelector("[data-viewer-open-raw]");
    const textEl = modal.querySelector("[data-viewer-text]");

    const current = viewerState.pages[viewerState.index];
    if (imgEl && current) {
      imgEl.src = current.src;
      imgEl.alt = current.alt || current.caption || "";
    }
    if (fullLink && current) {
      fullLink.href = current.src;
    }
    if (pagerEl) {
      pagerEl.hidden = viewerState.pages.length <= 1;
    }
    if (pageLabel) {
      pageLabel.textContent = `Страница ${viewerState.index + 1} из ${viewerState.pages.length}`;
    }
    if (prevBtn) prevBtn.disabled = viewerState.pages.length <= 1;
    if (nextBtn) nextBtn.disabled = viewerState.pages.length <= 1;

    if (textEl) {
      textEl.hidden = !viewerState.text;
      textEl.textContent = viewerState.text || "";
    }
  }

  function openMediaViewer({ meta, title, pages, startIndex = 0, text = "" }) {
    const modal = document.getElementById("media-modal");
    if (!modal) return;
    document.getElementById("media-modal-meta").textContent = meta || "";
    document.getElementById("media-modal-title").textContent = title || "";
    viewerState = { pages, index: startIndex, text };
    renderViewerPage();
    modal.showModal();
  }

  function initModals() {
    const serviceModal = document.getElementById("service-modal");
    const mediaModal = document.getElementById("media-modal");

    if (mediaModal) {
      mediaModal.querySelector("[data-viewer-prev]")?.addEventListener("click", () => {
        viewerState.index = (viewerState.index - 1 + viewerState.pages.length) % viewerState.pages.length;
        renderViewerPage();
      });
      mediaModal.querySelector("[data-viewer-next]")?.addEventListener("click", () => {
        viewerState.index = (viewerState.index + 1) % viewerState.pages.length;
        renderViewerPage();
      });
    }

    document.addEventListener("click", (e) => {
      // Close modal button
      if (e.target.closest("[data-close-dialog]")) {
        e.target.closest("dialog")?.close();
        return;
      }

      // Open Service details from data embedded in hidden <template> inside each card
      const svcBtn = e.target.closest("[data-open-service]");
      if (svcBtn && serviceModal) {
        const id = svcBtn.dataset.openService;
        const tpl = document.getElementById(`tpl-service-${id}`);
        if (!tpl) return;
        const clone = tpl.content.cloneNode(true);
        document.getElementById("service-modal-meta").textContent = svcBtn.dataset.serviceMeta || "";
        document.getElementById("service-modal-title").textContent = svcBtn.dataset.serviceTitle || "";
        const body = document.getElementById("service-modal-body");
        body.innerHTML = "";
        body.append(clone);

        const fullLink = document.getElementById("service-modal-full");
        if (fullLink) fullLink.href = `services.html#${id}`;

        const quoteBtn = document.getElementById("service-modal-quote");
        if (quoteBtn) {
          quoteBtn.onclick = () => {
            serviceModal.close();
            const select = document.getElementById("quote-service");
            if (select) select.value = svcBtn.dataset.serviceTitle || "";
            document.getElementById("quote-form")?.scrollIntoView({ behavior: "smooth" });
            document.getElementById("quote-name")?.focus();
          };
        }
        serviceModal.showModal();
        return;
      }

      // Open Document or Review scan modal
      const docTrigger = e.target.closest("[data-open-scan]");
      if (docTrigger) {
        const pagesRaw = (docTrigger.dataset.pages || "").split("|").filter(Boolean);
        const pages = pagesRaw.map((src, i) => ({
          src,
          alt: `${docTrigger.dataset.title || "Документ"} — стр. ${i + 1}`
        }));
        const tplId = docTrigger.dataset.textTemplate;
        const text = tplId ? document.getElementById(tplId)?.textContent?.trim() || "" : "";
        openMediaViewer({
          meta: docTrigger.dataset.meta || "",
          title: docTrigger.dataset.title || "",
          pages,
          startIndex: Number(docTrigger.dataset.startIndex || 0),
          text
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     5. Accessible Quote Form + PHP / Local Mailto Fallback
     ------------------------------------------------------------------------ */
  function initQuoteForm() {
    const form = document.querySelector("form[data-accessible-form]");
    if (!form) return;

    const params = new URLSearchParams(window.location.search);
    const preselected = params.get("service");
    const select = document.getElementById("quote-service");
    if (select && preselected) {
      select.value = preselected;
    }

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.classList.add("visually-hidden");
    document.body.append(announcer);

    let announceTimer;
    let announcedField;
    const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
    const dirtyState = new WeakMap();
    const flagged = new WeakSet();
    const announced = new WeakSet();

    const linkError = (el, shown) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const syncAria = (el, announce = false) => {
      if (!el.matches?.("input, select, textarea")) return;
      if (el.type === "hidden" || el.getAttribute("aria-hidden") === "true") return;
      const invalid = supportsUserInvalid
        ? el.matches(":user-invalid")
        : el.classList.contains("user-invalid-fallback");
      if (invalid) {
        if (announce && !announced.has(el)) {
          const errNode = document.getElementById(el.dataset.error);
          if (errNode) {
            clearTimeout(announceTimer);
            announcedField = el;
            announceTimer = setTimeout(() => {
              announcer.textContent = errNode.textContent.trim();
            }, 500);
          }
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          clearTimeout(announceTimer);
          announcer.textContent = "";
        }
      }
    };

    const updateFallback = (input) => {
      if (supportsUserInvalid || !input.checkValidity) return;
      const valid = input.validity.valid;
      input.classList.toggle("user-invalid-fallback", !valid);
      input.classList.toggle("user-valid-fallback", valid);
    };

    form.querySelectorAll("input, select, textarea").forEach((el) => syncAria(el));

    form.addEventListener(
      "blur",
      (e) => {
        if (!supportsUserInvalid) {
          const st = dirtyState.get(e.target) || { i: false, b: false };
          st.b = true;
          dirtyState.set(e.target, st);
          if (st.i) updateFallback(e.target);
        }
        syncAria(e.target, true);
      },
      true
    );

    form.addEventListener("input", (e) => {
      if (!supportsUserInvalid) {
        const st = dirtyState.get(e.target) || { i: false, b: false };
        st.i = true;
        dirtyState.set(e.target, st);
        if (st.b) updateFallback(e.target);
      }
      if (e.target.hasAttribute("aria-invalid")) syncAria(e.target);
    });

    form.addEventListener(
      "change",
      (e) => {
        if (!supportsUserInvalid) {
          dirtyState.set(e.target, { i: true, b: true });
          updateFallback(e.target);
        }
        syncAria(e.target, true);
      },
      true
    );

    form.addEventListener(
      "invalid",
      (e) => {
        if (!supportsUserInvalid) {
          dirtyState.set(e.target, { i: true, b: true });
          updateFallback(e.target);
        }
        announced.add(e.target);
        syncAria(e.target);
      },
      true
    );

    const captchaModal = document.getElementById("captcha-modal");
    const captchaForm = document.getElementById("captcha-form");
    const captchaSvgBox = captchaModal?.querySelector("[data-captcha-svg]");
    const captchaRefreshBtn = captchaModal?.querySelector("[data-captcha-refresh]");
    const captchaAnswerInput = document.getElementById("captcha-answer");
    const captchaErrorBox = document.getElementById("captcha-error");
    const captchaSubmitBtn = captchaModal?.querySelector("[data-captcha-submit]");
    const statusBox = form.querySelector(".form-status");
    const submitBtn = form.querySelector('button[type="submit"]');

    let currentCaptchaToken = "";

    const setCaptchaError = (msg) => {
      if (!captchaErrorBox) return;
      if (msg) {
        captchaErrorBox.textContent = msg;
        captchaErrorBox.hidden = false;
      } else {
        captchaErrorBox.textContent = "";
        captchaErrorBox.hidden = true;
      }
    };

    const loadCaptcha = async () => {
      if (!captchaSvgBox) return false;
      currentCaptchaToken = "";
      setCaptchaError("");
      if (captchaRefreshBtn) captchaRefreshBtn.disabled = true;
      captchaSvgBox.innerHTML =
        '<span class="mono" style="font-size: var(--text-xs); color: var(--ink-muted);">Загрузка примера...</span>';
      try {
        const resp = await fetch(`api/captcha.php?t=${Date.now()}`, { cache: "no-store" });
        const json = await resp.json();
        if (resp.ok && json && json.ok && json.token && json.svg) {
          currentCaptchaToken = String(json.token);
          captchaSvgBox.innerHTML = String(json.svg);
          return true;
        }
        setCaptchaError((json && json.error) || "Не удалось загрузить проверку безопасности.");
        return false;
      } catch {
        setCaptchaError("Не удалось загрузить картинку проверки с сервера.");
        return false;
      } finally {
        if (captchaRefreshBtn) captchaRefreshBtn.disabled = false;
      }
    };

    const submitQuoteRequest = async (captchaToken = "", captchaAnswer = "") => {
      form.dataset.submitState = "sending";
      const data = new FormData(form);
      if (captchaToken) data.set("captcha_token", captchaToken);
      if (captchaAnswer !== "") data.set("captcha_answer", captchaAnswer);

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Отправка...";
      }

      let delivered = false;
      let errorMsg = "";
      let json = null;

      if (window.location.protocol === "file:") {
        errorMsg = "Для отправки писем откройте сайт на сервере с поддержкой PHP (например, php -S 127.0.0.1:4175).";
      } else {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 14000);
          const resp = await fetch("api/send-quote.php", {
            method: "POST",
            body: data,
            signal: ctrl.signal
          });
          clearTimeout(timer);

          const rawText = await resp.text();
          try {
            json = JSON.parse(rawText);
          } catch {
            // Non-JSON response (for example, static Python server returning HTML 501)
          }

          if (resp.ok && json && json.ok) {
            delivered = true;
          } else if (json && json.error) {
            errorMsg = json.error;
          } else {
            errorMsg = `Сервер вернул код ${resp.status}. Запустите сайт через PHP-сервер.`;
          }
        } catch (err) {
          errorMsg =
            err && err.name === "AbortError"
              ? "Превышено время ожидания ответа почтового сервера."
              : "Не удалось связаться с обработчиком отправки.";
        }
      }

      if (json && json.captcha_error && captchaModal?.open) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Отправить запрос на расчёт";
        }
        form.dataset.submitState = "captcha_error";
        setCaptchaError(errorMsg);
        if (json.captcha_expired) {
          await loadCaptcha();
        }
        if (captchaAnswerInput) {
          captchaAnswerInput.value = "";
          captchaAnswerInput.focus();
        }
        return false;
      }

      if (captchaModal?.open) {
        captchaModal.close();
      }

      if (!statusBox) return delivered;

      if (delivered) {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Заявка отправлена";
        }
        form.dataset.submitState = "delivered";
        statusBox.classList.remove("form-status--error");
        statusBox.hidden = false;
        statusBox.innerHTML =
          `<strong>Заявка успешно отправлена.</strong> ` +
          `Технический отдел ЗАО «СтройМонтажХимЗащита» рассмотрит обращение и свяжется с вами по указанным контактам.`;
        announcer.textContent = "Заявка успешно отправлена.";
      } else {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Отправить запрос на расчёт";
        }
        form.dataset.submitState = "error";
        statusBox.classList.add("form-status--error");
        statusBox.hidden = false;
        statusBox.textContent = `Ошибка отправки: ${errorMsg}`;
        announcer.textContent = `Ошибка отправки: ${errorMsg}`;
      }
      return delivered;
    };

    if (captchaRefreshBtn) {
      captchaRefreshBtn.addEventListener("click", async () => {
        await loadCaptcha();
        if (captchaAnswerInput) {
          captchaAnswerInput.value = "";
          captchaAnswerInput.focus();
        }
      });
    }

    if (captchaForm) {
      captchaForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const answer = (captchaAnswerInput?.value || "").trim();
        if (!currentCaptchaToken) {
          setCaptchaError("Дождитесь загрузки примера или нажмите «Обновить».");
          return;
        }
        if (!answer) {
          setCaptchaError("Введите число — ответ на пример с картинки.");
          captchaAnswerInput?.focus();
          return;
        }

        setCaptchaError("");
        if (captchaSubmitBtn) {
          captchaSubmitBtn.disabled = true;
          captchaSubmitBtn.textContent = "Проверка...";
        }

        try {
          await submitQuoteRequest(currentCaptchaToken, answer);
        } finally {
          if (captchaSubmitBtn) {
            captchaSubmitBtn.disabled = false;
            captchaSubmitBtn.textContent = "Подтвердить и отправить";
          }
        }
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      form.dataset.submitState = "entered";
      const hp = form.querySelector('input[name="website"]');
      if (hp && hp.value.trim() !== "") {
        form.dataset.submitState = "honeypot";
        return;
      }

      if (!form.checkValidity()) {
        form.dataset.submitState = "invalid";
        form.querySelector(":invalid")?.focus();
        return;
      }

      if (window.location.protocol === "file:" || !captchaModal) {
        await submitQuoteRequest();
        return;
      }

      if (statusBox) {
        statusBox.hidden = true;
      }
      if (captchaAnswerInput) {
        captchaAnswerInput.value = "";
      }
      setCaptchaError("");
      captchaModal.showModal();
      const loaded = await loadCaptcha();
      if (loaded) {
        captchaAnswerInput?.focus();
      }
    });
  }

  /* ------------------------------------------------------------------------
     6. Copy buttons for addresses / email
     ------------------------------------------------------------------------ */
  function initCopyButtons() {
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-copy]");
      if (!btn) return;
      try {
        await navigator.clipboard.writeText(btn.dataset.copy || "");
        const prev = btn.textContent;
        btn.textContent = "Скопировано";
        setTimeout(() => {
          btn.textContent = prev;
        }, 1600);
      } catch {
        // Ignore if clipboard blocked
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initNavigation();
    initGallerySliders();
    initFilterGroup("services-filter", "services-grid", ".service-card", "data-category");
    initFilterGroup("projects-filter", "projects-grid", ".project-card", "data-sector");
    initFilterGroup("reviews-filter", "reviews-grid", ".review-card", "data-year-group");
    initDialogLightDismiss();
    initModals();
    initQuoteForm();
    initCopyButtons();
  });
})();
