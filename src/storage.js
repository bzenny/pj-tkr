/**
 * PJ-TKR — Storage & Portability Layer (M-storage)
 * Handles localStorage persistence, canonical JSON export/import,
 * and legacy 2024 projects.xml import/export (zero external dependencies).
 */

import { SCHEMA_VERSION, createDefaultState, normalizeState } from "./model.js";

export const STORAGE_KEY = "pj-tkr.state.v1";
export const LEGACY_STORAGE_KEY = "projects";
export const THEME_KEY = "pj-tkr.theme.v1";

export function saveToStorage(state, storage = globalThis.localStorage) {
  if (!storage) return false;
  const normalized = normalizeState(state);
  storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return true;
}

export function loadFromStorage(storage = globalThis.localStorage) {
  if (!storage) return createDefaultState();
  const raw = storage.getItem(STORAGE_KEY) || storage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) return createDefaultState();
  try {
    const parsed = JSON.parse(raw);
    const normalized = normalizeState(parsed);
    return normalized.boards.length ? normalized : createDefaultState();
  } catch {
    return createDefaultState();
  }
}

export function saveTheme(theme, storage = globalThis.localStorage) {
  if (!storage) return;
  storage.setItem(THEME_KEY, theme === "dark" ? "dark" : "light");
}

export function loadTheme(storage = globalThis.localStorage) {
  if (!storage) return "dark";
  return storage.getItem(THEME_KEY) === "light" ? "light" : "dark";
}

export function exportToJson(state) {
  const normalized = normalizeState(state);
  return JSON.stringify(
    {
      schema: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      boards: normalized.boards,
    },
    null,
    2
  );
}

export function importFromJson(jsonText) {
  let parsed;
  try {
    parsed = typeof jsonText === "string" ? JSON.parse(jsonText) : jsonText;
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("JSON must contain an object with a boards array.");
  }
  const normalized = normalizeState(parsed);
  if (!normalized.boards.length && !Array.isArray(parsed.boards)) {
    throw new Error("JSON does not contain a valid PJ-TKR boards structure.");
  }
  return normalized;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function unescapeXml(value) {
  return String(value ?? "")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

export function exportToXml(state) {
  const normalized = normalizeState(state);
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', "<projects>"];
  for (const board of normalized.boards) {
    lines.push(`  <project id="${escapeXml(board.id)}" title="${escapeXml(board.title)}">`);
    for (const card of board.items) {
      const attrs = [
        `id="${escapeXml(card.id)}"`,
        `content="${escapeXml(card.title)}"`,
        `priority="${escapeXml(card.priority)}"`,
        `progress="${escapeXml(card.progress)}"`,
        `milestone="${escapeXml(card.milestone)}"`,
      ];
      if (card.dueDate) attrs.push(`due="${escapeXml(card.dueDate)}"`);
      if (card.venture) attrs.push(`venture="${escapeXml(card.venture)}"`);
      if (card.nextStep) attrs.push(`next="${escapeXml(card.nextStep)}"`);
      lines.push(`    <task ${attrs.join(" ")} />`);
    }
    lines.push("  </project>");
  }
  lines.push("</projects>");
  return lines.join("\n") + "\n";
}

function parseAttributes(attrText) {
  const attrs = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"|([a-zA-Z_:][\w:.-]*)\s*=\s*'([^']*)'/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    const key = m[1] || m[3];
    const val = m[2] ?? m[4] ?? "";
    attrs[key] = unescapeXml(val);
  }
  return attrs;
}

export function importFromXml(xmlText) {
  const text = String(xmlText || "").trim();
  if (!text || !/<projects\b/i.test(text)) {
    throw new Error("Invalid PJ-TKR XML: missing <projects> root element.");
  }
  const boards = [];
  const projectRe = /<project\b([^>]*)>([\s\S]*?)<\/project>|<project\b([^>]*)\/>/gi;
  let pm;
  while ((pm = projectRe.exec(text)) !== null) {
    const pAttrs = parseAttributes(pm[1] || pm[3] || "");
    const body = pm[2] || "";
    const items = [];
    const taskRe = /<task\b([^>]*?)\/?>/gi;
    let tm;
    while ((tm = taskRe.exec(body)) !== null) {
      const tAttrs = parseAttributes(tm[1] || "");
      items.push({
        id: tAttrs.id,
        title: tAttrs.content || tAttrs.title || tAttrs.id || "Untitled Task",
        priority: tAttrs.priority || "medium",
        progress: Number(tAttrs.progress ?? 0),
        milestone: tAttrs.milestone || "L0",
        dueDate: tAttrs.due || "",
        venture: tAttrs.venture || "",
        nextStep: tAttrs.next || "",
        source: "xml",
      });
    }
    boards.push({
      id: pAttrs.id || pAttrs.title || `board-${boards.length + 1}`,
      title: pAttrs.title || pAttrs.id || "Untitled Board",
      items,
    });
  }
  if (!boards.length) {
    throw new Error("Invalid PJ-TKR XML: no <project> elements found.");
  }
  return normalizeState({ schema: SCHEMA_VERSION, boards });
}
