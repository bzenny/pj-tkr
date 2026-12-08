/**
 * PJ-TKR — Browser UI Controller (M-ui)
 * Zero-dependency ES module wiring boards, drag-and-drop, card editing,
 * filters, theme switching, JSON/XML portability, and MasterSys registry import.
 */

import {
  addBoard,
  addCard,
  computeStats,
  deleteBoard,
  deleteCard,
  filterState,
  findCard,
  moveCard,
  renameBoard,
  updateCard,
} from "./model.js";
import {
  exportToJson,
  exportToXml,
  importFromJson,
  importFromXml,
  loadFromStorage,
  loadTheme,
  saveTheme,
  saveToStorage,
} from "./storage.js";
import { importMasterSysRegistry } from "./mastersys.js";

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createAppController(doc, storage = globalThis.localStorage, helpers = {}) {
  let state = loadFromStorage(storage);
  let theme = loadTheme(storage);
  const filters = { query: "", priority: "", milestone: "", venture: "" };
  let draggedCardId = null;

  const $ = (id) => doc.getElementById(id);

  function notify(msg) {
    const el = $("statusToast");
    if (el) el.textContent = msg;
  }

  function applyTheme(nextTheme) {
    theme = nextTheme === "light" ? "light" : "dark";
    if (doc.documentElement) {
      doc.documentElement.setAttribute("data-theme", theme);
    }
    const btn = $("btnTheme");
    if (btn) btn.textContent = theme === "dark" ? "☀" : "☾";
    saveTheme(theme, storage);
  }

  function persistAndRender(toastMsg = "") {
    saveToStorage(state, storage);
    render();
    if (toastMsg) notify(toastMsg);
  }

  function renderStatsAndVentures() {
    const stats = computeStats(state);
    if ($("statTotal")) $("statTotal").textContent = String(stats.totalCards);
    if ($("statAvg")) $("statAvg").textContent = `${stats.avgProgress}%`;
    if ($("statHigh")) $("statHigh").textContent = String(stats.highPriorityCount);
    if ($("statLaunched")) $("statLaunched").textContent = String(stats.launchedCount);

    const ventureSel = $("filterVenture");
    if (ventureSel) {
      const current = filters.venture;
      ventureSel.innerHTML =
        `<option value="">All Ventures</option>` +
        stats.ventures
          .map(
            (v) =>
              `<option value="${escapeHtml(v)}"${v === current ? " selected" : ""}>${escapeHtml(v)}</option>`
          )
          .join("");
    }
  }

  function cardMarkup(card, boardId) {
    const msClass = card.milestone === "L3" ? "pill pill-l3" : "pill pill-meta";
    const metaPills = [
      `<span class="pill pill-${escapeHtml(card.priority)}">${escapeHtml(card.priority)}</span>`,
      `<span class="${msClass}">${escapeHtml(card.milestone)}</span>`,
    ];
    if (card.venture) {
      metaPills.push(`<span class="pill pill-meta">${escapeHtml(card.venture)}</span>`);
    }
    if (card.dueDate) {
      metaPills.push(`<span class="pill pill-meta">${escapeHtml(card.dueDate)}</span>`);
    }
    const noteHtml = card.nextStep
      ? `<p class="card-note">${escapeHtml(card.nextStep)}</p>`
      : "";

    return `
      <li class="card" draggable="true" data-card-id="${escapeHtml(card.id)}" data-board-id="${escapeHtml(boardId)}">
        <div class="card-top">
          <button class="card-title" type="button" data-action="edit-card" data-card-id="${escapeHtml(card.id)}" data-board-id="${escapeHtml(boardId)}">${escapeHtml(card.title)}</button>
          <button class="btn btn-icon btn-ghost" type="button" title="Delete card" aria-label="Delete ${escapeHtml(card.title)}" data-action="delete-card" data-card-id="${escapeHtml(card.id)}" data-board-id="${escapeHtml(boardId)}">&times;</button>
        </div>
        <div class="pills">${metaPills.join("")}</div>
        ${noteHtml}
        <div class="progress-row">
          <input type="range" min="0" max="100" value="${card.progress}" aria-label="Progress for ${escapeHtml(card.title)}" data-action="progress" data-card-id="${escapeHtml(card.id)}" data-board-id="${escapeHtml(boardId)}" />
          <span class="progress-val">${card.progress}%</span>
        </div>
      </li>
    `;
  }

  function render() {
    renderStatsAndVentures();
    const container = $("boardContainer");
    if (!container) return;

    const { boards } = filterState(state, filters);
    container.innerHTML = boards
      .map((board) => {
        const listBody = board.items.length
          ? board.items.map((c) => cardMarkup(c, board.id)).join("")
          : `<li class="empty-hint">Drop cards here or click + to add</li>`;
        return `
          <article class="board" data-board-id="${escapeHtml(board.id)}">
            <div class="board-head">
              <div class="board-title-wrap">
                <h2 class="board-title" title="Click to rename" data-action="rename-board" data-board-id="${escapeHtml(board.id)}">${escapeHtml(board.title)}</h2>
                <span class="board-count">${board.items.length}</span>
              </div>
              <div class="board-actions">
                <button class="btn btn-icon" type="button" title="Add card to board" data-action="add-card" data-board-id="${escapeHtml(board.id)}">+</button>
                <button class="btn btn-icon btn-ghost" type="button" title="Delete board" data-action="delete-board" data-board-id="${escapeHtml(board.id)}">&times;</button>
              </div>
            </div>
            <ul class="card-list" data-board-id="${escapeHtml(board.id)}">
              ${listBody}
            </ul>
          </article>
        `;
      })
      .join("");
  }

  function populateBoardSelect(selectedBoardId = "") {
    const sel = $("cardBoard");
    if (!sel) return;
    sel.innerHTML = state.boards
      .map(
        (b) =>
          `<option value="${escapeHtml(b.id)}"${b.id === selectedBoardId ? " selected" : ""}>${escapeHtml(b.title)}</option>`
      )
      .join("");
  }

  function openCardModal({ boardId = "", cardId = "" } = {}) {
    const modal = $("cardModal");
    if (!modal) return;
    const defaultBoardId = boardId || state.boards[0]?.id || "";
    populateBoardSelect(defaultBoardId);

    const existing = cardId ? findCard(state, cardId) : null;
    if (existing) {
      $("cardModalTitle").textContent = "Edit Project Card";
      $("cardId").value = existing.card.id;
      $("cardOrigBoardId").value = existing.boardId;
      $("cardTitle").value = existing.card.title;
      $("cardBoard").value = existing.boardId;
      $("cardVenture").value = existing.card.venture;
      $("cardPriority").value = existing.card.priority;
      $("cardMilestone").value = existing.card.milestone;
      $("cardDueDate").value = existing.card.dueDate;
      $("cardProgress").value = String(existing.card.progress);
      $("cardProgressOut").textContent = `${existing.card.progress}%`;
      $("cardNextStep").value = existing.card.nextStep;
      $("btnDeleteCard").hidden = false;
    } else {
      $("cardModalTitle").textContent = "New Project Card";
      $("cardId").value = "";
      $("cardOrigBoardId").value = "";
      $("cardTitle").value = "";
      $("cardBoard").value = defaultBoardId;
      $("cardVenture").value = "";
      $("cardPriority").value = "medium";
      $("cardMilestone").value = "L0";
      $("cardDueDate").value = "";
      $("cardProgress").value = "0";
      $("cardProgressOut").textContent = "0%";
      $("cardNextStep").value = "";
      $("btnDeleteCard").hidden = true;
    }
    if (typeof modal.showModal === "function") modal.showModal();
  }

  function saveCardFromForm() {
    const title = $("cardTitle").value.trim();
    if (!title) return;
    const targetBoardId = $("cardBoard").value;
    const origBoardId = $("cardOrigBoardId").value;
    const existingId = $("cardId").value;
    const payload = {
      title,
      venture: $("cardVenture").value.trim(),
      priority: $("cardPriority").value,
      milestone: $("cardMilestone").value,
      dueDate: $("cardDueDate").value,
      progress: Number($("cardProgress").value),
      nextStep: $("cardNextStep").value.trim(),
    };

    if (existingId && origBoardId) {
      state = updateCard(state, origBoardId, existingId, payload);
      if (targetBoardId && targetBoardId !== origBoardId) {
        state = moveCard(state, existingId, targetBoardId);
      }
      persistAndRender(`Updated "${title}".`);
    } else {
      state = addCard(state, targetBoardId, payload);
      persistAndRender(`Added "${title}".`);
    }
  }

  function triggerDownload(filename, content, mimeType) {
    if (typeof helpers.download === "function") {
      helpers.download(filename, content, mimeType);
      return;
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleGenericImportText(text, filename = "") {
    const trimmed = String(text || "").trim();
    if (filename.toLowerCase().endsWith(".xml") || trimmed.startsWith("<")) {
      state = importFromXml(trimmed);
      persistAndRender(`Imported XML (${computeStats(state).totalCards} cards).`);
    } else {
      state = importFromJson(trimmed);
      persistAndRender(`Imported JSON (${computeStats(state).totalCards} cards).`);
    }
  }

  function handleMasterSysImportText(text, { mode = "merge", includeParked = true } = {}) {
    const res = importMasterSysRegistry(text, state, { mode, includeParked });
    state = res.state;
    persistAndRender(`Imported ${res.summary.importedCount} MasterSys containers (${res.summary.mode}).`);
    return res.summary;
  }

  function bindEvents() {
    const promptFn = helpers.prompt || ((msg, def) => globalThis.prompt?.(msg, def));
    const confirmFn = helpers.confirm || ((msg) => globalThis.confirm?.(msg));

    $("btnNewCard")?.addEventListener("click", () => {
      if (!state.boards.length) {
        state = addBoard(state, "Backlog");
      }
      openCardModal();
    });

    $("btnNewBoard")?.addEventListener("click", () => {
      const title = promptFn("New board title:", "");
      if (title && title.trim()) {
        state = addBoard(state, title.trim());
        persistAndRender(`Created board "${title.trim()}".`);
      }
    });

    $("btnTheme")?.addEventListener("click", () => {
      applyTheme(theme === "dark" ? "light" : "dark");
    });

    $("btnExportJson")?.addEventListener("click", () => {
      triggerDownload("pj-tkr-export.json", exportToJson(state), "application/json");
      notify("Exported pj-tkr-export.json.");
    });

    $("btnExportXml")?.addEventListener("click", () => {
      triggerDownload("projects.xml", exportToXml(state), "application/xml");
      notify("Exported projects.xml.");
    });

    $("btnImportFile")?.addEventListener("click", () => {
      $("fileInputGeneric")?.click();
    });

    $("fileInputGeneric")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        handleGenericImportText(await file.text(), file.name);
      } catch (err) {
        notify(`Import error: ${err.message}`);
      }
      e.target.value = "";
    });

    $("btnImportMasterSys")?.addEventListener("click", () => {
      const m = $("msModal");
      if (m && typeof m.showModal === "function") m.showModal();
    });

    $("btnCloseMsModal")?.addEventListener("click", () => $("msModal")?.close?.());
    $("btnCancelMs")?.addEventListener("click", () => $("msModal")?.close?.());
    $("btnChooseMsFile")?.addEventListener("click", () => $("fileInputMasterSys")?.click());

    $("fileInputMasterSys")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const mode = $("msMode")?.value || "merge";
        const includeParked = Boolean($("msIncludeParked")?.checked);
        handleMasterSysImportText(await file.text(), { mode, includeParked });
        $("msModal")?.close?.();
      } catch (err) {
        notify(`MasterSys import error: ${err.message}`);
      }
      e.target.value = "";
    });

    $("filterSearch")?.addEventListener("input", (e) => {
      filters.query = e.target.value;
      render();
    });
    $("filterPriority")?.addEventListener("change", (e) => {
      filters.priority = e.target.value;
      render();
    });
    $("filterMilestone")?.addEventListener("change", (e) => {
      filters.milestone = e.target.value;
      render();
    });
    $("filterVenture")?.addEventListener("change", (e) => {
      filters.venture = e.target.value;
      render();
    });
    $("btnClearFilters")?.addEventListener("click", () => {
      filters.query = "";
      filters.priority = "";
      filters.milestone = "";
      filters.venture = "";
      if ($("filterSearch")) $("filterSearch").value = "";
      if ($("filterPriority")) $("filterPriority").value = "";
      if ($("filterMilestone")) $("filterMilestone").value = "";
      if ($("filterVenture")) $("filterVenture").value = "";
      render();
    });

    $("cardProgress")?.addEventListener("input", (e) => {
      if ($("cardProgressOut")) $("cardProgressOut").textContent = `${e.target.value}%`;
    });

    $("cardForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      saveCardFromForm();
      $("cardModal")?.close?.();
    });

    $("btnCloseCardModal")?.addEventListener("click", () => $("cardModal")?.close?.());
    $("btnCancelCard")?.addEventListener("click", () => $("cardModal")?.close?.());

    $("btnDeleteCard")?.addEventListener("click", () => {
      const cid = $("cardId").value;
      const bid = $("cardOrigBoardId").value;
      if (cid && bid) {
        state = deleteCard(state, bid, cid);
        $("cardModal")?.close?.();
        persistAndRender("Card deleted.");
      }
    });

    const boardContainer = $("boardContainer");
    if (boardContainer) {
      boardContainer.addEventListener("click", (e) => {
        const target = e.target.closest?.("[data-action]");
        if (!target) return;
        const action = target.dataset.action;
        const boardId = target.dataset.boardId;
        const cardId = target.dataset.cardId;

        if (action === "add-card") {
          openCardModal({ boardId });
        } else if (action === "edit-card") {
          openCardModal({ boardId, cardId });
        } else if (action === "delete-card") {
          state = deleteCard(state, boardId, cardId);
          persistAndRender("Card deleted.");
        } else if (action === "rename-board") {
          const b = state.boards.find((x) => x.id === boardId);
          const next = promptFn("Rename board:", b?.title || "");
          if (next && next.trim()) {
            state = renameBoard(state, boardId, next.trim());
            persistAndRender(`Renamed board to "${next.trim()}".`);
          }
        } else if (action === "delete-board") {
          const b = state.boards.find((x) => x.id === boardId);
          if (!b) return;
          if (!b.items.length || confirmFn(`Delete board "${b.title}" and its ${b.items.length} card(s)?`)) {
            state = deleteBoard(state, boardId);
            persistAndRender(`Deleted board "${b.title}".`);
          }
        }
      });

      boardContainer.addEventListener("input", (e) => {
        const target = e.target;
        if (target?.dataset?.action === "progress") {
          const { boardId, cardId } = target.dataset;
          const val = Number(target.value);
          state = updateCard(state, boardId, cardId, { progress: val });
          saveToStorage(state, storage);
          const readout = target.nextElementSibling;
          if (readout) readout.textContent = `${val}%`;
          renderStatsAndVentures();
        }
      });

      boardContainer.addEventListener("dragstart", (e) => {
        const cardEl = e.target.closest?.(".card");
        if (!cardEl) return;
        draggedCardId = cardEl.dataset.cardId;
        cardEl.classList.add("dragging");
        e.dataTransfer?.setData("text/plain", draggedCardId);
      });

      boardContainer.addEventListener("dragend", (e) => {
        const cardEl = e.target.closest?.(".card");
        cardEl?.classList.remove("dragging");
        draggedCardId = null;
      });

      boardContainer.addEventListener("dragover", (e) => {
        const boardEl = e.target.closest?.(".board");
        if (!boardEl) return;
        e.preventDefault();
        boardEl.classList.add("drag-over");
      });

      boardContainer.addEventListener("dragleave", (e) => {
        const boardEl = e.target.closest?.(".board");
        if (boardEl && !boardEl.contains(e.relatedTarget)) {
          boardEl.classList.remove("drag-over");
        }
      });

      boardContainer.addEventListener("drop", (e) => {
        const boardEl = e.target.closest?.(".board");
        if (!boardEl) return;
        e.preventDefault();
        boardEl.classList.remove("drag-over");
        const cid = e.dataTransfer?.getData("text/plain") || draggedCardId;
        const targetBoardId = boardEl.dataset.boardId;
        if (cid && targetBoardId) {
          state = moveCard(state, cid, targetBoardId);
          persistAndRender("Card moved.");
        }
      });
    }
  }

  function init() {
    applyTheme(theme);
    bindEvents();
    render();
  }

  return {
    init,
    render,
    getState: () => state,
    getTheme: () => theme,
    setTheme: applyTheme,
    setFilters: (patch) => {
      Object.assign(filters, patch);
      render();
    },
    addNewBoard: (title) => {
      state = addBoard(state, title);
      persistAndRender(`Created board "${title}".`);
    },
    addNewCard: (boardId, card) => {
      state = addCard(state, boardId, card);
      persistAndRender(`Added "${card.title}".`);
    },
    editCard: (boardId, cardId, patch) => {
      state = updateCard(state, boardId, cardId, patch);
      persistAndRender("Card updated.");
    },
    moveCardTo: (cardId, targetBoardId) => {
      state = moveCard(state, cardId, targetBoardId);
      persistAndRender("Card moved.");
    },
    importGenericText: handleGenericImportText,
    importMasterSysText: handleMasterSysImportText,
  };
}

if (typeof document !== "undefined" && document.getElementById("boardContainer")) {
  const controller = createAppController(document, globalThis.localStorage);
  controller.init();
}
