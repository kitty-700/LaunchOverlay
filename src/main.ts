import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./styles.css";

type ActionType = "url" | "app" | "folder" | "command" | "sequence";
type EditableActionType = Extract<ActionType, "url" | "app" | "folder" | "command">;
type ContextCommand = "group" | "web" | "folder" | "app" | "clear";
type ItemKind = "group" | "web" | "folder" | "app" | "empty";

interface OverlayAction {
  type: ActionType;
  target?: string;
  args?: string[];
  cwd?: string;
  steps?: OverlayAction[];
}

interface OverlayItem {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  action?: OverlayAction;
  children?: OverlayItem[];
}

interface OverlayConfig {
  hotkey: string;
  autoStart: boolean;
  items: OverlayItem[];
}

interface RingSegment {
  index: number;
  start: number;
  end: number;
  mid: number;
}

interface PointerTarget {
  level: 1 | 2;
  rootIndex: number;
  childIndex?: number;
}

const TWO_PI = Math.PI * 2;
const START_ANGLE = -Math.PI / 2;
const VIEWBOX_CENTER = 350;
const ROOT_SLOT_COUNT = 4;
const RING_ONE_INNER = 112;
const RING_ONE_OUTER = 202;
const RING_TWO_INNER = 210;
const RING_TWO_OUTER = 282;
const SLOT_PLACEHOLDER_PREFIX = "__slot_placeholder__";

const app = document.querySelector("#app");
if (!(app instanceof HTMLElement)) {
  throw new Error("Missing #app root element");
}

const appWindow = getCurrentWindow();
document.documentElement.style.backgroundColor = "transparent";
document.body.style.backgroundColor = "transparent";
app.style.backgroundColor = "transparent";

let cursorIgnored = false;
document.addEventListener("mousemove", (event: MouseEvent) => {
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const shouldIgnore = !element || element === document.documentElement || element === document.body;
  if (shouldIgnore !== cursorIgnored) {
    cursorIgnored = shouldIgnore;
    appWindow.setIgnoreCursorEvents(shouldIgnore).catch(() => {});
  }
});

app.innerHTML = `
  <main class="overlay-shell">
    <div class="ambient-layer" aria-hidden="true"></div>
    <section id="wheel-root" class="wheel-root">
      <svg id="wheel-svg" class="wheel-svg" viewBox="0 0 700 700" aria-label="Radial launcher menu"></svg>
      <div class="wheel-center">
        <div id="center-label" class="center-label">선택 없음</div>
        <div id="hint" class="hint">우클릭으로 슬롯을 설정하세요.</div>
      </div>
    </section>

    <div id="context-menu" class="overlay-context-menu hidden" role="menu" aria-label="Context Menu">
      <button type="button" class="context-item" data-command="group">그룹</button>
      <button type="button" class="context-item" data-command="web">웹 열기</button>
      <button type="button" class="context-item" data-command="folder">폴더 열기</button>
      <button type="button" class="context-item" data-command="app">프로그램 실행</button>
      <div class="context-divider"></div>
      <button type="button" class="context-item danger" data-command="clear">비우기</button>
    </div>

    <div id="context-inline-editor" class="context-inline-editor hidden" role="dialog" aria-label="Inline Input">
      <div id="context-inline-title" class="context-inline-title">입력</div>
      <input id="context-inline-input" class="context-inline-input" type="text" />
      <div class="context-inline-actions">
        <button id="context-inline-cancel" class="context-inline-btn muted" type="button">취소</button>
        <button id="context-inline-apply" class="context-inline-btn" type="button">적용</button>
      </div>
    </div>
  </main>
`;

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing #${id}`);
  }
  return element;
}

const wheelRoot = byId("wheel-root");
const wheelSvgEl = document.querySelector("#wheel-svg");
if (!(wheelSvgEl instanceof SVGSVGElement)) {
  throw new Error("Missing #wheel-svg");
}
const wheelSvg = wheelSvgEl;

const centerLabel = byId("center-label");
const hintEl = byId("hint");
const contextMenuEl = byId("context-menu");
const contextInlineEditorEl = byId("context-inline-editor");
const contextInlineTitleEl = byId("context-inline-title");
const contextInlineInput = byId("context-inline-input") as HTMLInputElement;
const contextInlineApplyBtn = byId("context-inline-apply") as HTMLButtonElement;
const contextInlineCancelBtn = byId("context-inline-cancel") as HTMLButtonElement;

