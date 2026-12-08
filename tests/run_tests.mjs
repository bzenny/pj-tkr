import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  addBoard,
  addCard,
  computeStats,
  createDefaultState,
  deleteBoard,
  deleteCard,
  filterState,
  moveCard,
  renameBoard,
  updateCard,
} from "../src/model.js";
import {
  exportToJson,
  exportToXml,
  importFromJson,
  importFromXml,
  loadFromStorage,
  saveToStorage,
} from "../src/storage.js";
import { importMasterSysRegistry } from "../src/mastersys.js";
import { createAppController } from "../src/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

function createMockElement(id = "") {
  const listeners = new Map();
  return {
    id,
    value: "",
    checked: true,
    hidden: false,
    textContent: "",
    innerHTML: "",
    attributes: {},
    setAttribute(k, v) {
      this.attributes[k] = v;
    },
    getAttribute(k) {
      return this.attributes[k];
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    trigger(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    showModal() {},
    close() {},
    click() {},
  };
}

function createMockDoc() {
  const ids = [
    "boardContainer", "statTotal", "statAvg", "statHigh", "statLaunched",
    "filterSearch", "filterPriority", "filterMilestone", "filterVenture", "btnClearFilters",
    "btnNewCard", "btnNewBoard", "btnTheme", "btnExportJson", "btnExportXml",
    "btnImportFile", "fileInputGeneric", "btnImportMasterSys", "msModal", "msMode",
    "msIncludeParked", "btnCloseMsModal", "btnCancelMs", "btnChooseMsFile", "fileInputMasterSys",
    "cardModal", "cardForm", "cardModalTitle", "cardId", "cardOrigBoardId", "cardTitle",
    "cardBoard", "cardVenture", "cardPriority", "cardMilestone", "cardDueDate",
    "cardProgress", "cardProgressOut", "cardNextStep", "btnDeleteCard", "btnCloseCardModal",
    "btnCancelCard", "statusToast",
  ];
  const els = new Map(ids.map((id) => [id, createMockElement(id)]));
  return {
    documentElement: createMockElement("html"),
    getElementById: (id) => els.get(id) || null,
    createElement: (tag) => createMockElement(tag),
  };
}

test("T-R1-1: board and card CRUD, move, and L0-L3 milestone schema", () => {
  let state = createDefaultState();
  state = addBoard(state, "Sprint 1");
  const sprintBoard = state.boards.find((b) => b.title === "Sprint 1");
  assert.ok(sprintBoard, "Sprint 1 board created");

  state = renameBoard(state, sprintBoard.id, "Sprint One");
  assert.equal(state.boards.find((b) => b.id === sprintBoard.id).title, "Sprint One");

  state = addCard(state, sprintBoard.id, {
    title: "Ship Alpha",
    priority: "HIGH",
    progress: 140,
    milestone: "l2",
    dueDate: "2026-12-20",
    venture: "half-gallon-tech",
    nextStep: "Run acceptance tests",
  });
  const card = state.boards.find((b) => b.id === sprintBoard.id).items[0];
  assert.equal(card.priority, "high");
  assert.equal(card.progress, 100);
  assert.equal(card.milestone, "L2");
  assert.equal(card.dueDate, "2026-12-20");

  state = updateCard(state, sprintBoard.id, card.id, { milestone: "L3", progress: -5 });
  const updated = state.boards.find((b) => b.id === sprintBoard.id).items[0];
  assert.equal(updated.milestone, "L3");
  assert.equal(updated.progress, 0);

  state = moveCard(state, card.id, "launched");
  assert.equal(state.boards.find((b) => b.id === sprintBoard.id).items.length, 0);
  assert.ok(state.boards.find((b) => b.id === "launched").items.some((c) => c.id === card.id));

  state = deleteCard(state, "launched", card.id);
  assert.equal(state.boards.find((b) => b.id === "launched").items.length, 0);

  state = deleteBoard(state, sprintBoard.id);
  assert.ok(!state.boards.some((b) => b.id === sprintBoard.id));
});

test("T-R1-2: search, filters (priority, milestone, venture), and portfolio stats", () => {
  let state = createDefaultState();
  state = addCard(state, "launched", {
    title: "Released Tool",
    priority: "high",
    progress: 100,
    milestone: "L3",
    venture: "writing",
    nextStep: "Maintain",
  });

  const stats = computeStats(state);
  assert.equal(stats.totalCards, 4);
  assert.equal(stats.launchedCount, 1);
  assert.equal(stats.highPriorityCount, 2);
  assert.equal(stats.avgProgress, Math.round((75 + 85 + 10 + 100) / 4));
  assert.deepEqual(stats.ventures, ["half-gallon-tech", "writing"]);

  assert.equal(filterState(state, { query: "underland" }).matchedCards, 1);
  assert.equal(filterState(state, { priority: "high" }).matchedCards, 2);
  assert.equal(filterState(state, { milestone: "L3" }).matchedCards, 1);
  assert.equal(filterState(state, { venture: "writing", priority: "high" }).matchedCards, 1);
});

test("T-R2-1: storage adapter persistence and canonical JSON export/import round-trip", () => {
  const store = createMemoryStorage();
  let state = createDefaultState();
  state = addCard(state, "active", {
    title: "Roundtrip Item",
    priority: "medium",
    progress: 42,
    milestone: "L1",
    dueDate: "2026-12-31",
    venture: "gcmc",
    nextStep: "Verify JSON",
  });

  assert.equal(saveToStorage(state, store), true);
  const reloaded = loadFromStorage(store);
  assert.equal(computeStats(reloaded).totalCards, computeStats(state).totalCards);

  const jsonText = exportToJson(reloaded);
  const reimported = importFromJson(jsonText);
  const card = reimported.boards.find((b) => b.id === "active").items.find((c) => c.title === "Roundtrip Item");
  assert.ok(card);
  assert.equal(card.progress, 42);
  assert.equal(card.milestone, "L1");
  assert.equal(card.dueDate, "2026-12-31");
  assert.equal(card.venture, "gcmc");

  assert.throws(() => importFromJson("{bad json"), /Invalid JSON/);
});

test("T-R2-2: legacy 2024 projects.xml import and well-formed XML export round-trip", () => {
  const xmlFixture = fs.readFileSync(path.join(__dirname, "fixtures", "legacy-projects.xml"), "utf8");
  const imported = importFromXml(xmlFixture);
  assert.equal(imported.boards.length, 2);
  assert.equal(imported.boards[0].id, "novels");
  assert.equal(imported.boards[0].items.length, 3);
  assert.equal(imported.boards[0].items[0].title, "Threshold Saga");
  assert.equal(imported.boards[0].items[0].progress, 25);

  const withSpecial = addCard(imported, "writing", {
    title: 'Alpha & "Beta" <v1>',
    priority: "high",
    progress: 60,
    milestone: "L2",
    venture: "writing",
    nextStep: "Check escaping's fidelity",
  });
  const exportedXml = exportToXml(withSpecial);
  assert.ok(exportedXml.includes("&amp;"));
  const roundTripped = importFromXml(exportedXml);
  const specialCard = roundTripped.boards.find((b) => b.id === "writing").items[1];
  assert.equal(specialCard.title, 'Alpha & "Beta" <v1>');
  assert.equal(specialCard.milestone, "L2");
  assert.equal(specialCard.nextStep, "Check escaping's fidelity");
});

test("T-R3-1: MasterSys registry.json import in replace and merge modes", () => {
  const regText = fs.readFileSync(path.join(__dirname, "fixtures", "sample-registry.json"), "utf8");

  // Replace mode with parked included
  const replaced = importMasterSysRegistry(regText, null, { mode: "replace", includeParked: true });
  assert.equal(replaced.summary.importedCount, 6);
  const activeBoard = replaced.state.boards.find((b) => b.id === "ms-active");
  assert.deepEqual(
    activeBoard.items.map((c) => c.id),
    ["small-church-ministries", "pj-tkr"]
  );
  assert.equal(replaced.state.boards.find((b) => b.id === "ms-ready").items.length, 2);
  assert.equal(replaced.state.boards.find((b) => b.id === "ms-paused").items.length, 1);
  assert.equal(replaced.state.boards.find((b) => b.id === "ms-parked").items.length, 1);

  // Merge mode preserves custom board + prior local progress/milestone on matching card
  let existing = createDefaultState();
  existing = addBoard(existing, "Custom Personal");
  existing = addCard(existing, "custom-personal", { title: "Buy Groceries", priority: "low", progress: 50 });
  existing = updateCard(existing, "active", "pj-tkr", { progress: 92, milestone: "L2", nextStep: "My local note" });

  const merged = importMasterSysRegistry(regText, existing, { mode: "merge", includeParked: false });
  assert.equal(merged.summary.importedCount, 5);
  assert.ok(merged.state.boards.some((b) => b.id === "custom-personal"), "custom board preserved");
  const mergedPj = merged.state.boards.find((b) => b.id === "ms-active").items.find((c) => c.id === "pj-tkr");
  assert.equal(mergedPj.progress, 92);
  assert.equal(mergedPj.milestone, "L2");
  assert.equal(mergedPj.nextStep, "My local note");
});

test("T-R4-1: static assets serve cleanly over local HTTP with zero external CDNs and valid ES syntax", async () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "src", "styles.css"), "utf8");
  assert.doesNotMatch(html, /https?:\/\//i, "index.html must not rely on external CDNs");
  assert.doesNotMatch(css, /https?:\/\//i, "styles.css must not rely on external CDNs");

  for (const rel of ["src/model.js", "src/storage.js", "src/mastersys.js", "src/app.js"]) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)]);
  }

  const mimeMap = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript" };
  const server = http.createServer((req, res) => {
    const reqPath = req.url === "/" ? "/index.html" : req.url;
    const full = path.join(ROOT, reqPath);
    if (!full.startsWith(ROOT) || !fs.existsSync(full)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const ext = path.extname(full);
    res.writeHead(200, { "Content-Type": mimeMap[ext] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    for (const urlPath of ["/", "/src/styles.css", "/src/app.js", "/src/model.js", "/src/storage.js", "/src/mastersys.js"]) {
      const resp = await fetch(`http://127.0.0.1:${port}${urlPath}`);
      assert.equal(resp.status, 200, `GET ${urlPath} should return 200`);
      const body = await resp.text();
      assert.ok(body.length > 0, `GET ${urlPath} should be non-empty`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("T-R4-2: UI controller renders boards, edits/moves cards, toggles theme, and handles XML/MasterSys imports", () => {
  const doc = createMockDoc();
  const store = createMemoryStorage();
  const app = createAppController(doc, store);
  app.init();

  assert.equal(app.getTheme(), "dark");
  assert.ok(doc.getElementById("boardContainer").innerHTML.includes("PJ-TKR"));
  assert.equal(doc.getElementById("statTotal").textContent, "3");

  app.setTheme("light");
  assert.equal(app.getTheme(), "light");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "light");

  app.addNewCard("active", { title: "UI Test Card", priority: "high", progress: 50, milestone: "L1" });
  assert.equal(doc.getElementById("statTotal").textContent, "4");

  const added = app.getState().boards.find((b) => b.id === "active").items.find((c) => c.title === "UI Test Card");
  app.editCard("active", added.id, { progress: 100, milestone: "L3" });
  app.moveCardTo(added.id, "launched");
  assert.equal(doc.getElementById("statLaunched").textContent, "1");

  const xmlFixture = fs.readFileSync(path.join(__dirname, "fixtures", "legacy-projects.xml"), "utf8");
  app.importGenericText(xmlFixture, "projects.xml");
  assert.equal(doc.getElementById("statTotal").textContent, "4");

  const regText = fs.readFileSync(path.join(__dirname, "fixtures", "sample-registry.json"), "utf8");
  const summary = app.importMasterSysText(regText, { mode: "replace", includeParked: true });
  assert.equal(summary.importedCount, 6);
  assert.equal(doc.getElementById("statTotal").textContent, "6");
  assert.ok(doc.getElementById("boardContainer").innerHTML.includes("Small Church Ministries"));
});
