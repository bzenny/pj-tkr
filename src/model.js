/**
 * PJ-TKR — Core Data Model (M-model)
 * Zero-dependency ES module for boards, cards, L0-L3 milestones, filtering, and portfolio stats.
 */

export const SCHEMA_VERSION = "pj-tkr/v1";
export const PRIORITIES = ["high", "medium", "low"];
export const MILESTONES = ["L0", "L1", "L2", "L3"];

export const MILESTONE_LABELS = {
  L0: "L0 · Bootstrap",
  L1: "L1 · Core Slice",
  L2: "L2 · Alpha",
  L3: "L3 · Launched",
};

export function slugify(text, fallback = "item") {
  const s = String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || fallback;
}

export function uniqueId(prefix, existingIds = new Set()) {
  let base = slugify(prefix, "item");
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function clampProgress(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function normalizePriority(value) {
  const p = String(value || "medium").toLowerCase().trim();
  return PRIORITIES.includes(p) ? p : "medium";
}

export function normalizeMilestone(value) {
  const m = String(value || "L0").toUpperCase().trim();
  return MILESTONES.includes(m) ? m : "L0";
}

export function normalizeCard(raw, existingIds = new Set()) {
  const title = String(raw?.title ?? raw?.content ?? "").trim() || "Untitled Project";
  const id = raw?.id && String(raw.id).trim() ? String(raw.id).trim() : uniqueId(title, existingIds);
  existingIds.add(id);
  return {
    id,
    title,
    priority: normalizePriority(raw?.priority),
    progress: clampProgress(raw?.progress ?? 0),
    milestone: normalizeMilestone(raw?.milestone),
    dueDate: raw?.dueDate ? String(raw.dueDate).trim().slice(0, 10) : "",
    venture: raw?.venture ? String(raw.venture).trim() : "",
    nextStep: raw?.nextStep ? String(raw.nextStep).trim() : "",
    source: raw?.source ? String(raw.source).trim() : "manual",
    path: raw?.path ? String(raw.path).trim() : "",
  };
}

export function normalizeBoard(raw, existingBoardIds = new Set(), existingCardIds = new Set()) {
  const title = String(raw?.title ?? "").trim() || "Untitled Board";
  const id = raw?.id && String(raw.id).trim() ? String(raw.id).trim() : uniqueId(title, existingBoardIds);
  existingBoardIds.add(id);
  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  return {
    id,
    title,
    items: rawItems.map((item) => normalizeCard(item, existingCardIds)),
  };
}

export function normalizeState(raw) {
  const boardIds = new Set();
  const cardIds = new Set();
  let boards = [];

  if (Array.isArray(raw?.boards)) {
    boards = raw.boards.map((b) => normalizeBoard(b, boardIds, cardIds));
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    // Support legacy 2024 map shape: { novels: { title, items: [...] }, ... }
    boards = Object.entries(raw)
      .filter(([, val]) => val && typeof val === "object" && Array.isArray(val.items))
      .map(([id, val]) => normalizeBoard({ id, title: val.title || id, items: val.items }, boardIds, cardIds));
  }

  return {
    schema: SCHEMA_VERSION,
    updatedAt: raw?.updatedAt || new Date().toISOString(),
    boards,
  };
}

export function createDefaultState() {
  return normalizeState({
    schema: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    boards: [
      {
        id: "active",
        title: "Active",
        items: [
          {
            id: "pj-tkr",
            title: "PJ-TKR — Project Tracker",
            priority: "high",
            progress: 75,
            milestone: "L2",
            dueDate: "",
            venture: "half-gallon-tech",
            nextStep: "Review L2 Alpha and tag v0.1.0 on GitHub",
          },
        ],
      },
      {
        id: "ready",
        title: "Ready",
        items: [
          {
            id: "underland",
            title: "On the Glory of Underland",
            priority: "medium",
            progress: 85,
            milestone: "L2",
            dueDate: "",
            venture: "writing",
            nextStep: "Awaiting editor notes on Draft 8.x",
          },
        ],
      },
      {
        id: "ideas",
        title: "Ideas & Parked",
        items: [
          {
            id: "hellaprompter",
            title: "HellaPrompter — Prompt Workbench",
            priority: "low",
            progress: 10,
            milestone: "L0",
            dueDate: "",
            venture: "half-gallon-tech",
            nextStep: "Spike interactive prompt runner in Colab / AI Studio",
          },
        ],
      },
      {
        id: "launched",
        title: "Launched",
        items: [],
      },
    ],
  });
}

function collectIds(state) {
  const boardIds = new Set();
  const cardIds = new Set();
  for (const b of state.boards) {
    boardIds.add(b.id);
    for (const c of b.items) cardIds.add(c.id);
  }
  return { boardIds, cardIds };
}

export function addBoard(state, title, customId = "") {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("Board title is required.");
  const { boardIds } = collectIds(state);
  const id = customId ? uniqueId(customId, boardIds) : uniqueId(cleanTitle, boardIds);
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    boards: [...state.boards, { id, title: cleanTitle, items: [] }],
  };
}

export function renameBoard(state, boardId, newTitle) {
  const cleanTitle = String(newTitle || "").trim();
  if (!cleanTitle) throw new Error("Board title is required.");
  const exists = state.boards.some((b) => b.id === boardId);
  if (!exists) throw new Error(`Board not found: ${boardId}`);
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    boards: state.boards.map((b) => (b.id === boardId ? { ...b, title: cleanTitle } : b)),
  };
}