let config: OverlayConfig = { hotkey: "alt+space", autoStart: false, items: [] };
let hoverLevel1 = -1;
let hoverLevel2 = -1;
let contextTarget: PointerTarget | null = null;
let contextOpen = false;
let inlineEditorOpen = false;
let inlineEditorCommand: Exclude<ContextCommand, "clear"> | null = null;

function createId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
}

function makeRootPlaceholder(index: number): OverlayItem {
  return {
    id: `${SLOT_PLACEHOLDER_PREFIX}-root-${index}`,
    label: "비워둠"
  };
}

function makeChildPlaceholder(rootIndex: number, childIndex: number): OverlayItem {
  return {
    id: `${SLOT_PLACEHOLDER_PREFIX}-child-${rootIndex}-${childIndex}`,
    label: "비워둠"
  };
}

function isPlaceholder(item: OverlayItem | undefined) {
  return !item || item.id.startsWith(SLOT_PLACEHOLDER_PREFIX);
}

function hasUsableChildren(item: OverlayItem | undefined) {
  return (item?.children ?? []).some((child) => !isPlaceholder(child));
}

function getItemKind(item: OverlayItem | undefined): ItemKind {
  if (!item || isPlaceholder(item)) {
    return "empty";
  }
  if (hasUsableChildren(item) || !item.action) {
    return "group";
  }
  if (item.action.type === "url") {
    return "web";
  }
  if (item.action.type === "folder") {
    return "folder";
  }
  return "app";
}

function appendIconMark(group: SVGGElement, kind: ItemKind) {
  const makePath = (d: string) => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("class", "sector-icon-mark");
    return path;
  };

  if (kind === "group") {
    const squares = [
      "-4.8 -4.8",
      "1.2 -4.8",
      "-4.8 1.2",
      "1.2 1.2"
    ];
    squares.forEach((origin) => {
      group.appendChild(makePath(`M ${origin} h 3.6 v 3.6 h -3.6 z`));
    });
    return;
  }

  if (kind === "web") {
    group.appendChild(makePath("M 0 -6.2 a 6.2 6.2 0 1 0 0.01 0"));
    group.appendChild(makePath("M -6.2 0 h 12.4"));
    group.appendChild(makePath("M 0 -6.2 c 3.4 2.6 3.4 9.8 0 12.4"));
    group.appendChild(makePath("M 0 -6.2 c -3.4 2.6 -3.4 9.8 0 12.4"));
    return;
  }

  if (kind === "folder") {
    group.appendChild(makePath("M -7 -2.5 h 4.3 l 1.6 2 h 8 v 7.5 h -13.9 z"));
    group.appendChild(makePath("M -7 -0.5 h 13.9"));
    return;
  }

  if (kind === "app") {
    group.appendChild(makePath("M -6.8 -5.2 h 13.6 v 10.4 h -13.6 z"));
    group.appendChild(makePath("M -6.8 -2 h 13.6"));
    group.appendChild(makePath("M -4.8 -3.6 h 0.1"));
    return;
  }

  group.appendChild(makePath("M -4.5 0 h 9"));
}

function appendSectorIcon(parent: SVGGElement, kind: ItemKind, x: number, y: number) {
  const iconGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  iconGroup.setAttribute("class", `sector-icon kind-${kind}`);
  iconGroup.setAttribute("transform", `translate(${x} ${y})`);

  const bg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  bg.setAttribute("r", "10");
  bg.setAttribute("class", "sector-icon-bg");
  iconGroup.appendChild(bg);

  appendIconMark(iconGroup, kind);
  parent.appendChild(iconGroup);
}

function cloneLeaf(item: OverlayItem): OverlayItem {
  return {
    id: item.id || createId("item"),
    label: item.label,
    description: item.description,
    icon: item.icon,
    action: item.action,
    children: undefined
  };
}

function collectSecondLevelItems(items: OverlayItem[], parents: string[] = []): OverlayItem[] {
  const collected: OverlayItem[] = [];
  items.forEach((item) => {
    if (isPlaceholder(item)) {
      return;
    }

    const hasChildren = (item.children?.length ?? 0) > 0;
    const label = parents.length > 0 ? `${parents.join(" / ")} / ${item.label}` : item.label;

    if (!hasChildren || item.action) {
      const leaf = cloneLeaf(item);
      leaf.label = label;
      collected.push(leaf);
      return;
    }

    const flattened = collectSecondLevelItems(item.children ?? [], [...parents, item.label]);
    collected.push(...flattened);
  });
  return collected;
}

