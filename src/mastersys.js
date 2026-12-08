/**
 * PJ-TKR — Read-Only MasterSys Registry Importer (M-mastersys)
 * Maps MasterSys _SYSTEM/registry.json containers into PJ-TKR boards without
 * modifying any files on disk. Supports "replace" and "merge" modes.
 */

import { SCHEMA_VERSION, normalizeCard, normalizeState } from "./model.js";

const MS_BOARD_DEFS = [
  { id: "ms-active", title: "MasterSys · Active" },
  { id: "ms-ready", title: "MasterSys · Ready" },
  { id: "ms-paused", title: "MasterSys · Paused & Lab" },
  { id: "ms-parked", title: "MasterSys · Parked Seeds" },
];

function priorityFromContainer(c) {
  if (typeof c.priority === "number") {
    if (c.priority === 1) return "high";
    if (c.priority <= 3) return "medium";
    return "low";
  }
  if (c.state === "projects" && c.status === "active") return "high";
  if (c.state === "projects" && c.status === "ready") return "medium";
  return "low";
}

function milestoneFromContainer(c) {
  if (c.state === "projects" && c.status === "active") return "L1";
  return "L0";
}

function progressFromContainer(c) {
  if (c.state === "projects" && c.status === "active") return 35;
  if (c.state === "projects" && c.status === "ready") return 15;
  return 0;
}

function targetBoardIdFor(c) {
  if (c.state === "projects") {
    if (c.status === "active") return "ms-active";
    if (c.status === "paused") return "ms-paused";
    return "ms-ready";
  }
  if (c.state === "lab") return "ms-paused";
  if (c.state === "parked") return "ms-parked";
  if (c.state === "foundry") return "ms-ready";
  return null;
}

function trimNote(text, maxLen = 140) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length <= maxLen ? clean : clean.slice(0, maxLen - 1).trimEnd() + "…";
}

export function parseMasterSysRegistry(registryInput) {
  let parsed;
  try {
    parsed = typeof registryInput === "string" ? JSON.parse(registryInput) : registryInput;
  } catch (err) {
    throw new Error(`Invalid MasterSys registry JSON: ${err.message}`);
  }
  if (!parsed || !Array.isArray(parsed.containers)) {
    throw new Error("Invalid MasterSys registry.json: expected a 'containers' array.");
  }
  return parsed;
}

export function importMasterSysRegistry(
  registryInput,
  existingState = null,
  { mode = "replace", includeParked = true } = {}
) {
  const registry = parseMasterSysRegistry(registryInput);
  const buckets = new Map(MS_BOARD_DEFS.map((d) => [d.id, { id: d.id, title: d.title, items: [] }]));
  const existingById = new Map();

  if (mode === "merge" && existingState?.boards) {
    for (const b of existingState.boards) {
      for (const c of b.items) existingById.set(c.id, c);
    }
  }

  let importedCount = 0;
  let skippedCount = 0;

  for (const container of registry.containers) {
    if (!container || typeof container !== "object" || !container.id) {
      skippedCount += 1;
      continue;
    }
    if (container.state === "parked" && !includeParked) {
      skippedCount += 1;
      continue;
    }
    const boardId = targetBoardIdFor(container);
    if (!boardId || !buckets.has(boardId)) {
      skippedCount += 1;
      continue;
    }

    const prev = existingById.get(container.id);
    const defaultNote =
      container.state === "parked"
        ? `Revisit: ${container.revisit_trigger || "When picked up"}`
        : trimNote(container.summary || container.path || "");

    const card = normalizeCard(
      {
        id: container.id,
        title: container.name || container.id,
        priority: prev ? prev.priority : priorityFromContainer(container),
        progress: prev ? prev.progress : progressFromContainer(container),
        milestone: prev ? prev.milestone : milestoneFromContainer(container),
        dueDate: prev ? prev.dueDate : "",
        venture: container.venture || (container.state === "foundry" ? "mastersys" : ""),
        nextStep: prev?.nextStep || defaultNote,
        source: "mastersys",
        path: container.path || "",
      },
      new Set()
    );

    buckets.get(boardId).items.push(card);
    importedCount += 1;
  }

  // Sort active projects by MasterSys numeric priority if available
  const priorityMap = new Map(
    registry.containers
      .filter((c) => typeof c?.priority === "number")
      .map((c) => [c.id, c.priority])
  );
  buckets.get("ms-active").items.sort((a, b) => {
    const pa = priorityMap.get(a.id) ?? 999;
    const pb = priorityMap.get(b.id) ?? 999;
    return pa - pb || a.title.localeCompare(b.title);
  });

  const msBoards = Array.from(buckets.values()).filter((b) =>
    b.id === "ms-parked" ? includeParked : true
  );

  if (mode === "merge" && existingState?.boards) {
    const importedIds = new Set(msBoards.flatMap((b) => b.items.map((c) => c.id)));
    const msBoardIds = new Set(MS_BOARD_DEFS.map((d) => d.id));
    const manualBoards = existingState.boards
      .filter((b) => !msBoardIds.has(b.id))
      .map((b) => ({
        ...b,
        items: b.items.filter((c) => !importedIds.has(c.id)),
      }));
    return {
      state: normalizeState({ schema: SCHEMA_VERSION, boards: [...msBoards, ...manualBoards] }),
      summary: { importedCount, skippedCount, mode: "merge", generated: registry.generated || "" },
    };
  }

  return {
    state: normalizeState({ schema: SCHEMA_VERSION, boards: msBoards }),
    summary: { importedCount, skippedCount, mode: "replace", generated: registry.generated || "" },
  };
}