export function deleteBoard(state, boardId) {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    boards: state.boards.filter((b) => b.id !== boardId),
  };
}

export function addCard(state, boardId, cardInput) {
  const board = state.boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Board not found: ${boardId}`);
  const { cardIds } = collectIds(state);
  const card = normalizeCard(cardInput, cardIds);
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    boards: state.boards.map((b) =>
      b.id === boardId ? { ...b, items: [...b.items, card] } : b
    ),
  };
}

export function updateCard(state, boardId, cardId, patch) {
  let found = false;
  const boards = state.boards.map((b) => {
    if (b.id !== boardId) return b;
    return {
      ...b,
      items: b.items.map((item) => {
        if (item.id !== cardId) return item;
        found = true;
        return normalizeCard({ ...item, ...patch, id: item.id }, new Set());
      }),
    };
  });
  if (!found) throw new Error(`Card not found: ${cardId} in board ${boardId}`);
  return { ...state, updatedAt: new Date().toISOString(), boards };
}

export function deleteCard(state, boardId, cardId) {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    boards: state.boards.map((b) =>
      b.id === boardId ? { ...b, items: b.items.filter((c) => c.id !== cardId) } : b
    ),
  };
}

export function findCard(state, cardId) {
  for (const board of state.boards) {
    const idx = board.items.findIndex((c) => c.id === cardId);
    if (idx !== -1) return { boardId: board.id, index: idx, card: board.items[idx] };
  }
  return null;
}

export function moveCard(state, cardId, targetBoardId, targetIndex = null) {
  const located = findCard(state, cardId);
  if (!located) throw new Error(`Card not found: ${cardId}`);
  if (!state.boards.some((b) => b.id === targetBoardId)) {
    throw new Error(`Target board not found: ${targetBoardId}`);
  }
  const boards = state.boards.map((b) => {
    let items = b.items.filter((c) => c.id !== cardId);
    if (b.id === targetBoardId) {
      const idx =
        typeof targetIndex === "number" && targetIndex >= 0 && targetIndex <= items.length
          ? targetIndex
          : items.length;
      items = [...items.slice(0, idx), located.card, ...items.slice(idx)];
    }
    return { ...b, items };
  });
  return { ...state, updatedAt: new Date().toISOString(), boards };
}

export function filterState(state, filters = {}) {
  const q = String(filters.query || "").toLowerCase().trim();
  const priority = String(filters.priority || "").toLowerCase().trim();
  const milestone = String(filters.milestone || "").toUpperCase().trim();
  const venture = String(filters.venture || "").toLowerCase().trim();

  let matchedCards = 0;
  const boards = state.boards.map((board) => {
    const items = board.items.filter((card) => {
      if (priority && card.priority !== priority) return false;
      if (milestone && card.milestone !== milestone) return false;
      if (venture && card.venture.toLowerCase() !== venture) return false;
      if (q) {
        const hay = `${card.title} ${card.id} ${card.venture} ${card.nextStep} ${card.path}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    matchedCards += items.length;
    return { ...board, items };
  });

  return { boards, matchedCards };
}

export function computeStats(state) {
  let totalCards = 0;
  let progressSum = 0;
  let launchedCount = 0;
  let highPriorityCount = 0;
  const byMilestone = { L0: 0, L1: 0, L2: 0, L3: 0 };
  const byPriority = { high: 0, medium: 0, low: 0 };
  const ventureSet = new Set();

  for (const board of state.boards) {
    for (const card of board.items) {
      totalCards += 1;
      progressSum += card.progress;
      byMilestone[card.milestone] = (byMilestone[card.milestone] || 0) + 1;
      byPriority[card.priority] = (byPriority[card.priority] || 0) + 1;
      if (card.milestone === "L3") launchedCount += 1;
      if (card.priority === "high") highPriorityCount += 1;
      if (card.venture) ventureSet.add(card.venture);
    }
  }

  return {
    totalBoards: state.boards.length,
    totalCards,
    avgProgress: totalCards ? Math.round(progressSum / totalCards) : 0,
    launchedCount,
    highPriorityCount,
    byMilestone,
    byPriority,
    ventures: Array.from(ventureSet).sort((a, b) => a.localeCompare(b)),
  };
}