function hasNestedChildren(items: OverlayItem[]) {
  return items.some((item) => (item.children?.length ?? 0) > 0);
}

function normalizeGroupChildren(children: OverlayItem[] | undefined, rootIndex: number): OverlayItem[] {
  const source = children ?? [];
  if (source.length === 0) {
    return toChildSlots([], rootIndex);
  }

  if (hasNestedChildren(source)) {
    const migrated = collectSecondLevelItems(source);
    return toChildSlots(migrated, rootIndex);
  }

  const normalized: OverlayItem[] = [];
  for (let childIndex = 0; childIndex < ROOT_SLOT_COUNT; childIndex += 1) {
    const child = source[childIndex];
    normalized.push(child && !isPlaceholder(child) ? cloneLeaf(child) : makeChildPlaceholder(rootIndex, childIndex));
  }
  return normalized;
}

function toChildSlots(items: OverlayItem[], rootIndex: number): OverlayItem[] {
  const normalized = items
    .slice(0, ROOT_SLOT_COUNT)
    .map((item, childIndex) => (isPlaceholder(item) ? makeChildPlaceholder(rootIndex, childIndex) : cloneLeaf(item)));

  while (normalized.length < ROOT_SLOT_COUNT) {
    normalized.push(makeChildPlaceholder(rootIndex, normalized.length));
  }

  return normalized;
}

function normalizeConfigForWheel(items: OverlayItem[]): OverlayItem[] {
  const normalizedRoots: OverlayItem[] = [];

  for (let rootIndex = 0; rootIndex < ROOT_SLOT_COUNT; rootIndex += 1) {
    const item = items[rootIndex];

    if (!item || isPlaceholder(item)) {
      normalizedRoots.push(makeRootPlaceholder(rootIndex));
      continue;
    }

    const shouldBeGroup = hasUsableChildren(item) || !item.action;

    normalizedRoots.push({
      id: item.id || createId("group"),
      label: item.label,
      description: item.description,
      icon: item.icon,
      action: shouldBeGroup ? undefined : item.action,
      children: shouldBeGroup ? normalizeGroupChildren(item.children, rootIndex) : undefined
    });
  }

  return normalizedRoots;
}

function rootSlotAt(index: number): OverlayItem {
  return config.items[index] ?? makeRootPlaceholder(index);
}

function rootItemAt(index: number): OverlayItem | null {
  const slot = rootSlotAt(index);
  return isPlaceholder(slot) ? null : slot;
}

function ensureRootChildSlots(rootIndex: number): OverlayItem[] {
  const root = rootItemAt(rootIndex);
  if (!root) {
    return [];
  }
  root.children = toChildSlots(root.children ?? [], rootIndex);
  return root.children;
}

function ringOneSegments() {
  return buildSegments(ROOT_SLOT_COUNT);
}

function ringTwoItemsFor(rootIndex: number) {
  const root = rootItemAt(rootIndex);
  return root?.children ?? [];
}

function ringTwoSegmentsFor(rootIndex: number) {
  const parentSegment = ringOneSegments()[rootIndex];
  if (!parentSegment) {
    return [];
  }
  return buildSegments(ringTwoItemsFor(rootIndex).length, parentSegment.start, parentSegment.end, 0.012);
}

function ringTwoItems() {
  return ringTwoItemsFor(hoverLevel1);
}

function ringTwoSegments() {
  return ringTwoSegmentsFor(hoverLevel1);
}

function polarToCartesian(cx: number, cy: number, radius: number, angleRad: number) {
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad)
  };
}

function describeSector(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number
) {
  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerRadius, startAngle);
  const largeArcFlag = endAngle - startAngle > Math.PI ? "1" : "0";

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerStart.x} ${innerStart.y}`,
    "Z"
  ].join(" ");
}

function normalizeAngle(angle: number) {
  let value = angle % TWO_PI;
  if (value < 0) {
    value += TWO_PI;
  }
  return value;
}

function buildSegments(total: number, start = 0, end = TWO_PI, gap = 0.02): RingSegment[] {
  if (total <= 0) {
    return [];
  }

  const span = end - start;
  const slice = span / total;
  const trim = Math.min(gap, slice * 0.35);
  const segments: RingSegment[] = [];

  for (let index = 0; index < total; index += 1) {
    const rawStart = start + slice * index;
    const rawEnd = rawStart + slice;
    const segStart = rawStart + trim;
    const segEnd = rawEnd - trim;
    segments.push({
      index,
      start: segStart,
      end: segEnd,
      mid: (segStart + segEnd) / 2
    });
  }

  return segments;
}

function findSegmentIndex(segments: RingSegment[], angle: number) {
  for (const segment of segments) {
    if (angle >= segment.start && angle <= segment.end) {
      return segment.index;
    }
  }
  return -1;
}

function setHover(level1: number, level2: number) {
  let nextLevel2 = level2;
  if (level1 !== hoverLevel1) {
    nextLevel2 = -1;
  }

  if (level1 === hoverLevel1 && nextLevel2 === hoverLevel2) {
    return;
  }

  hoverLevel1 = level1;
  hoverLevel2 = nextLevel2;
  renderWheel();
}

function getCurrentActionCandidate() {
  const root = rootItemAt(hoverLevel1);
  if (!root) {
    return null;
  }

  const child = ringTwoItems()[hoverLevel2];
  if (child && !isPlaceholder(child) && child.action) {
    return child.action;
  }

  if (root.action) {
    return root.action;
  }

  return null;
}

function drawRing(
  items: OverlayItem[],
  segments: RingSegment[],
  innerRadius: number,
  outerRadius: number,
  activeIndex: number,
  ringClass: string,
  labelClass: string,
  target: SVGSVGElement = wheelSvg
) {
  items.forEach((item, index) => {
    const segment = segments[index];
    if (!segment) {
      return;
    }

    const start = START_ANGLE + segment.start;
    const end = START_ANGLE + segment.end;
    const mid = START_ANGLE + segment.mid;

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const classes = [ringClass];
    if (activeIndex === index) {
      classes.push("active");
    }
    if (isPlaceholder(item)) {
      classes.push("empty");
    }
    group.setAttribute("class", classes.join(" "));

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", describeSector(VIEWBOX_CENTER, VIEWBOX_CENTER, innerRadius, outerRadius, start, end));
    group.appendChild(path);

    const labelPoint = polarToCartesian(VIEWBOX_CENTER, VIEWBOX_CENTER, (innerRadius + outerRadius) / 2, mid);
    const labelOffset = (outerRadius - innerRadius) >= 70 ? 12 : 9;
    appendSectorIcon(group, getItemKind(item), labelPoint.x, labelPoint.y - labelOffset);

    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", String(labelPoint.x));
    text.setAttribute("y", String(labelPoint.y + labelOffset));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "middle");
    text.setAttribute("class", labelClass);
    text.textContent = isPlaceholder(item) ? "비워둠" : item.label;
    group.appendChild(text);

    target.appendChild(group);
  });
}

function drawPrimaryRing(activeIndex: number, target: SVGSVGElement = wheelSvg) {
  const segments = ringOneSegments();

  segments.forEach((segment, index) => {
    const start = START_ANGLE + segment.start;
    const end = START_ANGLE + segment.end;
    const mid = START_ANGLE + segment.mid;
    const slotItem = rootSlotAt(index);

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const classes = ["sector", "level-1"];
    if (activeIndex === index) {
      classes.push("active");
    }
    if (isPlaceholder(slotItem)) {
      classes.push("empty");
    }
    group.setAttribute("class", classes.join(" "));

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", describeSector(VIEWBOX_CENTER, VIEWBOX_CENTER, RING_ONE_INNER, RING_ONE_OUTER, start, end));
    group.appendChild(path);

    const labelPoint = polarToCartesian(VIEWBOX_CENTER, VIEWBOX_CENTER, (RING_ONE_INNER + RING_ONE_OUTER) / 2 + 10, mid);
    appendSectorIcon(group, getItemKind(slotItem), labelPoint.x, labelPoint.y - 12);

    const labelText = document.createElementNS("http://www.w3.org/2000/svg", "text");
    labelText.setAttribute("x", String(labelPoint.x));
    labelText.setAttribute("y", String(labelPoint.y + 12));
    labelText.setAttribute("text-anchor", "middle");
    labelText.setAttribute("dominant-baseline", "middle");
    labelText.setAttribute("class", "sector-label");
    labelText.textContent = isPlaceholder(slotItem) ? "비워둠" : slotItem.label;
    group.appendChild(labelText);

    target.appendChild(group);
  });
}

function renderWheel() {
  wheelSvg.innerHTML = "";

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  defs.innerHTML = `
    <filter id="softGlow">
      <feGaussianBlur stdDeviation="6" result="blur"></feGaussianBlur>
      <feMerge>
        <feMergeNode in="blur"></feMergeNode>
        <feMergeNode in="SourceGraphic"></feMergeNode>
      </feMerge>
    </filter>
  `;
  wheelSvg.appendChild(defs);

  [RING_ONE_OUTER, RING_TWO_OUTER].forEach((radius) => {
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", String(VIEWBOX_CENTER));
    circle.setAttribute("cy", String(VIEWBOX_CENTER));
    circle.setAttribute("r", String(radius));
    circle.setAttribute("class", "ring-backdrop");
    wheelSvg.appendChild(circle);
  });

  drawPrimaryRing(hoverLevel1);

  const secondaryItems = ringTwoItems();
  const secondarySegments = ringTwoSegments();
  if (hoverLevel1 >= 0 && secondaryItems.length > 0) {
    drawRing(
      secondaryItems,
      secondarySegments,
      RING_TWO_INNER,
      RING_TWO_OUTER,
      hoverLevel2,
      "sector level-2",
      "sector-label outer-label"
    );
  }

  const centerRing = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  centerRing.setAttribute("cx", String(VIEWBOX_CENTER));
  centerRing.setAttribute("cy", String(VIEWBOX_CENTER));
  centerRing.setAttribute("r", "98");
  centerRing.setAttribute("class", "center-ring");
  wheelSvg.appendChild(centerRing);

  const hoveredRootSlot = hoverLevel1 >= 0 ? rootSlotAt(hoverLevel1) : null;
  const hoveredSecondarySlot = hoverLevel2 >= 0 ? secondaryItems[hoverLevel2] : null;

  if (hoveredSecondarySlot) {
    centerLabel.textContent = isPlaceholder(hoveredSecondarySlot) ? "비워둠" : hoveredSecondarySlot.label;
    hintEl.textContent = isPlaceholder(hoveredSecondarySlot)
      ? "우클릭 메뉴에서 타입을 설정하세요."
      : getCurrentActionCandidate()
        ? "Enter 또는 클릭으로 실행"
        : "우클릭 메뉴에서 타입을 변경하세요.";
    return;
  }

  if (hoveredRootSlot) {
    centerLabel.textContent = isPlaceholder(hoveredRootSlot) ? "비워둠" : hoveredRootSlot.label;
    hintEl.textContent = isPlaceholder(hoveredRootSlot)
      ? "우클릭 메뉴에서 타입을 설정하세요."
      : getCurrentActionCandidate()
        ? "Enter 또는 클릭으로 실행"
        : "그룹 슬롯입니다. 우클릭으로 하위를 구성하세요.";
    return;
  }

  centerLabel.textContent = "선택 없음";
  hintEl.textContent = "우클릭으로 슬롯을 설정하세요.";
}

function pickFromPointer(clientX: number, clientY: number) {
  const rect = wheelRoot.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = clientX - centerX;
  const dy = clientY - centerY;
  const distance = Math.sqrt(dx * dx + dy * dy);

  if (distance < RING_ONE_INNER || distance > RING_TWO_OUTER) {
    setHover(-1, -1);
    return;
  }

  const angle = normalizeAngle(Math.atan2(dy, dx) - START_ANGLE);
  const rootSegments = ringOneSegments();
  const rootIndex = findSegmentIndex(rootSegments, angle);
  if (rootIndex < 0) {
    setHover(-1, -1);
    return;
  }

  if (distance >= RING_TWO_INNER && distance <= RING_TWO_OUTER) {
    const secondarySegments = ringTwoSegmentsFor(rootIndex);
    const secondaryIndex = findSegmentIndex(secondarySegments, angle);
    if (secondaryIndex >= 0) {
      setHover(rootIndex, secondaryIndex);
      return;
    }
  }

  setHover(rootIndex, -1);
}

function resolvePointerTarget(clientX: number, clientY: number): PointerTarget | null {
  const rect = wheelRoot.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = clientX - centerX;
  const dy = clientY - centerY;
  const distance = Math.sqrt(dx * dx + dy * dy);

  if (distance < RING_ONE_INNER || distance > RING_TWO_OUTER) {
    return null;
  }

  const angle = normalizeAngle(Math.atan2(dy, dx) - START_ANGLE);
  const rootSegments = ringOneSegments();
  const rootIndex = findSegmentIndex(rootSegments, angle);
  if (rootIndex < 0) {
    return null;
  }

  if (distance >= RING_TWO_INNER && distance <= RING_TWO_OUTER) {
    const secondaryItems = ringTwoItemsFor(rootIndex);
    if (secondaryItems.length > 0) {
      const secondarySegments = ringTwoSegmentsFor(rootIndex);
      const secondaryIndex = findSegmentIndex(secondarySegments, angle);
      if (secondaryIndex >= 0) {
        return { level: 2, rootIndex, childIndex: secondaryIndex };
      }
    }
  }

  return { level: 1, rootIndex };
}

function cycleIndex(current: number, total: number, delta: 1 | -1) {
  if (total <= 0) {
    return -1;
  }
  if (current < 0 || current >= total) {
    return 0;
  }
  return (current + delta + total) % total;
}

function moveSelection(delta: 1 | -1) {
  const secondary = ringTwoItems();
  if (hoverLevel1 >= 0 && hoverLevel2 >= 0 && secondary.length > 0) {
    setHover(hoverLevel1, cycleIndex(hoverLevel2, secondary.length, delta));
    return;
  }
  setHover(cycleIndex(hoverLevel1, ROOT_SLOT_COUNT, delta), -1);
}

function moveDownLevel() {
  if (hoverLevel1 < 0) {
    setHover(0, -1);
    return;
  }
  const secondary = ringTwoItems();
  if (hoverLevel2 < 0 && secondary.length > 0) {
    setHover(hoverLevel1, 0);
  }
}

function moveUpLevel() {
  if (hoverLevel2 >= 0) {
    setHover(hoverLevel1, -1);
    return;
  }
  if (hoverLevel1 >= 0) {
    setHover(-1, -1);
  }
}

async function executeCurrentSelection() {
  const action = getCurrentActionCandidate();
  if (!action) {
    hintEl.textContent = "실행할 액션이 없습니다. 우클릭 메뉴에서 설정하세요.";
    return;
  }

  try {
    await invoke("execute_action", { action });
    await invoke("hide_overlay");
  } catch (error) {
    hintEl.textContent = `실행 실패: ${String(error)}`;
  }
}

function inferLabelFromTarget(target: string, type: EditableActionType) {
  const value = target.trim();
  if (type === "url") {
    try {
      const parsed = new URL(value);
      return parsed.hostname.replace(/^www\./, "") || "웹페이지";
    } catch {
      // Fall through
    }
  }

  const normalized = value.replace(/\\/g, "/");
  const leaf = normalized.split("/").filter((part) => part.length > 0).pop();
  if (leaf) {
    return leaf;
  }

  if (type === "folder") {
    return "폴더";
  }
  if (type === "app") {
    return "프로그램";
  }
  return "웹페이지";
}

function getInlineEditorMeta(command: Exclude<ContextCommand, "clear">) {
  if (command === "group") {
    return {
      title: "그룹명 입력",
      placeholder: "예: 업무 / 개인 / 개발"
    };
  }
  if (command === "web") {
    return {
      title: "웹페이지 URL 입력",
      placeholder: "https://example.com"
    };
  }
  if (command === "folder") {
    return {
      title: "폴더 경로 입력",
      placeholder: "C:\\Users\\%USERNAME%\\Documents"
    };
  }
  return {
    title: "프로그램 경로 입력",
    placeholder: "C:\\Program Files\\App\\app.exe"
  };
}

function getTargetItem(target: PointerTarget): OverlayItem | null {
  if (target.level === 1) {
    return rootSlotAt(target.rootIndex);
  }

  const root = rootItemAt(target.rootIndex);
  if (!root || target.childIndex === undefined) {
    return null;
  }

  const children = ensureRootChildSlots(target.rootIndex);
  return children[target.childIndex] ?? makeChildPlaceholder(target.rootIndex, target.childIndex);
}

function setRootItem(rootIndex: number, item: OverlayItem) {
  config.items[rootIndex] = item;
}

function setChildItem(rootIndex: number, childIndex: number, item: OverlayItem) {
  const root = rootItemAt(rootIndex);
  if (!root) {
    return;
  }

  const children = ensureRootChildSlots(rootIndex);
  children[childIndex] = item;
  root.children = children;
}

function applyGroup(target: PointerTarget, label: string) {
  if (target.level === 1) {
    const current = rootSlotAt(target.rootIndex);
    const children = !isPlaceholder(current) ? ensureRootChildSlots(target.rootIndex) : toChildSlots([], target.rootIndex);
    setRootItem(target.rootIndex, {
      id: !isPlaceholder(current) ? current.id : createId("group"),
      label,
      description: current.description,
      icon: current.icon,
      action: undefined,
      children
    });
    return;
  }

  if (target.childIndex === undefined) {
    return;
  }

  const current = getTargetItem(target);
  if (!current) {
    return;
  }

  setChildItem(target.rootIndex, target.childIndex, {
    id: !isPlaceholder(current) ? current.id : createId("group"),
    label,
    description: current.description,
    icon: current.icon,
    action: undefined,
    children: undefined
  });
}

function applyAction(target: PointerTarget, type: EditableActionType, actionTarget: string) {
  const current = getTargetItem(target);
  if (!current) {
    return;
  }

  const next: OverlayItem = {
    id: !isPlaceholder(current) ? current.id : createId(type),
    label: !isPlaceholder(current) ? current.label : inferLabelFromTarget(actionTarget, type),
    description: current.description,
    icon: current.icon,
    action: {
      type,
      target: actionTarget
    },
    children: undefined
  };

  if (target.level === 1) {
    setRootItem(target.rootIndex, next);
    return;
  }

  if (target.childIndex === undefined) {
    return;
  }

  setChildItem(target.rootIndex, target.childIndex, next);
}

function clearTarget(target: PointerTarget) {
  if (target.level === 1) {
    setRootItem(target.rootIndex, makeRootPlaceholder(target.rootIndex));
    if (hoverLevel1 === target.rootIndex) {
      setHover(target.rootIndex, -1);
    }
    return;
  }

  if (target.childIndex === undefined) {
    return;
  }

  const root = rootItemAt(target.rootIndex);
  if (!root) {
    return;
  }

  const children = ensureRootChildSlots(target.rootIndex);
  children[target.childIndex] = makeChildPlaceholder(target.rootIndex, target.childIndex);
  root.children = children;

  if (hoverLevel1 === target.rootIndex && hoverLevel2 === target.childIndex) {
    setHover(target.rootIndex, target.childIndex);
  }
}

function positionFloatingElement(element: HTMLElement, preferredX: number, preferredY: number) {
  const margin = 8;
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  const left = Math.max(margin, Math.min(preferredX, window.innerWidth - width - margin));
  const top = Math.max(margin, Math.min(preferredY, window.innerHeight - height - margin));
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}

function closeContextUI() {
  contextOpen = false;
  inlineEditorOpen = false;
  inlineEditorCommand = null;
  contextTarget = null;
  contextMenuEl.classList.add("hidden");
  contextInlineEditorEl.classList.add("hidden");
}

function hideContextMenuOnly() {
  contextOpen = false;
  contextMenuEl.classList.add("hidden");
}

function showContextMenu(clientX: number, clientY: number, target: PointerTarget) {
  contextTarget = target;
  inlineEditorOpen = false;
  inlineEditorCommand = null;
  contextInlineEditorEl.classList.add("hidden");
  contextOpen = true;

  contextMenuEl.classList.remove("hidden");
  positionFloatingElement(contextMenuEl, clientX, clientY);
}

function openInlineEditor(command: Exclude<ContextCommand, "clear">, anchorX: number, anchorY: number) {
  if (!contextTarget) {
    return;
  }

  inlineEditorCommand = command;
  inlineEditorOpen = true;
  hideContextMenuOnly();

  const current = getTargetItem(contextTarget);
  const meta = getInlineEditorMeta(command);
  contextInlineTitleEl.textContent = meta.title;
  contextInlineInput.placeholder = meta.placeholder;

  if (command === "group") {
    contextInlineInput.value = current && !isPlaceholder(current) ? current.label : "";
  } else {
    contextInlineInput.value = current?.action?.target ?? "";
  }

  contextInlineEditorEl.classList.remove("hidden");
  positionFloatingElement(contextInlineEditorEl, anchorX, anchorY);
  contextInlineInput.focus();
  contextInlineInput.select();
}

async function persistConfig() {
  config.items = normalizeConfigForWheel(config.items);
  await invoke("save_config", { config });
}

async function runClearCommand() {
  const target = contextTarget;
  if (!target) {
    return;
  }
  clearTarget(target);
  renderWheel();
  await persistConfig();
}

async function submitInlineEditor() {
  const target = contextTarget;
  const command = inlineEditorCommand;
  if (!target || !command) {
    return;
  }

  const input = contextInlineInput.value.trim();
  if (!input) {
    contextInlineInput.focus();
    return;
  }

  if (command === "group") {
    applyGroup(target, input);
  } else {
    const map: Record<Exclude<ContextCommand, "group" | "clear">, EditableActionType> = {
      web: "url",
      folder: "folder",
      app: "app"
    };
    applyAction(target, map[command], input);
  }

  renderWheel();
  await persistConfig();
}

async function loadConfig() {
  const loaded = await invoke<OverlayConfig>("load_config");
  config = {
    ...loaded,
    items: normalizeConfigForWheel(loaded.items)
  };
  setHover(-1, -1);
  renderWheel();
}

wheelRoot.addEventListener("mousemove", (event) => {
  if (contextOpen || inlineEditorOpen) {
    return;
  }
  pickFromPointer(event.clientX, event.clientY);
});

wheelRoot.addEventListener("click", async (event) => {
  if (contextOpen || inlineEditorOpen) {
    closeContextUI();
    return;
  }

  const rect = wheelRoot.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;
  const distance = Math.sqrt(dx * dx + dy * dy);

  if (distance > RING_TWO_OUTER) {
    await invoke("hide_overlay");
    return;
  }

  await executeCurrentSelection();
});

wheelRoot.addEventListener("contextmenu", (event) => {
  event.preventDefault();

  const target = resolvePointerTarget(event.clientX, event.clientY);
  if (!target) {
    closeContextUI();
    return;
  }

  if (target.level === 2 && target.childIndex !== undefined) {
    setHover(target.rootIndex, target.childIndex);
  } else {
    setHover(target.rootIndex, -1);
  }

  showContextMenu(event.clientX, event.clientY, target);
});

contextMenuEl.addEventListener("click", async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const button = target.closest("button[data-command]");
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }

  const command = button.dataset.command as ContextCommand | undefined;
  if (!command) {
    return;
  }

  if (command === "clear") {
    try {
      await runClearCommand();
    } catch (error) {
      hintEl.textContent = `저장 실패: ${String(error)}`;
    } finally {
      closeContextUI();
    }
    return;
  }

  const rect = button.getBoundingClientRect();
  openInlineEditor(command, rect.right + 6, rect.top);
});

contextInlineApplyBtn.addEventListener("click", async () => {
  try {
    await submitInlineEditor();
    closeContextUI();
  } catch (error) {
    hintEl.textContent = `저장 실패: ${String(error)}`;
  }
});

contextInlineCancelBtn.addEventListener("click", () => {
  closeContextUI();
});

contextInlineInput.addEventListener("keydown", async (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    try {
      await submitInlineEditor();
      closeContextUI();
    } catch (error) {
      hintEl.textContent = `저장 실패: ${String(error)}`;
    }
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    closeContextUI();
  }
});

window.addEventListener("click", (event) => {
  if (!contextOpen && !inlineEditorOpen) {
    return;
  }

  const target = event.target;
  if (target instanceof Node && (contextMenuEl.contains(target) || contextInlineEditorEl.contains(target))) {
    return;
  }

  closeContextUI();
});

window.addEventListener("keydown", async (event) => {
  if (event.key === "Escape") {
    if (contextOpen || inlineEditorOpen) {
      closeContextUI();
      return;
    }
    await invoke("hide_overlay");
    return;
  }

  if (contextOpen || inlineEditorOpen) {
    return;
  }

  if (event.key === "Enter") {
    await executeCurrentSelection();
    return;
  }

  if (event.key === "ArrowLeft") {
    moveSelection(-1);
    return;
  }

  if (event.key === "ArrowRight") {
    moveSelection(1);
    return;
  }

  if (event.key === "ArrowDown") {
    moveDownLevel();
    return;
  }

  if (event.key === "ArrowUp") {
    moveUpLevel();
    return;
  }

  const n = Number(event.key);
  if (!Number.isNaN(n) && n >= 1 && n <= ROOT_SLOT_COUNT) {
    setHover(n - 1, -1);
  }
});

window.addEventListener("blur", async () => {
  closeContextUI();
  await invoke("hide_overlay");
});

listen("overlay:opened", () => {
  closeContextUI();
  setHover(-1, -1);
  renderWheel();
  cursorIgnored = false;
  appWindow.setIgnoreCursorEvents(false).catch(() => {});
});

loadConfig().catch((error) => {
  hintEl.textContent = `초기화 실패: ${String(error)}`;
});
