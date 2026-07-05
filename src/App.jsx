import React, { useState, useRef, useCallback } from "react";
import { MousePointer2, Square, PenTool, Trash2, RotateCcw, X, ZoomIn, ZoomOut, ArrowRight, Settings2, Minus, StickyNote, Download, Upload, Printer, ChevronUp, ChevronDown } from "lucide-react";

const GRID = 20;
const SNAP = 16;
const VB_W = 1200;
const VB_H = 800;

const PAPER = "#F5F1E8";
const CANVAS_BG = "#F7F2E7";
const INK = "#16283D";
const GRID_LINE = "#E4DAC5";
const GRID_LINE_BOLD = "#D3C6A8";
const AMBER = "#DB8A3A";
const FLOW = "#D9622B";
const RETURN = "#2E86AB";
const HOT = "#B23A48";
const COLD = "#2FA0A0";
const GAS = "#D4A900";
const PIPE_KIND_COLOR = { flow: FLOW, return: RETURN, hot: HOT, cold: COLD, gas: GAS };
const PIPE_KIND_LABEL = { flow: "Flow", return: "Return", hot: "Hot", cold: "Cold", gas: "Gas" };

const FIXTURES = [
  { id: "boiler", label: "Boiler" },
  { id: "heatpump", label: "Heat Pump" },
  { id: "radiator", label: "Radiator" },
  { id: "cylinder", label: "HW Cylinder" },
  { id: "buffer", label: "Buffer Vessel" },
  { id: "pump", label: "Pump" },
  { id: "manifold", label: "Manifold" },
  { id: "llh", label: "Low Loss Header" },
  { id: "phe", label: "Plate Heat Exch." },
  { id: "prv", label: "Relief Valve" },
  { id: "valve", label: "Isolation Vlv" },
  { id: "valve2port", label: "2-Port Motorised" },
  { id: "valve3port", label: "3-Port Motorised" },
  { id: "solenoid", label: "Solenoid Vlv" },
  { id: "vessel", label: "Exp. Vessel" },
  { id: "sink", label: "Sink / Tap" },
  { id: "wc", label: "WC" },
  { id: "bath", label: "Bath" },
  { id: "shower", label: "Shower" },
  { id: "window", label: "Window" },
  { id: "door", label: "Door" },
];

const PLANT_FIXTURES = [
  { id: "boiler", label: "Boiler" },
  { id: "heatpump", label: "Heat Pump" },
  { id: "cylinder", label: "HW Cylinder" },
  { id: "buffer", label: "Buffer Vessel" },
  { id: "pump", label: "Pump" },
  { id: "valve", label: "Isolation Vlv" },
  { id: "valve2port", label: "2-Port Motorised" },
  { id: "valve3port", label: "3-Port Motorised" },
  { id: "solenoid", label: "Solenoid Vlv" },
  { id: "nrv", label: "Non-return Vlv" },
  { id: "prv", label: "Relief Valve" },
  { id: "strainer", label: "Strainer" },
  { id: "vessel", label: "Exp. Vessel" },
  { id: "manifold", label: "Manifold" },
  { id: "llh", label: "Low Loss Header" },
  { id: "phe", label: "Plate Heat Exch." },
  { id: "gauge", label: "Pressure Gauge" },
  { id: "gasmeter", label: "Gas Meter" },
];

const OUTPUT_CAPABLE = ["boiler", "heatpump", "radiator"];
const KW_TO_BTU = 3412.14;

const COPPER_SIZES = [15, 22, 28, 35, 42, 54, 67, 76, 108]; // mm, standard copper sizes
const STEEL_SIZES = [10, 15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150]; // DN (nominal bore), steel pipe

const PRINT_STYLES = `
@media print {
  body * { visibility: hidden !important; }
  .print-area, .print-area * { visibility: visible !important; }
  .print-area {
    position: absolute !important;
    left: 0 !important;
    top: 0 !important;
    width: 100% !important;
    height: auto !important;
    overflow: visible !important;
  }
  .print-area svg {
    width: 100% !important;
    height: auto !important;
    display: block !important;
  }
  .no-print { display: none !important; }
  .print-only { display: block !important; }
}
.print-only { display: none; }
`;

function snapToGrid(v) {
  return Math.round(v / GRID) * GRID;
}

function constrainOrtho(anchor, pos) {
  const dx = Math.abs(pos.x - anchor.x);
  const dy = Math.abs(pos.y - anchor.y);
  if (dx >= dy) return { x: pos.x, y: anchor.y };
  return { x: anchor.x, y: pos.y };
}

// Computes the exterior outline(s) of a room made of one or more axis-aligned
// rectangles, by rasterizing to the drawing grid and walking the boundary.
// Returns an array of loops (each loop an array of {x,y} points in canvas
// units). Multiple loops cover disjoint wings or, rarely, holes — rendered
// together with an evenodd fill rule so holes punch out correctly.
function roomGridCells(rects) {
  const cellSet = new Set();
  let minCx = Infinity, minCy = Infinity, maxCx = -Infinity, maxCy = -Infinity;
  rects.forEach((r) => {
    const cx0 = Math.round(r.x / GRID);
    const cy0 = Math.round(r.y / GRID);
    const cx1 = Math.round((r.x + r.w) / GRID);
    const cy1 = Math.round((r.y + r.h) / GRID);
    for (let cx = cx0; cx < cx1; cx++) {
      for (let cy = cy0; cy < cy1; cy++) {
        cellSet.add(`${cx},${cy}`);
        if (cx < minCx) minCx = cx;
        if (cx > maxCx) maxCx = cx;
        if (cy < minCy) minCy = cy;
        if (cy > maxCy) maxCy = cy;
      }
    }
  });
  return { cellSet, minCx, minCy, maxCx, maxCy };
}

function computeRoomAreaUnits(rects) {
  if (!rects || rects.length === 0) return 0;
  if (rects.length === 1) return rects[0].w * rects[0].h;
  const { cellSet } = roomGridCells(rects);
  return cellSet.size * GRID * GRID;
}

function computeRoomOutline(rects) {
  if (!rects || rects.length === 0) return [];
  if (rects.length === 1) {
    const r = rects[0];
    return [
      [
        { x: r.x, y: r.y },
        { x: r.x + r.w, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ],
    ];
  }

  const { cellSet, minCx, minCy, maxCx, maxCy } = roomGridCells(rects);
  const isInside = (cx, cy) => cellSet.has(`${cx},${cy}`);

  const edgeMap = new Map();
  const addEdge = (x1, y1, x2, y2) => {
    const k1 = `${x1},${y1}`;
    const k2 = `${x2},${y2}`;
    if (!edgeMap.has(k1)) edgeMap.set(k1, []);
    if (!edgeMap.has(k2)) edgeMap.set(k2, []);
    edgeMap.get(k1).push(k2);
    edgeMap.get(k2).push(k1);
  };

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      if (!isInside(cx, cy)) continue;
      if (!isInside(cx, cy - 1)) addEdge(cx, cy, cx + 1, cy);
      if (!isInside(cx, cy + 1)) addEdge(cx, cy + 1, cx + 1, cy + 1);
      if (!isInside(cx - 1, cy)) addEdge(cx, cy, cx, cy + 1);
      if (!isInside(cx + 1, cy)) addEdge(cx + 1, cy, cx + 1, cy + 1);
    }
  }
  if (edgeMap.size === 0) return [];

  const remaining = new Map();
  edgeMap.forEach((v, k) => remaining.set(k, [...v]));
  const removeEdge = (a, b) => {
    const arrA = remaining.get(a);
    if (arrA) {
      const idx = arrA.indexOf(b);
      if (idx !== -1) arrA.splice(idx, 1);
    }
    const arrB = remaining.get(b);
    if (arrB) {
      const idx = arrB.indexOf(a);
      if (idx !== -1) arrB.splice(idx, 1);
    }
  };

  const loops = [];
  let guard = 0;
  while (guard < 30) {
    guard++;
    let start = null;
    for (const [k, v] of remaining) {
      if (v.length > 0) {
        start = k;
        break;
      }
    }
    if (start === null) break;

    const loopKeys = [start];
    let prev = null;
    let current = start;
    let steps = 0;
    const maxSteps = edgeMap.size * 2 + 10;
    while (steps < maxSteps) {
      const neighbors = remaining.get(current) || [];
      let next = neighbors.find((n) => n !== prev);
      if (next === undefined) next = neighbors[0];
      if (next === undefined) break;
      removeEdge(current, next);
      if (next === start) break;
      loopKeys.push(next);
      prev = current;
      current = next;
      steps++;
    }

    if (loopKeys.length >= 3) {
      const rawPoints = loopKeys.map((k) => {
        const [gx, gy] = k.split(",").map(Number);
        return { x: gx * GRID, y: gy * GRID };
      });
      const n = rawPoints.length;
      const simplified = [];
      for (let i = 0; i < n; i++) {
        const p0 = rawPoints[(i - 1 + n) % n];
        const p1 = rawPoints[i];
        const p2 = rawPoints[(i + 1) % n];
        const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
        if (cross !== 0) simplified.push(p1);
      }
      loops.push(simplified.length >= 3 ? simplified : rawPoints);
    }
  }
  return loops;
}

function roomOutlinePathD(rects) {
  const loops = computeRoomOutline(rects);
  return loops.map((loop) => "M " + loop.map((p) => `${p.x} ${p.y}`).join(" L ") + " Z").join(" ");
}

function formatOutput(value, unit) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (Number.isNaN(num)) return null;
  if (unit === "kW") return `${num}kW`;
  return `${Math.round(num).toLocaleString()} BTU/hr`;
}

function FixtureGlyph({ type, size = 36, width, height, stroke = INK }) {
  const w = width || size;
  const h = height || size;
  const s = Math.min(w, h) / 36;
  const common = { fill: "none", stroke, strokeWidth: 2 / s, strokeLinecap: "round", strokeLinejoin: "round" };
  let inner = null;
  switch (type) {
    case "boiler":
      inner = (
        <>
          <rect x="5" y="5" width="26" height="26" rx="2" {...common} />
          <path d="M18 11 C14 15 14 19 18 23 C22 19 22 15 18 11 Z" fill={stroke} stroke="none" />
        </>
      );
      break;
    case "heatpump":
      inner = (
        <>
          <rect x="4" y="6" width="28" height="24" rx="3" {...common} />
          <circle cx="18" cy="18" r="7" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="18" x2="18" y2="12" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="18" x2="23" y2="21" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="18" x2="13" y2="21" {...common} strokeWidth={1.5 / s} />
        </>
      );
      break;
    case "radiator":
      inner = (
        <>
          <rect x="4" y="10" width="28" height="16" rx="1" {...common} />
          {[10, 15, 20, 25, 30].map((x) => (
            <line key={x} x1={x} y1="10" x2={x} y2="26" {...common} strokeWidth={1.5 / s} />
          ))}
        </>
      );
      break;
    case "ufh":
      inner = (
        <>
          <rect x="5" y="5" width="26" height="26" rx="1" {...common} strokeWidth={1.5 / s} />
          <path
            d="M9 10 L27 10 L27 15.3 L9 15.3 L9 20.7 L27 20.7 L27 26 L9 26"
            fill="none"
            stroke={stroke}
            strokeWidth={1.5 / s}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
      break;
    case "cylinder":
      inner = (
        <>
          <rect x="9" y="4" width="18" height="28" rx="1.5" {...common} />
          <text x="18" y="20" textAnchor="middle" fontSize="7" fontWeight="700" fill={stroke} stroke="none" fontFamily="ui-monospace, monospace">
            DHW
          </text>
        </>
      );
      break;
    case "buffer":
      inner = <rect x="10" y="4" width="16" height="28" rx="8" {...common} />;
      break;
    case "pump":
      inner = (
        <>
          <circle cx="18" cy="18" r="12" {...common} />
          <path d="M13 12 L25 18 L13 24 Z" fill={stroke} stroke="none" />
        </>
      );
      break;
    case "prv":
      inner = (
        <>
          <circle cx="16" cy="16" r="10" {...common} />
          <line x1="9" y1="23" x2="27" y2="32" {...common} />
          <path d="M13 13 L19 19 M19 13 L13 19" {...common} strokeWidth={1.5 / s} />
        </>
      );
      break;
    case "valve":
      inner = <path d="M5 9 L18 18 L5 27 Z M31 9 L18 18 L31 27 Z" {...common} />;
      break;
    case "valve2port":
      inner = (
        <>
          <rect x="10" y="4" width="16" height="12" rx="2" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="16" x2="18" y2="22" {...common} strokeWidth={1.3 / s} />
          <path d="M6 18 L18 24 L6 30 Z M30 18 L18 24 L30 30 Z" {...common} strokeWidth={1.4 / s} />
        </>
      );
      break;
    case "valve3port":
      inner = (
        <>
          <rect x="10" y="4" width="16" height="12" rx="2" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="16" x2="18" y2="22" {...common} strokeWidth={1.3 / s} />
          <path d="M4 30 L18 22 L32 30" fill="none" stroke={stroke} strokeWidth={1.4 / s} />
          <circle cx="18" cy="22" r="3" {...common} strokeWidth={1.2 / s} />
        </>
      );
      break;
    case "solenoid":
      inner = (
        <>
          <rect x="12" y="4" width="12" height="12" rx="1" {...common} strokeWidth={1.4 / s} />
          <line x1="12" y1="4" x2="24" y2="16" {...common} strokeWidth={1.1 / s} />
          <line x1="24" y1="4" x2="12" y2="16" {...common} strokeWidth={1.1 / s} />
          <line x1="18" y1="16" x2="18" y2="22" {...common} strokeWidth={1.3 / s} />
          <path d="M6 22 L18 28 L6 34 Z M30 22 L18 28 L30 34 Z" {...common} strokeWidth={1.4 / s} />
        </>
      );
      break;
    case "vessel":
      inner = (
        <>
          <circle cx="18" cy="21" r="10" {...common} />
          <line x1="18" y1="11" x2="18" y2="4" {...common} />
        </>
      );
      break;
    case "sink":
      inner = (
        <>
          <path d="M6 15 Q18 27 30 15" {...common} />
          <line x1="18" y1="6" x2="18" y2="12" {...common} />
          <line x1="13" y1="6" x2="23" y2="6" {...common} />
        </>
      );
      break;
    case "wc":
      inner = (
        <>
          <rect x="10" y="4" width="16" height="8" rx="1.5" {...common} />
          <path d="M9 16 Q9 30 18 30 Q27 30 27 16 Z" {...common} />
        </>
      );
      break;
    case "bath":
      inner = (
        <>
          <rect x="4" y="9" width="28" height="18" rx="8" {...common} />
          <line x1="9" y1="9" x2="9" y2="27" {...common} strokeWidth={1.3 / s} />
        </>
      );
      break;
    case "shower":
      inner = (
        <>
          <rect x="6" y="6" width="24" height="24" rx="2" {...common} />
          <circle cx="18" cy="18" r="4" {...common} strokeWidth={1.3 / s} />
        </>
      );
      break;
    case "window":
      inner = (
        <>
          <rect x="4" y="10" width="28" height="16" rx="1" {...common} />
          <line x1="18" y1="10" x2="18" y2="26" {...common} strokeWidth={1.5 / s} />
          <line x1="4" y1="18" x2="32" y2="18" {...common} strokeWidth={1.5 / s} />
        </>
      );
      break;
    case "door":
      inner = (
        <>
          <line x1="7" y1="6" x2="7" y2="30" {...common} />
          <path d="M7 6 A24 24 0 0 1 31 30" fill="none" stroke={stroke} strokeWidth={1.3 / s} strokeDasharray={`${2 / s} ${2 / s}`} />
        </>
      );
      break;
    case "strainer":
      inner = (
        <>
          <path d="M8 8 L28 8 L18 24 Z" {...common} strokeLinejoin="round" />
          <rect x="14" y="24" width="8" height="5" {...common} strokeWidth={1.3 / s} />
        </>
      );
      break;
    case "nrv":
      inner = (
        <>
          <circle cx="18" cy="18" r="11" {...common} />
          <path d="M12 18 L22 12 L22 24 Z" fill={stroke} stroke="none" />
          <line x1="22" y1="10" x2="22" y2="26" {...common} strokeWidth={1.3 / s} />
        </>
      );
      break;
    case "manifold":
      inner = (
        <>
          <line x1="5" y1="18" x2="31" y2="18" {...common} strokeWidth={2 / s} />
          {[11, 18, 25].map((x) => (
            <line key={x} x1={x} y1="12" x2={x} y2="24" {...common} strokeWidth={1.3 / s} />
          ))}
        </>
      );
      break;
    case "llh":
      inner = (
        <>
          <rect x="12" y="4" width="12" height="28" rx="2" {...common} />
          <line x1="4" y1="10" x2="12" y2="10" {...common} strokeWidth={1.4 / s} />
          <line x1="24" y1="10" x2="32" y2="10" {...common} strokeWidth={1.4 / s} />
          <line x1="4" y1="26" x2="12" y2="26" {...common} strokeWidth={1.4 / s} />
          <line x1="24" y1="26" x2="32" y2="26" {...common} strokeWidth={1.4 / s} />
        </>
      );
      break;
    case "phe":
      inner = (
        <>
          <rect x="8" y="6" width="20" height="24" rx="1" {...common} />
          <line x1="8" y1="12" x2="28" y2="12" {...common} strokeWidth={1.2 / s} />
          <line x1="8" y1="18" x2="28" y2="18" {...common} strokeWidth={1.2 / s} />
          <line x1="8" y1="24" x2="28" y2="24" {...common} strokeWidth={1.2 / s} />
        </>
      );
      break;
    case "gauge":
      inner = (
        <>
          <circle cx="18" cy="15" r="9" {...common} strokeWidth={1.5 / s} />
          <line x1="18" y1="15" x2="22" y2="10" {...common} strokeWidth={1.3 / s} />
          <line x1="18" y1="24" x2="18" y2="31" {...common} strokeWidth={1.5 / s} />
        </>
      );
      break;
    case "gasmeter":
      inner = (
        <>
          <rect x="4" y="8" width="28" height="20" rx="2" {...common} />
          <circle cx="18" cy="18" r="6" {...common} strokeWidth={1.3 / s} />
          <line x1="18" y1="18" x2="21.5" y2="14.5" {...common} strokeWidth={1.2 / s} />
          <line x1="1" y1="18" x2="4" y2="18" {...common} strokeWidth={1.8 / s} />
          <line x1="32" y1="18" x2="35" y2="18" {...common} strokeWidth={1.8 / s} />
        </>
      );
      break;
    default:
      inner = <circle cx="18" cy="18" r="10" {...common} />;
  }
  return (
    <svg width={w} height={h} viewBox="0 0 36 36" preserveAspectRatio="none">
      {inner}
    </svg>
  );
}

function UfhToolIcon({ size, color }) {
  return <FixtureGlyph type="ufh" size={size} stroke={color} />;
}

const WRENCH_PATH =
  "M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z";

function Logo({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200">
      <circle cx="100" cy="100" r="88" fill="none" stroke={INK} strokeWidth="2.5" />
      <circle cx="100" cy="100" r="76" fill="none" stroke={INK} strokeWidth="1" strokeDasharray="3 4" opacity="0.5" />
      <text x="100" y="78" textAnchor="middle" fontSize="16" fontWeight="700" letterSpacing="1.5" fill={INK} fontFamily="ui-monospace, monospace">
        PIPEDREAMS
      </text>
      <line x1="65" y1="88" x2="135" y2="88" stroke={INK} strokeWidth="1" opacity="0.4" />
      <line x1="66" y1="100" x2="134" y2="100" stroke={FLOW} strokeWidth="4" strokeLinecap="round" />
      <line x1="66" y1="111" x2="134" y2="111" stroke={RETURN} strokeWidth="4" strokeLinecap="round" />
      <g transform="translate(100 146)">
        <g transform="rotate(45)">
          <g transform="translate(-11.5 -10.5) scale(1.5)">
            <path d={WRENCH_PATH} fill={INK} />
          </g>
        </g>
        <g transform="rotate(-45)">
          <g transform="scale(-1 1)">
            <g transform="translate(-11.5 -10.5) scale(1.5)">
              <path d={WRENCH_PATH} fill={INK} />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

export default function PipeLayoutPrototype() {
  const [rooms, setRooms] = useState([]);
  const [fixtures, setFixtures] = useState([]);
  const [pipes, setPipes] = useState([]);
  const [ufhZones, setUfhZones] = useState([]);
  const [notes, setNotes] = useState([]);
  const [mode, setMode] = useState("select"); // select | room | pipe | fixture | ufh
  const [fixtureType, setFixtureType] = useState(null);
  const [pipeKind, setPipeKind] = useState("flow");
  const [selection, setSelection] = useState(null); // {type, id}
  const [draftRoom, setDraftRoom] = useState(null);
  const [addWingTargetId, setAddWingTargetId] = useState(null);

  // --- Plant room designer (separate elevation-view canvas) ---
  const [plantFixtures, setPlantFixtures] = useState([]);
  const [plantPipes, setPlantPipes] = useState([]);
  const [plantMode, setPlantMode] = useState("select"); // select | pipe | fixture
  const [plantFixtureType, setPlantFixtureType] = useState(null);
  const [plantPipeKind, setPlantPipeKind] = useState("flow");
  const [plantSelection, setPlantSelection] = useState(null);
  const [plantDraftPipe, setPlantDraftPipe] = useState(null);
  const [plantWalls, setPlantWalls] = useState([]);
  const [plantNotes, setPlantNotes] = useState([]);
  const [plantDraftWall, setPlantDraftWall] = useState(null);
  const [plantZoom, setPlantZoom] = useState(1);
  const [plantConfirmClear, setPlantConfirmClear] = useState(false);
  const plantInteractionRef = useRef(null);
  const plantSvgRef = useRef(null);
  const plantCanvasWrapRef = useRef(null);
  const plantPointersRef = useRef(new Map());
  const plantPinchStateRef = useRef(null);
  const [draftUfh, setDraftUfh] = useState(null);
  const [draftPipe, setDraftPipe] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [metersPerGrid, setMetersPerGrid] = useState(0.5);
  const [view, setView] = useState("disclosure"); // 'disclosure' | 'setup' | 'plant' | 'canvas'
  const [project, setProject] = useState({
    name: "",
  });
  const [heatingCounts, setHeatingCounts] = useState({ rooms: 0, radiators: 0, boilers: 0, heatpumps: 0 });

  const updateProject = (patch) => setProject((prev) => ({ ...prev, ...patch }));

  const generateInitialLayout = () => {
    if (rooms.length > 0 || fixtures.length > 0) return; // never overwrite existing work
    const newRooms = [];
    const roomCount = Math.max(0, Math.round(heatingCounts.rooms) || 0);
    for (let i = 0; i < roomCount; i++) {
      newRooms.push({ id: nextId("r"), label: `Room ${i + 1}`, rects: [{ x: 60 + i * 220, y: 60, w: 180, h: 140 }] });
    }
    const newFixtures = [];
    let stagingX = 60;
    const stagingY = 740;
    const addFixtures = (type, count) => {
      const n = Math.max(0, Math.round(count) || 0);
      for (let i = 0; i < n; i++) {
        const extra = OUTPUT_CAPABLE.includes(type) ? { output: "", unit: "kW" } : {};
        newFixtures.push({ id: nextId("f"), type, x: stagingX, y: stagingY, ...extra });
        stagingX += 50;
      }
    };
    addFixtures("boiler", heatingCounts.boilers);
    addFixtures("heatpump", heatingCounts.heatpumps);
    addFixtures("radiator", heatingCounts.radiators);
    setRooms(newRooms);
    setFixtures(newFixtures);
  };
  const interaction = useRef(null); // {type, id, offsetX, offsetY}
  const svgRef = useRef(null);
  const canvasWrapRef = useRef(null);
  const idCounter = useRef(1);
  const loadFileInputRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchStateRef = useRef(null);

  const clampZoom = (z) => Math.min(3, Math.max(0.5, z));
  const zoomIn = () => setZoom((z) => Math.round(clampZoom(z + 0.25) * 100) / 100);
  const zoomOut = () => setZoom((z) => Math.round(clampZoom(z - 0.25) * 100) / 100);
  const zoomReset = () => setZoom(1);

  const nextId = (p) => `${p}${idCounter.current++}`;

  const getPos = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = VB_W / rect.width;
    const scaleY = VB_H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }, []);

  const findSnap = useCallback(
    (pos) => {
      for (const f of fixtures) {
        const d = Math.hypot(f.x - pos.x, f.y - pos.y);
        if (d < SNAP) return { x: f.x, y: f.y };
      }
      for (const room of rooms) {
        for (const r of room.rects) {
          const edges = [
            [r.x, r.y, r.x + r.w, r.y],
            [r.x + r.w, r.y, r.x + r.w, r.y + r.h],
            [r.x + r.w, r.y + r.h, r.x, r.y + r.h],
            [r.x, r.y + r.h, r.x, r.y],
          ];
          for (const [x1, y1, x2, y2] of edges) {
            const p = closestPointOnSegment(pos, { x: x1, y: y1 }, { x: x2, y: y2 });
            if (Math.hypot(p.x - pos.x, p.y - pos.y) < SNAP) return p;
          }
        }
      }
      return { x: snapToGrid(pos.x), y: snapToGrid(pos.y) };
    },
    [fixtures, rooms]
  );

  function closestPointOnSegment(p, a, b) {
    const abx = b.x - a.x,
      aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1;
    let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    return { x: a.x + abx * t, y: a.y + aby * t };
  }

  const handlePointerDown = (e) => {
    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {
        // ignore — not all environments support capture
      }
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      // Second finger just landed — switch to pinch/pan, cancel any in-progress draw
      interaction.current = null;
      setDraftRoom(null);
      setDraftPipe(null);
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchStateRef.current = {
        dist,
        midX,
        midY,
        zoom,
        scrollLeft: canvasWrapRef.current ? canvasWrapRef.current.scrollLeft : 0,
        scrollTop: canvasWrapRef.current ? canvasWrapRef.current.scrollTop : 0,
      };
      return;
    }
    if (pointersRef.current.size > 2) return; // ignore a third finger

    const pos = getPos(e);
    if (mode === "room" || mode === "addwing") {
      setDraftRoom({ x: pos.x, y: pos.y, w: 0, h: 0 });
      interaction.current = { type: mode === "addwing" ? "drawing-wing" : "drawing-room" };
      return;
    }
    if (mode === "ufh") {
      setDraftUfh({ x: pos.x, y: pos.y, w: 0, h: 0 });
      interaction.current = { type: "drawing-ufh" };
      return;
    }
    if (mode === "pipe") {
      const start = findSnap(pos);
      setDraftPipe({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
      interaction.current = { type: "drawing-pipe" };
      return;
    }
    if (mode === "note") {
      const id = nextId("n");
      setNotes((prev) => [...prev, { id, x: pos.x, y: pos.y, text: "Note" }]);
      setSelection({ type: "note", id });
      return;
    }
    if (mode === "fixture" && fixtureType) {
      const id = nextId("f");
      const extra = OUTPUT_CAPABLE.includes(fixtureType) ? { output: "", unit: "kW" } : {};
      setFixtures((prev) => [...prev, { id, type: fixtureType, x: pos.x, y: pos.y, ...extra }]);
      setSelection({ type: "fixture", id });
      return;
    }
    // select mode — check precise targets first, broad room body last
    const hitNote = [...notes].reverse().find((n) => Math.hypot(n.x - pos.x, n.y - pos.y) < 40);
    if (hitNote) {
      interaction.current = { type: "moving-note", id: hitNote.id, offX: pos.x - hitNote.x, offY: pos.y - hitNote.y };
      setSelection({ type: "note", id: hitNote.id });
      return;
    }
    if (selection && selection.type === "room") {
      const room = rooms.find((rm) => rm.id === selection.id);
      const r = room && room.rects[selection.rectIndex];
      if (r) {
        if (Math.hypot(pos.x - (r.x + r.w), pos.y - (r.y + r.h)) < 26) {
          interaction.current = { type: "resizing", id: room.id, rectIndex: selection.rectIndex };
          return;
        }
        const edgeHit = 22;
        const midX = r.x + r.w / 2;
        const midY = r.y + r.h / 2;
        if (Math.hypot(pos.x - midX, pos.y - r.y) < edgeHit) {
          interaction.current = { type: "resizing-edge-top", id: room.id, rectIndex: selection.rectIndex, anchorBottom: r.y + r.h };
          return;
        }
        if (Math.hypot(pos.x - midX, pos.y - (r.y + r.h)) < edgeHit) {
          interaction.current = { type: "resizing-edge-bottom", id: room.id, rectIndex: selection.rectIndex, anchorTop: r.y };
          return;
        }
        if (Math.hypot(pos.x - r.x, pos.y - midY) < edgeHit) {
          interaction.current = { type: "resizing-edge-left", id: room.id, rectIndex: selection.rectIndex, anchorRight: r.x + r.w };
          return;
        }
        if (Math.hypot(pos.x - (r.x + r.w), pos.y - midY) < edgeHit) {
          interaction.current = { type: "resizing-edge-right", id: room.id, rectIndex: selection.rectIndex, anchorLeft: r.x };
          return;
        }
      }
    }
    if (selection && selection.type === "ufh") {
      const z = ufhZones.find((zn) => zn.id === selection.id);
      if (z) {
        if (Math.hypot(pos.x - (z.x + z.w), pos.y - (z.y + z.h)) < 26) {
          interaction.current = { type: "resizing-ufh", id: z.id };
          return;
        }
        const edgeHit = 22;
        const midX = z.x + z.w / 2;
        const midY = z.y + z.h / 2;
        if (Math.hypot(pos.x - midX, pos.y - z.y) < edgeHit) {
          interaction.current = { type: "resizing-ufh-edge-top", id: z.id, anchorBottom: z.y + z.h };
          return;
        }
        if (Math.hypot(pos.x - midX, pos.y - (z.y + z.h)) < edgeHit) {
          interaction.current = { type: "resizing-ufh-edge-bottom", id: z.id, anchorTop: z.y };
          return;
        }
        if (Math.hypot(pos.x - z.x, pos.y - midY) < edgeHit) {
          interaction.current = { type: "resizing-ufh-edge-left", id: z.id, anchorRight: z.x + z.w };
          return;
        }
        if (Math.hypot(pos.x - (z.x + z.w), pos.y - midY) < edgeHit) {
          interaction.current = { type: "resizing-ufh-edge-right", id: z.id, anchorLeft: z.x };
          return;
        }
      }
    }
    const hitFixture = [...fixtures].reverse().find((f) => Math.hypot(f.x - pos.x, f.y - pos.y) < 32);
    if (hitFixture) {
      interaction.current = { type: "moving-fixture", id: hitFixture.id, offX: pos.x - hitFixture.x, offY: pos.y - hitFixture.y };
      setSelection({ type: "fixture", id: hitFixture.id });
      return;
    }
    const hitPipe = [...pipes]
      .reverse()
      .find((p) => Math.hypot(p.x1 - pos.x, p.y1 - pos.y) < 24 || Math.hypot(p.x2 - pos.x, p.y2 - pos.y) < 24 || Math.hypot((p.x1 + p.x2) / 2 - pos.x, (p.y1 + p.y2) / 2 - pos.y) < 20);
    if (hitPipe) {
      setSelection({ type: "pipe", id: hitPipe.id });
      const nearStart = Math.hypot(hitPipe.x1 - pos.x, hitPipe.y1 - pos.y) < 24;
      const nearEnd = Math.hypot(hitPipe.x2 - pos.x, hitPipe.y2 - pos.y) < 24;
      if (nearStart) {
        interaction.current = { type: "moving-pipe-start", id: hitPipe.id };
      } else if (nearEnd) {
        interaction.current = { type: "moving-pipe-end", id: hitPipe.id };
      } else {
        interaction.current = {
          type: "moving-pipe",
          id: hitPipe.id,
          offX: pos.x - hitPipe.x1,
          offY: pos.y - hitPipe.y1,
          dx: hitPipe.x2 - hitPipe.x1,
          dy: hitPipe.y2 - hitPipe.y1,
        };
      }
      return;
    }
    const hitUfh = [...ufhZones].reverse().find(
      (z) => pos.x >= z.x && pos.x <= z.x + z.w && pos.y >= z.y && pos.y <= z.y + z.h
    );
    if (hitUfh) {
      interaction.current = { type: "moving-ufh", id: hitUfh.id, offX: pos.x - hitUfh.x, offY: pos.y - hitUfh.y };
      setSelection({ type: "ufh", id: hitUfh.id });
      return;
    }
    let hitRoom = null;
    let hitRectIndex = -1;
    for (let i = rooms.length - 1; i >= 0 && !hitRoom; i--) {
      const room = rooms[i];
      for (let j = room.rects.length - 1; j >= 0; j--) {
        const r = room.rects[j];
        if (pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h) {
          hitRoom = room;
          hitRectIndex = j;
          break;
        }
      }
    }
    if (hitRoom) {
      const r = hitRoom.rects[hitRectIndex];
      interaction.current = {
        type: "moving-room",
        id: hitRoom.id,
        offX: pos.x - r.x,
        offY: pos.y - r.y,
        refIndex: hitRectIndex,
        originalRects: hitRoom.rects.map((rr) => ({ ...rr })),
      };
      setSelection({ type: "room", id: hitRoom.id, rectIndex: hitRectIndex });
      return;
    }
    setSelection(null);
  };

  const handlePointerMove = (e) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / pinchStateRef.current.dist;
      const newZoom = clampZoom(pinchStateRef.current.zoom * ratio);
      setZoom(newZoom);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dx = midX - pinchStateRef.current.midX;
      const dy = midY - pinchStateRef.current.midY;
      if (canvasWrapRef.current) {
        canvasWrapRef.current.scrollLeft = pinchStateRef.current.scrollLeft - dx;
        canvasWrapRef.current.scrollTop = pinchStateRef.current.scrollTop - dy;
      }
      return;
    }
    if (!interaction.current) return;
    const pos = getPos(e);
    const t = interaction.current;
    if (t.type === "drawing-room" || t.type === "drawing-wing") {
      setDraftRoom((d) => ({ ...d, w: pos.x - d.x, h: pos.y - d.y }));
    } else if (t.type === "drawing-ufh") {
      setDraftUfh((d) => ({ ...d, w: pos.x - d.x, h: pos.y - d.y }));
    } else if (t.type === "drawing-pipe") {
      const snapped = findSnap(pos);
      const end = constrainOrtho({ x: draftPipe.x1, y: draftPipe.y1 }, snapped);
      setDraftPipe((d) => ({ ...d, x2: end.x, y2: end.y }));
    } else if (t.type === "moving-room") {
      const newX = snapToGrid(pos.x - t.offX);
      const newY = snapToGrid(pos.y - t.offY);
      const ref = t.originalRects[t.refIndex];
      const deltaX = newX - ref.x;
      const deltaY = newY - ref.y;
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id ? { ...room, rects: t.originalRects.map((rr) => ({ ...rr, x: rr.x + deltaX, y: rr.y + deltaY })) } : room
        )
      );
    } else if (t.type === "resizing") {
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id
            ? {
                ...room,
                rects: room.rects.map((rr, idx) =>
                  idx === t.rectIndex ? { ...rr, w: Math.max(GRID, snapToGrid(pos.x - rr.x)), h: Math.max(GRID, snapToGrid(pos.y - rr.y)) } : rr
                ),
              }
            : room
        )
      );
    } else if (t.type === "resizing-edge-top") {
      const newY = Math.min(snapToGrid(pos.y), t.anchorBottom - GRID);
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id
            ? { ...room, rects: room.rects.map((rr, idx) => (idx === t.rectIndex ? { ...rr, y: newY, h: t.anchorBottom - newY } : rr)) }
            : room
        )
      );
    } else if (t.type === "resizing-edge-bottom") {
      const newH = Math.max(GRID, snapToGrid(pos.y) - t.anchorTop);
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id ? { ...room, rects: room.rects.map((rr, idx) => (idx === t.rectIndex ? { ...rr, h: newH } : rr)) } : room
        )
      );
    } else if (t.type === "resizing-edge-left") {
      const newX = Math.min(snapToGrid(pos.x), t.anchorRight - GRID);
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id
            ? { ...room, rects: room.rects.map((rr, idx) => (idx === t.rectIndex ? { ...rr, x: newX, w: t.anchorRight - newX } : rr)) }
            : room
        )
      );
    } else if (t.type === "resizing-edge-right") {
      const newW = Math.max(GRID, snapToGrid(pos.x) - t.anchorLeft);
      setRooms((prev) =>
        prev.map((room) =>
          room.id === t.id ? { ...room, rects: room.rects.map((rr, idx) => (idx === t.rectIndex ? { ...rr, w: newW } : rr)) } : room
        )
      );
    } else if (t.type === "moving-ufh") {
      const nx = snapToGrid(pos.x - t.offX);
      const ny = snapToGrid(pos.y - t.offY);
      setUfhZones((prev) => prev.map((z) => (z.id === t.id ? { ...z, x: nx, y: ny } : z)));
    } else if (t.type === "resizing-ufh") {
      setUfhZones((prev) =>
        prev.map((z) =>
          z.id === t.id ? { ...z, w: Math.max(GRID, snapToGrid(pos.x - z.x)), h: Math.max(GRID, snapToGrid(pos.y - z.y)) } : z
        )
      );
    } else if (t.type === "resizing-ufh-edge-top") {
      const newY = Math.min(snapToGrid(pos.y), t.anchorBottom - GRID);
      setUfhZones((prev) => prev.map((z) => (z.id === t.id ? { ...z, y: newY, h: t.anchorBottom - newY } : z)));
    } else if (t.type === "resizing-ufh-edge-bottom") {
      const newH = Math.max(GRID, snapToGrid(pos.y) - t.anchorTop);
      setUfhZones((prev) => prev.map((z) => (z.id === t.id ? { ...z, h: newH } : z)));
    } else if (t.type === "resizing-ufh-edge-left") {
      const newX = Math.min(snapToGrid(pos.x), t.anchorRight - GRID);
      setUfhZones((prev) => prev.map((z) => (z.id === t.id ? { ...z, x: newX, w: t.anchorRight - newX } : z)));
    } else if (t.type === "resizing-ufh-edge-right") {
      const newW = Math.max(GRID, snapToGrid(pos.x) - t.anchorLeft);
      setUfhZones((prev) => prev.map((z) => (z.id === t.id ? { ...z, w: newW } : z)));
    } else if (t.type === "moving-fixture") {
      const nx = pos.x - t.offX;
      const ny = pos.y - t.offY;
      setFixtures((prev) => prev.map((f) => (f.id === t.id ? { ...f, x: nx, y: ny } : f)));
    } else if (t.type === "moving-note") {
      const nx = pos.x - t.offX;
      const ny = pos.y - t.offY;
      setNotes((prev) => prev.map((n) => (n.id === t.id ? { ...n, x: nx, y: ny } : n)));
    } else if (t.type === "moving-pipe-start") {
      const pipe = pipes.find((p) => p.id === t.id);
      const snapped = findSnap(pos);
      const constrained = pipe ? constrainOrtho({ x: pipe.x2, y: pipe.y2 }, snapped) : snapped;
      setPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x1: constrained.x, y1: constrained.y } : p)));
    } else if (t.type === "moving-pipe-end") {
      const pipe = pipes.find((p) => p.id === t.id);
      const snapped = findSnap(pos);
      const constrained = pipe ? constrainOrtho({ x: pipe.x1, y: pipe.y1 }, snapped) : snapped;
      setPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x2: constrained.x, y2: constrained.y } : p)));
    } else if (t.type === "moving-pipe") {
      const nx1 = snapToGrid(pos.x - t.offX);
      const ny1 = snapToGrid(pos.y - t.offY);
      setPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x1: nx1, y1: ny1, x2: nx1 + t.dx, y2: ny1 + t.dy } : p)));
    }
  };

  const handlePointerUp = (e) => {
    if (e && e.pointerId !== undefined) pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStateRef.current = null;
    const t = interaction.current;
    if ((t?.type === "drawing-room" || t?.type === "drawing-wing") && draftRoom) {
      let { x, y, w, h } = draftRoom;
      if (w < 0) {
        x += w;
        w = -w;
      }
      if (h < 0) {
        y += h;
        h = -h;
      }
      x = snapToGrid(x);
      y = snapToGrid(y);
      w = snapToGrid(Math.max(w, GRID * 2));
      h = snapToGrid(Math.max(h, GRID * 2));
      if (w >= GRID * 2 && h >= GRID * 2) {
        if (t.type === "drawing-wing" && addWingTargetId) {
          const targetRoom = rooms.find((room) => room.id === addWingTargetId);
          if (targetRoom) {
            const newIndex = targetRoom.rects.length;
            setRooms((prev) =>
              prev.map((room) => (room.id === addWingTargetId ? { ...room, rects: [...room.rects, { x, y, w, h }] } : room))
            );
            setSelection({ type: "room", id: addWingTargetId, rectIndex: newIndex });
          }
        } else {
          const id = nextId("r");
          setRooms((prev) => [...prev, { id, label: "Room", rects: [{ x, y, w, h }] }]);
          setSelection({ type: "room", id, rectIndex: 0 });
        }
      }
      setDraftRoom(null);
      setAddWingTargetId(null);
      setMode("select");
    }
    if (t?.type === "drawing-ufh" && draftUfh) {
      let { x, y, w, h } = draftUfh;
      if (w < 0) {
        x += w;
        w = -w;
      }
      if (h < 0) {
        y += h;
        h = -h;
      }
      x = snapToGrid(x);
      y = snapToGrid(y);
      w = snapToGrid(Math.max(w, GRID * 2));
      h = snapToGrid(Math.max(h, GRID * 2));
      if (w >= GRID * 2 && h >= GRID * 2) {
        const id = nextId("u");
        setUfhZones((prev) => [...prev, { id, x, y, w, h, output: "", unit: "kW" }]);
        setSelection({ type: "ufh", id });
      }
      setDraftUfh(null);
    }
    if (t?.type === "drawing-pipe" && draftPipe) {
      const len = Math.hypot(draftPipe.x2 - draftPipe.x1, draftPipe.y2 - draftPipe.y1);
      if (len > 10) {
        const id = nextId("p");
        setPipes((prev) => [...prev, { id, ...draftPipe, kind: pipeKind }]);
      }
      setDraftPipe(null);
    }
    interaction.current = null;
  };

  const plantGetPos = useCallback((e) => {
    const rect = plantSvgRef.current.getBoundingClientRect();
    const scaleX = VB_W / rect.width;
    const scaleY = VB_H / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  }, []);

  const plantFindSnap = useCallback(
    (pos) => {
      for (const f of plantFixtures) {
        if (Math.hypot(f.x - pos.x, f.y - pos.y) < SNAP) return { x: f.x, y: f.y };
      }
      return { x: snapToGrid(pos.x), y: snapToGrid(pos.y) };
    },
    [plantFixtures]
  );

  const plantClampZoom = (z) => Math.min(3, Math.max(0.5, z));
  const plantZoomIn = () => setPlantZoom((z) => Math.round(plantClampZoom(z + 0.25) * 100) / 100);
  const plantZoomOut = () => setPlantZoom((z) => Math.round(plantClampZoom(z - 0.25) * 100) / 100);

  const plantHandlePointerDown = (e) => {
    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {}
    }
    plantPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (plantPointersRef.current.size === 2) {
      plantInteractionRef.current = null;
      setPlantDraftPipe(null);
      const pts = Array.from(plantPointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      plantPinchStateRef.current = {
        dist,
        midX,
        midY,
        zoom: plantZoom,
        scrollLeft: plantCanvasWrapRef.current ? plantCanvasWrapRef.current.scrollLeft : 0,
        scrollTop: plantCanvasWrapRef.current ? plantCanvasWrapRef.current.scrollTop : 0,
      };
      return;
    }
    if (plantPointersRef.current.size > 2) return;

    const pos = plantGetPos(e);
    if (plantMode === "wall") {
      const start = plantFindSnap(pos);
      setPlantDraftWall({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
      plantInteractionRef.current = { type: "drawing-wall" };
      return;
    }
    if (plantMode === "pipe") {
      const start = plantFindSnap(pos);
      setPlantDraftPipe({ x1: start.x, y1: start.y, x2: start.x, y2: start.y });
      plantInteractionRef.current = { type: "drawing-pipe" };
      return;
    }
    if (plantMode === "note") {
      const id = nextId("pn");
      setPlantNotes((prev) => [...prev, { id, x: pos.x, y: pos.y, text: "Note" }]);
      setPlantSelection({ type: "note", id });
      return;
    }
    if (plantMode === "fixture" && plantFixtureType) {
      const id = nextId("pf");
      const extra = OUTPUT_CAPABLE.includes(plantFixtureType) ? { output: "", unit: "kW" } : {};
      setPlantFixtures((prev) => [...prev, { id, type: plantFixtureType, x: pos.x, y: pos.y, sizeW: 36, sizeH: 36, ...extra }]);
      setPlantSelection({ type: "fixture", id });
      return;
    }
    const hitPlantNote = [...plantNotes].reverse().find((n) => Math.hypot(n.x - pos.x, n.y - pos.y) < 40);
    if (hitPlantNote) {
      plantInteractionRef.current = { type: "moving-note", id: hitPlantNote.id, offX: pos.x - hitPlantNote.x, offY: pos.y - hitPlantNote.y };
      setPlantSelection({ type: "note", id: hitPlantNote.id });
      return;
    }
    // select mode — check the selected fixture's own resize handle first
    if (plantSelection && plantSelection.type === "fixture") {
      const selF = plantFixtures.find((f) => f.id === plantSelection.id);
      if (selF) {
        const handleX = selF.x + selF.sizeW / 2 + 6;
        const handleY = selF.y + selF.sizeH / 2 + 6;
        if (Math.hypot(pos.x - handleX, pos.y - handleY) < 16) {
          plantInteractionRef.current = { type: "resizing-fixture", id: selF.id };
          return;
        }
      }
    }
    const hitFixture = [...plantFixtures].reverse().find((f) => Math.hypot(f.x - pos.x, f.y - pos.y) < Math.max(32, Math.max(f.sizeW, f.sizeH) / 2 + 10));
    if (hitFixture) {
      plantInteractionRef.current = { type: "moving-fixture", id: hitFixture.id, offX: pos.x - hitFixture.x, offY: pos.y - hitFixture.y };
      setPlantSelection({ type: "fixture", id: hitFixture.id });
      return;
    }
    const hitPipe = [...plantPipes]
      .reverse()
      .find((p) => Math.hypot(p.x1 - pos.x, p.y1 - pos.y) < 24 || Math.hypot(p.x2 - pos.x, p.y2 - pos.y) < 24 || Math.hypot((p.x1 + p.x2) / 2 - pos.x, (p.y1 + p.y2) / 2 - pos.y) < 20);
    if (hitPipe) {
      setPlantSelection({ type: "pipe", id: hitPipe.id });
      const nearStart = Math.hypot(hitPipe.x1 - pos.x, hitPipe.y1 - pos.y) < 24;
      const nearEnd = Math.hypot(hitPipe.x2 - pos.x, hitPipe.y2 - pos.y) < 24;
      if (nearStart) plantInteractionRef.current = { type: "moving-pipe-start", id: hitPipe.id };
      else if (nearEnd) plantInteractionRef.current = { type: "moving-pipe-end", id: hitPipe.id };
      else
        plantInteractionRef.current = {
          type: "moving-pipe",
          id: hitPipe.id,
          offX: pos.x - hitPipe.x1,
          offY: pos.y - hitPipe.y1,
          dx: hitPipe.x2 - hitPipe.x1,
          dy: hitPipe.y2 - hitPipe.y1,
        };
      return;
    }
    const hitWall = [...plantWalls]
      .reverse()
      .find((w) => Math.hypot(w.x1 - pos.x, w.y1 - pos.y) < 24 || Math.hypot(w.x2 - pos.x, w.y2 - pos.y) < 24 || Math.hypot((w.x1 + w.x2) / 2 - pos.x, (w.y1 + w.y2) / 2 - pos.y) < 20);
    if (hitWall) {
      setPlantSelection({ type: "wall", id: hitWall.id });
      const nearStart = Math.hypot(hitWall.x1 - pos.x, hitWall.y1 - pos.y) < 24;
      const nearEnd = Math.hypot(hitWall.x2 - pos.x, hitWall.y2 - pos.y) < 24;
      if (nearStart) plantInteractionRef.current = { type: "moving-wall-start", id: hitWall.id };
      else if (nearEnd) plantInteractionRef.current = { type: "moving-wall-end", id: hitWall.id };
      else
        plantInteractionRef.current = {
          type: "moving-wall",
          id: hitWall.id,
          offX: pos.x - hitWall.x1,
          offY: pos.y - hitWall.y1,
          dx: hitWall.x2 - hitWall.x1,
          dy: hitWall.y2 - hitWall.y1,
        };
      return;
    }
    setPlantSelection(null);
  };

  const plantHandlePointerMove = (e) => {
    if (plantPointersRef.current.has(e.pointerId)) {
      plantPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (plantPointersRef.current.size === 2 && plantPinchStateRef.current) {
      const pts = Array.from(plantPointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / plantPinchStateRef.current.dist;
      setPlantZoom(plantClampZoom(plantPinchStateRef.current.zoom * ratio));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dx = midX - plantPinchStateRef.current.midX;
      const dy = midY - plantPinchStateRef.current.midY;
      if (plantCanvasWrapRef.current) {
        plantCanvasWrapRef.current.scrollLeft = plantPinchStateRef.current.scrollLeft - dx;
        plantCanvasWrapRef.current.scrollTop = plantPinchStateRef.current.scrollTop - dy;
      }
      return;
    }
    if (!plantInteractionRef.current) return;
    const pos = plantGetPos(e);
    const t = plantInteractionRef.current;
    if (t.type === "drawing-pipe") {
      const snapped = plantFindSnap(pos);
      const end = constrainOrtho({ x: plantDraftPipe.x1, y: plantDraftPipe.y1 }, snapped);
      setPlantDraftPipe((d) => ({ ...d, x2: end.x, y2: end.y }));
    } else if (t.type === "moving-fixture") {
      setPlantFixtures((prev) => prev.map((f) => (f.id === t.id ? { ...f, x: pos.x - t.offX, y: pos.y - t.offY } : f)));
    } else if (t.type === "moving-note") {
      setPlantNotes((prev) => prev.map((n) => (n.id === t.id ? { ...n, x: pos.x - t.offX, y: pos.y - t.offY } : n)));
    } else if (t.type === "resizing-fixture") {
      setPlantFixtures((prev) =>
        prev.map((f) => {
          if (f.id !== t.id) return f;
          const dx = Math.abs(pos.x - f.x);
          const dy = Math.abs(pos.y - f.y);
          const newSizeW = Math.round(Math.min(160, Math.max(16, dx * 2)) / 4) * 4;
          const newSizeH = Math.round(Math.min(160, Math.max(16, dy * 2)) / 4) * 4;
          return { ...f, sizeW: newSizeW, sizeH: newSizeH };
        })
      );
    } else if (t.type === "moving-pipe-start") {
      const pipe = plantPipes.find((p) => p.id === t.id);
      const snapped = plantFindSnap(pos);
      const constrained = pipe ? constrainOrtho({ x: pipe.x2, y: pipe.y2 }, snapped) : snapped;
      setPlantPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x1: constrained.x, y1: constrained.y } : p)));
    } else if (t.type === "moving-pipe-end") {
      const pipe = plantPipes.find((p) => p.id === t.id);
      const snapped = plantFindSnap(pos);
      const constrained = pipe ? constrainOrtho({ x: pipe.x1, y: pipe.y1 }, snapped) : snapped;
      setPlantPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x2: constrained.x, y2: constrained.y } : p)));
    } else if (t.type === "moving-pipe") {
      const nx1 = snapToGrid(pos.x - t.offX);
      const ny1 = snapToGrid(pos.y - t.offY);
      setPlantPipes((prev) => prev.map((p) => (p.id === t.id ? { ...p, x1: nx1, y1: ny1, x2: nx1 + t.dx, y2: ny1 + t.dy } : p)));
    } else if (t.type === "drawing-wall") {
      const snapped = plantFindSnap(pos);
      const end = constrainOrtho({ x: plantDraftWall.x1, y: plantDraftWall.y1 }, snapped);
      setPlantDraftWall((d) => ({ ...d, x2: end.x, y2: end.y }));
    } else if (t.type === "moving-wall-start") {
      const wall = plantWalls.find((w) => w.id === t.id);
      const snapped = plantFindSnap(pos);
      const constrained = wall ? constrainOrtho({ x: wall.x2, y: wall.y2 }, snapped) : snapped;
      setPlantWalls((prev) => prev.map((w) => (w.id === t.id ? { ...w, x1: constrained.x, y1: constrained.y } : w)));
    } else if (t.type === "moving-wall-end") {
      const wall = plantWalls.find((w) => w.id === t.id);
      const snapped = plantFindSnap(pos);
      const constrained = wall ? constrainOrtho({ x: wall.x1, y: wall.y1 }, snapped) : snapped;
      setPlantWalls((prev) => prev.map((w) => (w.id === t.id ? { ...w, x2: constrained.x, y2: constrained.y } : w)));
    } else if (t.type === "moving-wall") {
      const nx1 = snapToGrid(pos.x - t.offX);
      const ny1 = snapToGrid(pos.y - t.offY);
      setPlantWalls((prev) => prev.map((w) => (w.id === t.id ? { ...w, x1: nx1, y1: ny1, x2: nx1 + t.dx, y2: ny1 + t.dy } : w)));
    }
  };

  const plantHandlePointerUp = (e) => {
    if (e && e.pointerId !== undefined) plantPointersRef.current.delete(e.pointerId);
    if (plantPointersRef.current.size < 2) plantPinchStateRef.current = null;
    const t = plantInteractionRef.current;
    if (t?.type === "drawing-pipe" && plantDraftPipe) {
      const len = Math.hypot(plantDraftPipe.x2 - plantDraftPipe.x1, plantDraftPipe.y2 - plantDraftPipe.y1);
      if (len > 10) {
        const id = nextId("pp");
        setPlantPipes((prev) => [...prev, { id, ...plantDraftPipe, kind: plantPipeKind, material: "copper", diameter: 22 }]);
      }
      setPlantDraftPipe(null);
    }
    if (t?.type === "drawing-wall" && plantDraftWall) {
      const len = Math.hypot(plantDraftWall.x2 - plantDraftWall.x1, plantDraftWall.y2 - plantDraftWall.y1);
      if (len > 10) {
        const id = nextId("pw");
        setPlantWalls((prev) => [...prev, { id, ...plantDraftWall }]);
      }
      setPlantDraftWall(null);
    }
    plantInteractionRef.current = null;
  };

  const plantDeleteSelection = () => {
    if (!plantSelection) return;
    if (plantSelection.type === "fixture") setPlantFixtures((prev) => prev.filter((f) => f.id !== plantSelection.id));
    if (plantSelection.type === "pipe") setPlantPipes((prev) => prev.filter((p) => p.id !== plantSelection.id));
    if (plantSelection.type === "wall") setPlantWalls((prev) => prev.filter((w) => w.id !== plantSelection.id));
    if (plantSelection.type === "note") setPlantNotes((prev) => prev.filter((n) => n.id !== plantSelection.id));
    setPlantSelection(null);
  };

  const plantSetNoteText = (text) => {
    setPlantNotes((prev) => prev.map((n) => (n.id === plantSelection.id ? { ...n, text } : n)));
  };

  const plantSetFixtureOutput = (value) => {
    setPlantFixtures((prev) => prev.map((f) => (f.id === plantSelection.id ? { ...f, output: value } : f)));
  };

  const plantSetFixtureUnit = (unit) => {
    setPlantFixtures((prev) =>
      prev.map((f) => {
        if (f.id !== plantSelection.id) return f;
        const num = Number(f.output);
        if (f.output === "" || Number.isNaN(num)) return { ...f, unit };
        const converted = f.unit === unit ? num : f.unit === "kW" ? num * KW_TO_BTU : num / KW_TO_BTU;
        const rounded = unit === "kW" ? Math.round(converted * 100) / 100 : Math.round(converted);
        return { ...f, unit, output: rounded };
      })
    );
  };

  const plantSetPipeKind = (kind) => {
    setPlantPipes((prev) => prev.map((p) => (p.id === plantSelection.id ? { ...p, kind } : p)));
  };

  const plantSetPipeDiameter = (size) => {
    setPlantPipes((prev) => prev.map((p) => (p.id === plantSelection.id ? { ...p, diameter: size } : p)));
  };

  const plantSetPipeMaterial = (material) => {
    setPlantPipes((prev) =>
      prev.map((p) => {
        if (p.id !== plantSelection.id) return p;
        const sizes = material === "steel" ? STEEL_SIZES : COPPER_SIZES;
        const validSize = sizes.includes(p.diameter) ? p.diameter : sizes[1] || sizes[0];
        return { ...p, material, diameter: validSize };
      })
    );
  };

  const plantClearAll = () => {
    setPlantFixtures([]);
    setPlantPipes([]);
    setPlantWalls([]);
    setPlantNotes([]);
    setPlantSelection(null);
    setPlantConfirmClear(false);
  };

  const plantSelectedFixture = plantSelection?.type === "fixture" ? plantFixtures.find((f) => f.id === plantSelection.id) : null;
  const plantSelectedPipe = plantSelection?.type === "pipe" ? plantPipes.find((p) => p.id === plantSelection.id) : null;
  const plantSelectedWall = plantSelection?.type === "wall" ? plantWalls.find((w) => w.id === plantSelection.id) : null;
  const plantSelectedNote = plantSelection?.type === "note" ? plantNotes.find((n) => n.id === plantSelection.id) : null;

  const deleteSelection = () => {
    if (!selection) return;
    if (selection.type === "room") setRooms((prev) => prev.filter((r) => r.id !== selection.id));
    if (selection.type === "fixture") setFixtures((prev) => prev.filter((f) => f.id !== selection.id));
    if (selection.type === "pipe") setPipes((prev) => prev.filter((p) => p.id !== selection.id));
    if (selection.type === "ufh") setUfhZones((prev) => prev.filter((z) => z.id !== selection.id));
    if (selection.type === "note") setNotes((prev) => prev.filter((n) => n.id !== selection.id));
    setSelection(null);
  };

  const setNoteText = (text) => {
    setNotes((prev) => prev.map((n) => (n.id === selection.id ? { ...n, text } : n)));
  };

  const renameRoom = (label) => {
    setRooms((prev) => prev.map((r) => (r.id === selection.id ? { ...r, label } : r)));
  };

  const setFixtureOutput = (value) => {
    setFixtures((prev) => prev.map((f) => (f.id === selection.id ? { ...f, output: value } : f)));
  };

  const setFixtureUnit = (unit) => {
    setFixtures((prev) =>
      prev.map((f) => {
        if (f.id !== selection.id) return f;
        const num = Number(f.output);
        if (f.output === "" || Number.isNaN(num)) return { ...f, unit };
        const converted = f.unit === unit ? num : f.unit === "kW" ? num * KW_TO_BTU : num / KW_TO_BTU;
        const rounded = unit === "kW" ? Math.round(converted * 100) / 100 : Math.round(converted);
        return { ...f, unit, output: rounded };
      })
    );
  };

  const setUfhOutput = (value) => {
    setUfhZones((prev) => prev.map((z) => (z.id === selection.id ? { ...z, output: value } : z)));
  };

  const setUfhUnit = (unit) => {
    setUfhZones((prev) =>
      prev.map((z) => {
        if (z.id !== selection.id) return z;
        const num = Number(z.output);
        if (z.output === "" || Number.isNaN(num)) return { ...z, unit };
        const converted = z.unit === unit ? num : z.unit === "kW" ? num * KW_TO_BTU : num / KW_TO_BTU;
        const rounded = unit === "kW" ? Math.round(converted * 100) / 100 : Math.round(converted);
        return { ...z, unit, output: rounded };
      })
    );
  };

  const setPipeKindFor = (kind) => {
    setPipes((prev) => prev.map((p) => (p.id === selection.id ? { ...p, kind } : p)));
  };

  const clearAll = () => {
    setRooms([]);
    setFixtures([]);
    setPipes([]);
    setUfhZones([]);
    setNotes([]);
    setSelection(null);
    setConfirmClear(false);
  };

  const saveProject = () => {
    const data = {
      version: 1,
      project,
      heatingCounts,
      metersPerGrid,
      rooms,
      fixtures,
      pipes,
      ufhZones,
      notes,
      plantFixtures,
      plantPipes,
      plantWalls,
      plantNotes,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = (project.name || "project").trim().replace(/[^a-z0-9\-_ ]/gi, "").replace(/\s+/g, "-") || "project";
    a.download = `${safeName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const loadProject = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.project) setProject(data.project);
        if (data.heatingCounts) setHeatingCounts(data.heatingCounts);
        if (typeof data.metersPerGrid === "number") setMetersPerGrid(data.metersPerGrid);
        setRooms(data.rooms || []);
        setFixtures(data.fixtures || []);
        setPipes(data.pipes || []);
        setUfhZones(data.ufhZones || []);
        setNotes(data.notes || []);
        setPlantFixtures(data.plantFixtures || []);
        setPlantPipes(data.plantPipes || []);
        setPlantWalls(data.plantWalls || []);
        setPlantNotes(data.plantNotes || []);
        setSelection(null);
        setPlantSelection(null);
        setLoadError(null);
      } catch (err) {
        setLoadError("Could not read this file — it may not be a valid saved project.");
      }
    };
    reader.readAsText(file);
  };

  const handleLoadFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) loadProject(file);
    e.target.value = "";
  };

  const startAddWing = () => {
    if (!selection || selection.type !== "room") return;
    setAddWingTargetId(selection.id);
    setMode("addwing");
  };

  const removeActiveWing = () => {
    if (!selection || selection.type !== "room") return;
    setRooms((prev) =>
      prev.map((room) => {
        if (room.id !== selection.id || room.rects.length <= 1) return room;
        return { ...room, rects: room.rects.filter((_, idx) => idx !== selection.rectIndex) };
      })
    );
    setSelection((sel) => (sel ? { ...sel, rectIndex: 0 } : sel));
  };

  const selectedRoom = selection?.type === "room" ? rooms.find((r) => r.id === selection.id) : null;
  const selectedRoomRect = selectedRoom ? selectedRoom.rects[selection.rectIndex] : null;
  const selectedFixture = selection?.type === "fixture" ? fixtures.find((f) => f.id === selection.id) : null;
  const selectedPipe = selection?.type === "pipe" ? pipes.find((p) => p.id === selection.id) : null;
  const selectedUfh = selection?.type === "ufh" ? ufhZones.find((z) => z.id === selection.id) : null;
  const selectedNote = selection?.type === "note" ? notes.find((n) => n.id === selection.id) : null;
  const metersPerUnit = metersPerGrid / GRID;

  const gridLines = [];
  for (let x = 0; x <= VB_W; x += GRID) {
    const bold = x % (GRID * 5) === 0;
    gridLines.push(<line key={`gx${x}`} x1={x} y1={0} x2={x} y2={VB_H} stroke={bold ? GRID_LINE_BOLD : GRID_LINE} strokeWidth={bold ? 1 : 0.6} />);
  }
  for (let y = 0; y <= VB_H; y += GRID) {
    const bold = y % (GRID * 5) === 0;
    gridLines.push(<line key={`gy${y}`} x1={0} y1={y} x2={VB_W} y2={y} stroke={bold ? GRID_LINE_BOLD : GRID_LINE} strokeWidth={bold ? 1 : 0.6} />);
  }

  if (view === "disclosure") {
    return (
      <div
        className="flex items-center justify-center w-full font-sans text-sm p-4"
        style={{ backgroundColor: CANVAS_BG, height: "100dvh", minHeight: "100vh" }}
      >
        <div
          className="w-full flex flex-col gap-4 rounded p-5 border overflow-y-auto"
          style={{ backgroundColor: PAPER, color: INK, borderColor: "#D9D2C2", maxWidth: 520, maxHeight: "92vh" }}
        >
          <div className="flex justify-center">
            <Logo size={72} />
          </div>
          <div className="text-center -mt-2">
            <div className="text-sm font-semibold">Pipework Schematic and Plant Room Designer</div>
          </div>
          <div>
            <div className="text-xs tracking-widest uppercase opacity-60 font-mono">Before you continue</div>
            <div className="text-lg font-semibold">Terms of use</div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Ownership</div>
            <div className="text-sm opacity-80">
              This application and its contents are the property of{" "}
              <strong>PipeDreamsApp</strong>. Unauthorised copying, distribution, or
              use of this app is not permitted.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Data &amp; privacy</div>
            <div className="text-sm opacity-80">
              This app has no backend, database, or server that your project data is sent to or
              stored on. No personal or client data is collected or transmitted by this program.
              Everything you draw or enter exists only in your browser's memory for that session,
              and is lost if you close or refresh the page unless you explicitly save a project
              file to your own device yourself. (Note: the app's own files are delivered to your
              browser by a web host, the same way any website is — that hosting is separate from,
              and does not involve, your project data.)
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Calculations &amp; figures</div>
            <div className="text-sm opacity-80">
              Any measurements, sizes, or figures shown (dimensions, pipe sizes, areas, stated
              outputs, etc.) are provided for quick reference only. They are not a substitute for
              proper design calculation and must be independently checked, verified, and confirmed
              by a competent person before being relied upon for any installation or specification.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Not professional advice</div>
            <div className="text-sm opacity-80">
              This app is a drafting and reference tool only. It does not provide professional
              engineering, design, or safety advice, and does not replace the judgement of a
              suitably qualified and certified person.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Your compliance responsibility</div>
            <div className="text-sm opacity-80">
              Using this app does not remove your obligation to comply with all applicable
              Building Regulations, British and European standards, and manufacturer instructions.
              Gas work must only be carried out by a Gas Safe registered engineer. Nothing in this
              app substitutes for required certifications (e.g. Gas Safe, G3 unvented cylinder
              competency, F-Gas), which remain your responsibility to hold and apply correctly.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">No warranty</div>
            <div className="text-sm opacity-80">
              This app is provided "as is" and "as available," without warranties of any kind,
              express or implied, including as to accuracy, fitness for a particular purpose, or
              that it is error-free or uninterrupted.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Limitation of liability</div>
            <div className="text-sm opacity-80">
              To the fullest extent permitted by law, PipeDreamsApp accepts no
              liability for any loss, damage, injury, or cost — direct, indirect, or consequential
              — arising from use of this app or reliance on anything it produces.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Intellectual property</div>
            <div className="text-sm opacity-80">
              All rights in the app itself remain with PipeDreamsApp. Using the app
              does not grant you any ownership or licence to copy, redistribute, or reverse-engineer
              the software.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Your data and backups</div>
            <div className="text-sm opacity-80">
              Since no data is stored on any server, you are responsible for saving and backing up
              your own project files. PipeDreamsApp accepts no liability for lost or
              corrupted files.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Changes to these terms</div>
            <div className="text-sm opacity-80">
              These terms and the app itself may be updated at any time without prior notice.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-sm font-semibold">Governing law</div>
            <div className="text-sm opacity-80">
              These terms are governed by the laws of [England and Wales]. If any part of these
              terms is found unenforceable, the remainder will continue to apply in full.
            </div>
          </div>

          <button
            onClick={() => setView("setup")}
            className="flex items-center justify-center gap-2 py-2.5 rounded text-white font-medium mt-2"
            style={{ backgroundColor: INK }}
          >
            I Understand and Agree <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  if (view === "setup") {
    return (
      <div
        className="flex items-center justify-center w-full font-sans text-sm p-4"
        style={{ backgroundColor: CANVAS_BG, height: "100dvh", minHeight: "100vh" }}
      >
        <div
          className="w-full flex flex-col gap-5 rounded p-5 border overflow-y-auto"
          style={{ backgroundColor: PAPER, color: INK, borderColor: "#D9D2C2", maxWidth: 480, maxHeight: "92vh" }}
        >
          <div className="flex justify-center">
            <Logo size={60} />
          </div>
          <div>
            <div className="text-xs tracking-widest uppercase opacity-60 font-mono">New project</div>
            <div className="text-lg font-semibold">Heating system design data</div>
            <div className="text-xs opacity-60 mt-1">
              These set the basics for the design canvas.
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Project title</label>
            <input
              value={project.name}
              onChange={(e) => updateProject({ name: e.target.value })}
              placeholder="e.g. 14 Elm Street"
              className="w-full border rounded px-2 py-1.5 text-sm bg-white"
              style={{ borderColor: "#D9D2C2" }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Drawing scale</label>
            <div className="flex-1" style={{ maxWidth: 160 }}>
              <label className="text-xs opacity-60 font-mono">m / grid square</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={metersPerGrid}
                onChange={(e) => setMetersPerGrid(Number(e.target.value) || 0)}
                className="w-full border rounded px-2 py-1 text-sm bg-white"
                style={{ borderColor: "#D9D2C2" }}
              />
            </div>
            <div className="text-xs opacity-60">Sets how room and pipe dimensions are labelled on the canvas.</div>
          </div>

          <button
            onClick={() => {
              generateInitialLayout();
              setView("canvas");
            }}
            className="flex items-center justify-center gap-2 py-2.5 rounded text-white font-medium"
            style={{ backgroundColor: INK }}
          >
            Start designing <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  if (view === "plant") {
    const plantGridLines = [];
    for (let x = 0; x <= VB_W; x += GRID) {
      const bold = x % (GRID * 5) === 0;
      plantGridLines.push(<line key={`pgx${x}`} x1={x} y1={0} x2={x} y2={VB_H} stroke={bold ? GRID_LINE_BOLD : GRID_LINE} strokeWidth={bold ? 1 : 0.6} />);
    }
    for (let y = 0; y <= VB_H; y += GRID) {
      const bold = y % (GRID * 5) === 0;
      plantGridLines.push(<line key={`pgy${y}`} x1={0} y1={y} x2={VB_W} y2={y} stroke={bold ? GRID_LINE_BOLD : GRID_LINE} strokeWidth={bold ? 1 : 0.6} />);
    }

    return (
      <div className="flex flex-col w-full font-sans text-sm" style={{ backgroundColor: CANVAS_BG, height: "100dvh", minHeight: "100vh" }}>
        <style>{PRINT_STYLES}</style>
        <input ref={loadFileInputRef} type="file" accept=".json,application/json" onChange={handleLoadFileChange} style={{ display: "none" }} />
        {/* Top bar */}
        <div
          className="no-print flex items-center justify-between gap-3 px-3 py-2 border-b flex-shrink-0"
          style={{ backgroundColor: PAPER, color: INK, borderColor: "#D9D2C2" }}
        >
          <div className="flex items-center gap-3 font-mono text-xs">
            <Logo size={26} />
            <span className="text-sm font-semibold font-sans">Plant Room Designer</span>
            <span className="opacity-60">Wall elevation view</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={saveProject} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Save project (.json)">
              <Download size={13} />
            </button>
            <button onClick={() => loadFileInputRef.current && loadFileInputRef.current.click()} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Load project">
              <Upload size={13} />
            </button>
            <button onClick={() => window.print()} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Print / Save as PDF">
              <Printer size={13} />
            </button>
          </div>
        </div>
        {/* Mode switcher */}
        <div className="no-print flex flex-shrink-0" style={{ borderBottom: "1px solid #D9D2C2" }}>
          <button
            onClick={() => setView("canvas")}
            className="flex-1 py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            style={{ backgroundColor: PAPER, color: INK }}
          >
            <Square size={15} /> Floor Plan
          </button>
          <button
            onClick={() => setView("plant")}
            className="flex-1 py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            style={{ backgroundColor: INK, color: PAPER }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24">
              <path d={WRENCH_PATH} fill={PAPER} />
            </svg>
            Plant Room
          </button>
        </div>
        {loadError && (
          <div className="no-print px-3 py-1.5 text-xs" style={{ backgroundColor: "#FDEDEC", color: "#C9584A" }}>
            {loadError}
          </div>
        )}

        <div className="flex flex-col md:flex-row flex-1 min-h-0">
          {/* Toolbar */}
          <div
            className="no-print order-2 md:order-1 flex flex-col gap-4 p-3 md:w-72 max-h-72 md:max-h-full md:h-full flex-shrink-0 overflow-y-auto border-t md:border-t-0 md:border-r"
            style={{ backgroundColor: PAPER, color: INK, borderColor: "#D9D2C2" }}
          >
            <button
              onClick={() => setToolbarCollapsed((v) => !v)}
              className="flex items-center justify-between w-full"
            >
              <span className="text-xs tracking-widest uppercase opacity-60 font-mono">Tools</span>
              {toolbarCollapsed ? <ChevronDown size={16} color={INK} /> : <ChevronUp size={16} color={INK} />}
            </button>
            {!toolbarCollapsed && (
              <>
            <div className="flex gap-2 flex-wrap">
              {[
                { id: "select", icon: MousePointer2, label: "Select" },
                { id: "wall", icon: Minus, label: "Wall/Floor" },
                { id: "pipe", icon: PenTool, label: "Pipe" },
                { id: "note", icon: StickyNote, label: "Note" },
              ].map((tool) => (
                <button
                  key={tool.id}
                  onClick={() => {
                    setPlantMode(tool.id);
                    setPlantFixtureType(null);
                  }}
                  className="flex-1 flex flex-col items-center gap-1 py-2 rounded border"
                  style={{
                    borderColor: plantMode === tool.id ? AMBER : "#D9D2C2",
                    backgroundColor: plantMode === tool.id ? "#FCEEDD" : "transparent",
                  }}
                >
                  <tool.icon size={18} color={INK} />
                  <span className="text-xs">{tool.label}</span>
                </button>
              ))}
            </div>

            {plantMode === "pipe" && (
              <div className="grid grid-cols-2 gap-2">
                {Object.keys(PIPE_KIND_COLOR).map((k) => (
                  <button
                    key={k}
                    onClick={() => setPlantPipeKind(k)}
                    className="py-1.5 rounded border text-xs font-mono"
                    style={{
                      borderColor: plantPipeKind === k ? PIPE_KIND_COLOR[k] : "#D9D2C2",
                      color: plantPipeKind === k ? PIPE_KIND_COLOR[k] : INK,
                    }}
                  >
                    — {PIPE_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            )}

            {/* Fixtures palette */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs tracking-widest uppercase opacity-60 font-mono">Fixtures &amp; fittings</div>
                <div className="text-xs font-mono opacity-70">
                  {plantMode === "fixture" && plantFixtureType ? PLANT_FIXTURES.find((f) => f.id === plantFixtureType)?.label : "\u00A0"}
                </div>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {PLANT_FIXTURES.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      setPlantMode("fixture");
                      setPlantFixtureType(f.id);
                    }}
                    title={f.label}
                    className="flex items-center justify-center rounded border flex-shrink-0"
                    style={{
                      width: 40,
                      height: 40,
                      borderColor: plantMode === "fixture" && plantFixtureType === f.id ? AMBER : "#D9D2C2",
                      backgroundColor: plantMode === "fixture" && plantFixtureType === f.id ? "#FCEEDD" : "transparent",
                    }}
                  >
                    <FixtureGlyph type={f.id} size={24} stroke={INK} />
                  </button>
                ))}
              </div>
            </div>

            {/* Properties */}
            <div className="pt-2 border-t" style={{ borderColor: "#D9D2C2" }}>
              <div className="text-xs tracking-widest uppercase opacity-60 font-mono mb-2">Selected</div>
              {!plantSelection && <div className="text-xs opacity-50">Nothing selected</div>}
              {plantSelectedFixture && (
                <div className="flex flex-col gap-2">
                  <div className="text-sm">{PLANT_FIXTURES.find((f) => f.id === plantSelectedFixture.type)?.label}</div>
                  <div className="text-xs opacity-60">Drag the amber corner handle — horizontal drag sets width, vertical drag sets height, independently.</div>
                  {OUTPUT_CAPABLE.includes(plantSelectedFixture.type) && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Stated output</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          value={plantSelectedFixture.output}
                          onChange={(e) => plantSetFixtureOutput(e.target.value)}
                          placeholder="0"
                          className="w-full border rounded px-2 py-1 text-sm bg-white"
                          style={{ borderColor: "#D9D2C2" }}
                        />
                        <div className="flex rounded border overflow-hidden flex-shrink-0" style={{ borderColor: "#D9D2C2" }}>
                          {["kW", "BTU"].map((u) => (
                            <button
                              key={u}
                              onClick={() => plantSetFixtureUnit(u)}
                              className="px-2 py-1 text-xs font-mono"
                              style={{ backgroundColor: plantSelectedFixture.unit === u ? AMBER : "transparent", color: INK }}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  <button onClick={plantDeleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
              {plantSelectedPipe && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Pipe type</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.keys(PIPE_KIND_COLOR).map((k) => (
                      <button
                        key={k}
                        onClick={() => plantSetPipeKind(k)}
                        className="py-1.5 rounded border text-xs font-mono"
                        style={{
                          borderColor: plantSelectedPipe.kind === k ? PIPE_KIND_COLOR[k] : "#D9D2C2",
                          color: plantSelectedPipe.kind === k ? PIPE_KIND_COLOR[k] : INK,
                          backgroundColor: plantSelectedPipe.kind === k ? "#FCEEDD" : "transparent",
                        }}
                      >
                        {PIPE_KIND_LABEL[k]}
                      </button>
                    ))}
                  </div>
                  <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Pipe material</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {["copper", "steel"].map((m) => (
                      <button
                        key={m}
                        onClick={() => plantSetPipeMaterial(m)}
                        className="py-1.5 rounded border text-xs font-mono capitalize"
                        style={{
                          borderColor: (plantSelectedPipe.material || "copper") === m ? AMBER : "#D9D2C2",
                          backgroundColor: (plantSelectedPipe.material || "copper") === m ? "#FCEEDD" : "transparent",
                          color: INK,
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Pipe diameter</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {((plantSelectedPipe.material || "copper") === "steel" ? STEEL_SIZES : COPPER_SIZES).map((size) => (
                      <button
                        key={size}
                        onClick={() => plantSetPipeDiameter(size)}
                        className="py-1.5 rounded border text-xs font-mono"
                        style={{
                          borderColor: (plantSelectedPipe.diameter || 22) === size ? AMBER : "#D9D2C2",
                          backgroundColor: (plantSelectedPipe.diameter || 22) === size ? "#FCEEDD" : "transparent",
                          color: INK,
                        }}
                      >
                        {(plantSelectedPipe.material || "copper") === "steel" ? `DN${size}` : `${size}mm`}
                      </button>
                    ))}
                  </div>
                  <button onClick={plantDeleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                    <Trash2 size={14} /> Delete pipe run
                  </button>
                </div>
              )}
              {plantSelectedWall && (
                <div className="flex flex-col gap-2">
                  <div className="text-sm">Wall / floor line</div>
                  <div className="text-xs font-mono opacity-60">
                    {(Math.hypot(plantSelectedWall.x2 - plantSelectedWall.x1, plantSelectedWall.y2 - plantSelectedWall.y1) * metersPerUnit).toFixed(2)}m
                  </div>
                  <button onClick={plantDeleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                    <Trash2 size={14} /> Delete line
                  </button>
                </div>
              )}
              {plantSelectedNote && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Caption text</label>
                  <textarea
                    value={plantSelectedNote.text}
                    onChange={(e) => plantSetNoteText(e.target.value)}
                    rows={3}
                    className="w-full border rounded px-2 py-1.5 text-sm bg-white"
                    style={{ borderColor: "#D9D2C2" }}
                  />
                  <button onClick={plantDeleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                    <Trash2 size={14} /> Delete note
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-auto pt-2 border-t" style={{ borderColor: "#D9D2C2" }}>
              {!plantConfirmClear ? (
                <button onClick={() => setPlantConfirmClear(true)} className="flex items-center gap-2 text-xs opacity-70">
                  <RotateCcw size={14} /> Clear board
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span>Clear everything?</span>
                  <button onClick={plantClearAll} className="px-2 py-1 rounded text-white" style={{ backgroundColor: "#C9584A" }}>
                    Yes
                  </button>
                  <button onClick={() => setPlantConfirmClear(false)} className="px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }}>
                    <X size={12} />
                  </button>
                </div>
              )}
            </div>
              </>
            )}
          </div>

          {/* Canvas */}
          <div className="order-1 md:order-2 flex-1 min-h-0 relative">
            <div ref={plantCanvasWrapRef} className="print-area absolute inset-0 overflow-auto" style={{ touchAction: "none" }}>
              <div className="print-only" style={{ padding: "8px 0", fontFamily: "sans-serif" }}>
                <strong>{project.name || "Untitled project"}</strong> — Plant Room
              </div>
              <svg
                ref={plantSvgRef}
                viewBox={`0 0 ${VB_W} ${VB_H}`}
                width={VB_W * plantZoom}
                height={VB_H * plantZoom}
                style={{ display: "block", cursor: plantMode === "select" ? "default" : "crosshair" }}
                onPointerDown={plantHandlePointerDown}
                onPointerMove={plantHandlePointerMove}
                onPointerUp={plantHandlePointerUp}
                onPointerCancel={plantHandlePointerUp}
              >
                <defs>
                  <mask id="plantPipeMask" maskUnits="userSpaceOnUse" x="0" y="0" width={VB_W} height={VB_H}>
                    <rect x="0" y="0" width={VB_W} height={VB_H} fill="white" />
                    {plantFixtures.map((f) => (
                      <ellipse key={f.id} cx={f.x} cy={f.y} rx={((f.sizeW || f.size || 36) / 2) * 0.32} ry={((f.sizeH || f.size || 36) / 2) * 0.32} fill="black" />
                    ))}
                  </mask>
                </defs>
                <rect x="0" y="0" width={VB_W} height={VB_H} fill={CANVAS_BG} />
                {plantGridLines}
                {/* Wall baseline for visual context */}
                <line x1="0" y1={VB_H - 40} x2={VB_W} y2={VB_H - 40} stroke={INK} strokeWidth="2" opacity="0.35" />
                <text x="10" y={VB_H - 46} fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.45">
                  floor line
                </text>

                {/* Walls / floor lines */}
                {plantWalls.map((w) => {
                  const sel = plantSelection?.type === "wall" && plantSelection.id === w.id;
                  const lengthM = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * metersPerUnit;
                  const midX = (w.x1 + w.x2) / 2;
                  const midY = (w.y1 + w.y2) / 2;
                  return (
                    <g key={w.id}>
                      <line
                        x1={w.x1}
                        y1={w.y1}
                        x2={w.x2}
                        y2={w.y2}
                        stroke={sel ? AMBER : INK}
                        strokeWidth={sel ? 6 : 5}
                        strokeLinecap="square"
                        opacity={sel ? 0.9 : 0.55}
                      />
                      {sel && (
                        <text x={midX} y={midY - 10} textAnchor="middle" fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.7">
                          {`${lengthM.toFixed(1)}m`}
                        </text>
                      )}
                    </g>
                  );
                })}
                {plantDraftWall && (
                  <line
                    x1={plantDraftWall.x1}
                    y1={plantDraftWall.y1}
                    x2={plantDraftWall.x2}
                    y2={plantDraftWall.y2}
                    stroke={AMBER}
                    strokeWidth={5}
                    strokeDasharray="6 4"
                  />
                )}

                {/* Pipes */}
                <g mask="url(#plantPipeMask)">
                {plantPipes.map((p) => {
                  const sel = plantSelection?.type === "pipe" && plantSelection.id === p.id;
                  const color = PIPE_KIND_COLOR[p.kind] || FLOW;
                  const midX = (p.x1 + p.x2) / 2;
                  const midY = (p.y1 + p.y2) / 2;
                  const baseWidth = 3.2;
                  const sizeLabel = p.material === "steel" ? `DN${p.diameter || 15}` : `${p.diameter || 22}mm`;
                  return (
                    <g key={p.id}>
                      <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={color} strokeWidth={sel ? baseWidth + 2 : baseWidth} strokeLinecap="round" opacity={sel ? 1 : 0.9} />
                      <text x={midX} y={midY - baseWidth - 4} textAnchor="middle" fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.75">
                        {sizeLabel}
                      </text>
                    </g>
                  );
                })}
                </g>
                {plantDraftPipe && (
                  <line
                    x1={plantDraftPipe.x1}
                    y1={plantDraftPipe.y1}
                    x2={plantDraftPipe.x2}
                    y2={plantDraftPipe.y2}
                    stroke={PIPE_KIND_COLOR[plantPipeKind] || FLOW}
                    strokeWidth={3}
                    strokeDasharray="5 5"
                  />
                )}

                {/* Fixtures */}
                {plantFixtures.map((f) => {
                  const sel = plantSelection?.type === "fixture" && plantSelection.id === f.id;
                  const sizeW = f.sizeW || f.size || 36;
                  const sizeH = f.sizeH || f.size || 36;
                  const outputLabel = OUTPUT_CAPABLE.includes(f.type) ? formatOutput(f.output, f.unit) : null;
                  return (
                    <g key={f.id}>
                      <g transform={`translate(${f.x - sizeW / 2}, ${f.y - sizeH / 2})`}>
                        <FixtureGlyph type={f.type} width={sizeW} height={sizeH} stroke={INK} />
                      </g>
                      {sel && (
                        <circle
                          cx={f.x + sizeW / 2 + 6}
                          cy={f.y + sizeH / 2 + 6}
                          r={7}
                          fill={AMBER}
                          stroke={CANVAS_BG}
                          strokeWidth={2}
                        />
                      )}
                      {outputLabel && (
                        <text x={f.x} y={f.y + sizeH / 2 + 16} textAnchor="middle" fill={AMBER} fontSize="11" fontFamily="ui-monospace, monospace">
                          {outputLabel}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Notes / captions */}
                {plantNotes.map((n) => {
                  const sel = plantSelection?.type === "note" && plantSelection.id === n.id;
                  const lines = (n.text || "").split("\n");
                  const lineHeight = 14;
                  const padX = 6;
                  const padY = 6;
                  const longest = Math.max(...lines.map((l) => l.length), 1);
                  const boxW = Math.max(50, longest * 6.4 + padX * 2);
                  const boxH = lines.length * lineHeight + padY * 2;
                  return (
                    <g key={n.id}>
                      <rect
                        x={n.x}
                        y={n.y}
                        width={boxW}
                        height={boxH}
                        fill="rgba(247,242,231,0.92)"
                        stroke={sel ? AMBER : "#D9D2C2"}
                        strokeWidth={sel ? 2 : 1}
                        rx={3}
                      />
                      {lines.map((line, i) => (
                        <text key={i} x={n.x + padX} y={n.y + padY + (i + 1) * lineHeight - 4} fill={INK} fontSize="12" fontFamily="ui-monospace, monospace">
                          {line}
                        </text>
                      ))}
                    </g>
                  );
                })}
              </svg>
              <div className="print-only" style={{ marginTop: 12, fontFamily: "sans-serif", borderTop: "1px solid #ccc", paddingTop: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>Fixtures &amp; fittings</div>
                {[...new Set(plantFixtures.map((f) => f.type))].map((type) => (
                  <div key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 16, marginBottom: 6 }}>
                    <FixtureGlyph type={type} size={18} stroke={INK} />
                    <span style={{ fontSize: 10 }}>{PLANT_FIXTURES.find((f) => f.id === type)?.label || type}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Legend */}
            <div
              className="absolute bottom-3 left-3 flex gap-1.5 px-2 py-1 rounded font-mono border flex-wrap"
              style={{ backgroundColor: "rgba(247,242,231,0.92)", color: INK, borderColor: "#D9D2C2", maxWidth: 200, fontSize: "9px" }}
            >
              {Object.keys(PIPE_KIND_COLOR).map((k) => (
                <div key={k} className="flex items-center gap-1">
                  <span style={{ width: 10, height: 2, backgroundColor: PIPE_KIND_COLOR[k], display: "inline-block" }} /> {PIPE_KIND_LABEL[k]}
                </div>
              ))}
            </div>

            {/* Zoom HUD */}
            <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded border overflow-hidden" style={{ backgroundColor: "rgba(247,242,231,0.95)", borderColor: "#D9D2C2" }}>
              <button onClick={plantZoomOut} className="p-2" aria-label="Zoom out">
                <ZoomOut size={16} color={INK} />
              </button>
              <button onClick={() => setPlantZoom(1)} className="px-2 text-xs font-mono" style={{ color: INK, minWidth: 42 }}>
                {Math.round(plantZoom * 100)}%
              </button>
              <button onClick={plantZoomIn} className="p-2" aria-label="Zoom in">
                <ZoomIn size={16} color={INK} />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col w-full font-sans text-sm"
      style={{ backgroundColor: CANVAS_BG, height: "100dvh", minHeight: "100vh" }}
    >
      <style>{PRINT_STYLES}</style>
      <input ref={loadFileInputRef} type="file" accept=".json,application/json" onChange={handleLoadFileChange} style={{ display: "none" }} />
      {/* Project summary bar */}
      <div
        className="no-print flex items-center justify-between gap-3 px-3 py-2 border-b flex-shrink-0 overflow-x-auto"
        style={{ backgroundColor: PAPER, color: INK, borderColor: "#D9D2C2" }}
      >
        <div className="flex items-center gap-4 font-mono text-xs whitespace-nowrap">
          <Logo size={26} />
          <span className="text-sm font-semibold font-sans">{project.name || "Untitled project"}</span>
          <span className="opacity-70">{metersPerGrid}m/sq</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={saveProject} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Save project (.json)">
            <Download size={13} />
          </button>
          <button onClick={() => loadFileInputRef.current && loadFileInputRef.current.click()} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Load project">
            <Upload size={13} />
          </button>
          <button onClick={() => window.print()} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }} title="Print / Save as PDF">
            <Printer size={13} />
          </button>
          <button onClick={() => setView("setup")} className="flex items-center gap-1 text-xs px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }}>
            <Settings2 size={13} /> Edit project
          </button>
        </div>
      </div>
      {/* Mode switcher */}
      <div className="no-print flex flex-shrink-0" style={{ borderBottom: "1px solid #D9D2C2" }}>
        <button
          onClick={() => setView("canvas")}
          className="flex-1 py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          style={{ backgroundColor: INK, color: PAPER }}
        >
          <Square size={15} /> Floor Plan
        </button>
        <button
          onClick={() => setView("plant")}
          className="flex-1 py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          style={{ backgroundColor: PAPER, color: INK }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24">
            <path d={WRENCH_PATH} fill={INK} />
          </svg>
          Plant Room
        </button>
      </div>
      {loadError && (
        <div className="no-print px-3 py-1.5 text-xs" style={{ backgroundColor: "#FDEDEC", color: "#C9584A" }}>
          {loadError}
        </div>
      )}

      <div className="flex flex-col md:flex-row flex-1 min-h-0">
      {/* Toolbar / property tray */}
      <div
        className="no-print order-2 md:order-1 flex flex-col gap-4 p-3 md:w-72 max-h-72 md:max-h-full md:h-full flex-shrink-0 overflow-y-auto border-t md:border-t-0 md:border-r"
        style={{
          backgroundColor: PAPER,
          color: INK,
          borderColor: "#D9D2C2",
        }}
      >
        <button
          onClick={() => setToolbarCollapsed((v) => !v)}
          className="flex items-center justify-between w-full"
        >
          <span className="text-xs tracking-widest uppercase opacity-60 font-mono">Tools</span>
          {toolbarCollapsed ? <ChevronDown size={16} color={INK} /> : <ChevronUp size={16} color={INK} />}
        </button>
        {!toolbarCollapsed && (
          <>
        <div>
          <div className="text-xs tracking-widest uppercase opacity-60 font-mono">Layout Tool</div>
          <div className="text-lg font-semibold" style={{ color: INK }}>
            Pipe & Room Sketch
          </div>
        </div>

        {/* Tools */}
        <div className="flex gap-2 flex-wrap">
          {[
            { id: "select", icon: MousePointer2, label: "Select" },
            { id: "room", icon: Square, label: "Room" },
            { id: "ufh", icon: UfhToolIcon, label: "UFH" },
            { id: "pipe", icon: PenTool, label: "Pipe" },
            { id: "note", icon: StickyNote, label: "Note" },
          ].map((tool) => (
            <button
              key={tool.id}
              onClick={() => {
                setMode(tool.id);
                setFixtureType(null);
              }}
              className="flex-1 flex flex-col items-center gap-1 py-2 rounded border transition-colors"
              style={{
                borderColor: mode === tool.id ? AMBER : "#D9D2C2",
                backgroundColor: mode === tool.id ? "#FCEEDD" : "transparent",
              }}
            >
              <tool.icon size={18} color={INK} />
              <span className="text-xs">{tool.label}</span>
            </button>
          ))}
        </div>

        {mode === "pipe" && (
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(PIPE_KIND_COLOR).map((k) => (
              <button
                key={k}
                onClick={() => setPipeKind(k)}
                className="py-1.5 rounded border text-sm font-mono"
                style={{ borderColor: pipeKind === k ? PIPE_KIND_COLOR[k] : "#D9D2C2", color: pipeKind === k ? PIPE_KIND_COLOR[k] : INK }}
              >
                — {PIPE_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        )}

        {/* Fixtures palette */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs tracking-widest uppercase opacity-60 font-mono">Fixtures &amp; fittings</div>
            <div className="text-xs font-mono opacity-70">
              {mode === "fixture" && fixtureType ? FIXTURES.find((f) => f.id === fixtureType)?.label : "\u00A0"}
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {FIXTURES.map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setMode("fixture");
                  setFixtureType(f.id);
                }}
                title={f.label}
                className="flex items-center justify-center rounded border flex-shrink-0"
                style={{
                  width: 40,
                  height: 40,
                  borderColor: mode === "fixture" && fixtureType === f.id ? AMBER : "#D9D2C2",
                  backgroundColor: mode === "fixture" && fixtureType === f.id ? "#FCEEDD" : "transparent",
                }}
              >
                <FixtureGlyph type={f.id} size={24} stroke={INK} />
              </button>
            ))}
          </div>
        </div>

        {/* Properties */}
        <div className="pt-2 border-t" style={{ borderColor: "#D9D2C2" }}>
          <div className="text-xs tracking-widest uppercase opacity-60 font-mono mb-2">Selected</div>
          {!selection && <div className="text-sm opacity-50">Nothing selected</div>}
          {selectedRoom && selectedRoomRect && (
            <div className="flex flex-col gap-2">
              <input
                value={selectedRoom.label}
                onChange={(e) => renameRoom(e.target.value)}
                className="border rounded px-2 py-1 text-sm bg-white"
                style={{ borderColor: "#D9D2C2" }}
              />
              <div className="text-xs font-mono opacity-60">
                {selectedRoom.rects.length > 1 ? `Wing ${selection.rectIndex + 1} of ${selectedRoom.rects.length} \u2014 ` : ""}
                {(selectedRoomRect.w * metersPerUnit).toFixed(2)}m × {(selectedRoomRect.h * metersPerUnit).toFixed(2)}m
              </div>
              {selectedRoom.rects.length > 1 && (
                <div className="text-xs font-mono opacity-60">
                  {`Total floor area: ${(computeRoomAreaUnits(selectedRoom.rects) * metersPerUnit * metersPerUnit).toFixed(2)} m\u00B2`}
                </div>
              )}
              <button onClick={startAddWing} className="py-1.5 rounded border text-sm" style={{ borderColor: "#D9D2C2", color: INK }}>
                + Add wing (L / T / U shape)
              </button>
              {selectedRoom.rects.length > 1 && (
                <button onClick={removeActiveWing} className="py-1.5 rounded border text-sm" style={{ borderColor: "#D9D2C2", color: INK }}>
                  Remove this wing
                </button>
              )}
              <button onClick={deleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                <Trash2 size={14} /> Delete room
              </button>
            </div>
          )}
          {selectedFixture && (
            <div className="flex flex-col gap-2">
              <div className="text-sm">{FIXTURES.find((f) => f.id === selectedFixture.type)?.label}</div>
              {OUTPUT_CAPABLE.includes(selectedFixture.type) && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Stated output</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      inputMode="decimal"
                      value={selectedFixture.output}
                      onChange={(e) => setFixtureOutput(e.target.value)}
                      placeholder="0"
                      className="w-full border rounded px-2 py-1 text-sm bg-white"
                      style={{ borderColor: "#D9D2C2" }}
                    />
                    <div className="flex rounded border overflow-hidden shrink-0" style={{ borderColor: "#D9D2C2" }}>
                      {["kW", "BTU"].map((u) => (
                        <button
                          key={u}
                          onClick={() => setFixtureUnit(u)}
                          className="px-2 py-1 text-xs font-mono"
                          style={{
                            backgroundColor: selectedFixture.unit === u ? AMBER : "transparent",
                            color: selectedFixture.unit === u ? INK : INK,
                          }}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <button onClick={deleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                <Trash2 size={14} /> Delete fixture
              </button>
            </div>
          )}
          {selectedPipe && (
            <div className="flex flex-col gap-2">
              <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Pipe type</label>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.keys(PIPE_KIND_COLOR).map((k) => (
                  <button
                    key={k}
                    onClick={() => setPipeKindFor(k)}
                    className="py-1.5 rounded border text-xs font-mono"
                    style={{
                      borderColor: selectedPipe.kind === k ? PIPE_KIND_COLOR[k] : "#D9D2C2",
                      color: selectedPipe.kind === k ? PIPE_KIND_COLOR[k] : INK,
                      backgroundColor: selectedPipe.kind === k ? "#FCEEDD" : "transparent",
                    }}
                  >
                    {PIPE_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <button onClick={deleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                <Trash2 size={14} /> Delete pipe run
              </button>
            </div>
          )}
          {selectedUfh && (
            <div className="flex flex-col gap-2">
              <div className="text-sm">Underfloor heating zone</div>
              <div className="text-xs font-mono opacity-60">
                {(selectedUfh.w * metersPerUnit).toFixed(2)}m × {(selectedUfh.h * metersPerUnit).toFixed(2)}m
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Stated output</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={selectedUfh.output}
                    onChange={(e) => setUfhOutput(e.target.value)}
                    placeholder="0"
                    className="w-full border rounded px-2 py-1 text-sm bg-white"
                    style={{ borderColor: "#D9D2C2" }}
                  />
                  <div className="flex rounded border overflow-hidden shrink-0" style={{ borderColor: "#D9D2C2" }}>
                    {["kW", "BTU"].map((u) => (
                      <button
                        key={u}
                        onClick={() => setUfhUnit(u)}
                        className="px-2 py-1 text-xs font-mono"
                        style={{
                          backgroundColor: selectedUfh.unit === u ? AMBER : "transparent",
                          color: INK,
                        }}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <button onClick={deleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                <Trash2 size={14} /> Delete UFH zone
              </button>
            </div>
          )}
          {selectedNote && (
            <div className="flex flex-col gap-2">
              <label className="text-xs uppercase tracking-wide opacity-60 font-mono">Caption text</label>
              <textarea
                value={selectedNote.text}
                onChange={(e) => setNoteText(e.target.value)}
                rows={3}
                className="w-full border rounded px-2 py-1.5 text-sm bg-white"
                style={{ borderColor: "#D9D2C2" }}
              />
              <button onClick={deleteSelection} className="flex items-center justify-center gap-1 py-1.5 rounded text-white text-sm" style={{ backgroundColor: "#C9584A" }}>
                <Trash2 size={14} /> Delete note
              </button>
            </div>
          )}
        </div>

        {/* Drawing scale */}
        <div className="pt-2 border-t" style={{ borderColor: "#D9D2C2" }}>
          <div className="text-xs tracking-widest uppercase opacity-60 font-mono mb-2">Drawing scale</div>
          <div className="mb-1" style={{ maxWidth: 160 }}>
            <label className="text-xs opacity-60 font-mono">m / grid square</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={metersPerGrid}
              onChange={(e) => setMetersPerGrid(Number(e.target.value) || 0)}
              className="w-full border rounded px-2 py-1 text-sm bg-white"
              style={{ borderColor: "#D9D2C2" }}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="mt-auto pt-2 border-t" style={{ borderColor: "#D9D2C2" }}>
          {!confirmClear ? (
            <button onClick={() => setConfirmClear(true)} className="flex items-center gap-2 text-sm opacity-70">
              <RotateCcw size={14} /> Clear board
            </button>
          ) : (
            <div className="flex items-center gap-2 text-sm">
              <span>Clear everything?</span>
              <button onClick={clearAll} className="px-2 py-1 rounded text-white" style={{ backgroundColor: "#C9584A" }}>
                Yes
              </button>
              <button onClick={() => setConfirmClear(false)} className="px-2 py-1 rounded border" style={{ borderColor: "#D9D2C2" }}>
                <X size={12} />
              </button>
            </div>
          )}
        </div>
          </>
        )}
      </div>

      {/* Canvas */}
      <div className="order-1 md:order-2 flex-1 min-h-0 relative">
        <div ref={canvasWrapRef} className="print-area absolute inset-0 overflow-auto" style={{ touchAction: "none" }}>
          <div className="print-only" style={{ padding: "8px 0", fontFamily: "sans-serif" }}>
            <strong>{project.name || "Untitled project"}</strong> — Floor Plan
          </div>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            width={VB_W * zoom}
            height={VB_H * zoom}
            style={{ display: "block", cursor: mode === "select" ? "default" : "crosshair" }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <defs>
              <pattern id="ufhPattern" width="24" height="16" patternUnits="userSpaceOnUse">
                <path d="M0 8 Q6 0 12 8 T24 8" fill="none" stroke={INK} strokeWidth="1.2" opacity="0.45" />
              </pattern>
              <mask id="floorPipeMask" maskUnits="userSpaceOnUse" x="0" y="0" width={VB_W} height={VB_H}>
                <rect x="0" y="0" width={VB_W} height={VB_H} fill="white" />
                {fixtures.map((f) => (
                  <circle key={f.id} cx={f.x} cy={f.y} r={6} fill="black" />
                ))}
              </mask>
            </defs>
            <rect x="0" y="0" width={VB_W} height={VB_H} fill={CANVAS_BG} />
            {gridLines}

            {/* Rooms */}
            {rooms.map((room) => {
              const sel = selection?.type === "room" && selection.id === room.id;
              const activeRect = sel ? room.rects[selection.rectIndex] : null;
              const pathD = roomOutlinePathD(room.rects);
              const firstRect = room.rects[0];
              const multi = room.rects.length > 1;
              const areaM2 = (computeRoomAreaUnits(room.rects) * metersPerUnit * metersPerUnit).toFixed(2);
              return (
                <g key={room.id}>
                  <path
                    d={pathD}
                    fillRule="evenodd"
                    fill={sel ? "rgba(219,138,58,0.10)" : "rgba(22,40,61,0.03)"}
                    stroke={sel ? AMBER : INK}
                    strokeWidth={sel ? 2.5 : 1.75}
                    strokeLinejoin="round"
                  />
                  <text x={firstRect.x + 10} y={firstRect.y + 20} fill={INK} fontSize="13" fontFamily="ui-monospace, monospace" opacity="0.85">
                    {room.label}
                  </text>
                  {multi ? (
                    <text x={firstRect.x + 10} y={firstRect.y + 34} fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.55">
                      {`${areaM2} m\u00B2`}
                    </text>
                  ) : (
                    <>
                      <text
                        x={firstRect.x + firstRect.w / 2}
                        y={firstRect.y - 6}
                        textAnchor="middle"
                        fill={INK}
                        fontSize="10"
                        fontFamily="ui-monospace, monospace"
                        opacity="0.55"
                      >
                        {(firstRect.w * metersPerUnit).toFixed(2)}m
                      </text>
                      <text
                        x={firstRect.x - 6}
                        y={firstRect.y + firstRect.h / 2}
                        textAnchor="end"
                        fill={INK}
                        fontSize="10"
                        fontFamily="ui-monospace, monospace"
                        opacity="0.55"
                      >
                        {(firstRect.h * metersPerUnit).toFixed(2)}m
                      </text>
                    </>
                  )}
                  {activeRect && (
                    <>
                      {(() => {
                        const midX = activeRect.x + activeRect.w / 2;
                        const midY = activeRect.y + activeRect.h / 2;
                        return (
                          <>
                            <circle cx={midX} cy={activeRect.y} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                            <circle cx={midX} cy={activeRect.y + activeRect.h} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                            <circle cx={activeRect.x} cy={midY} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                            <circle cx={activeRect.x + activeRect.w} cy={midY} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                            <circle
                              cx={activeRect.x + activeRect.w}
                              cy={activeRect.y + activeRect.h}
                              r={13}
                              fill={AMBER}
                              stroke={CANVAS_BG}
                              strokeWidth={2}
                            />
                          </>
                        );
                      })()}
                    </>
                  )}
                </g>
              );
            })}

            {/* Underfloor heating zones */}
            {ufhZones.map((z) => {
              const sel = selection?.type === "ufh" && selection.id === z.id;
              const areaM2 = (z.w * metersPerUnit * (z.h * metersPerUnit)).toFixed(2);
              const midX = z.x + z.w / 2;
              const midY = z.y + z.h / 2;
              const outputLabel = formatOutput(z.output, z.unit);
              return (
                <g key={z.id}>
                  <rect x={z.x} y={z.y} width={z.w} height={z.h} fill="url(#ufhPattern)" />
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    fill="none"
                    stroke={sel ? AMBER : INK}
                    strokeWidth={sel ? 2.5 : 1.5}
                    strokeDasharray="5 4"
                  />
                  <text x={midX} y={midY} textAnchor="middle" fill={INK} fontSize="11" fontFamily="ui-monospace, monospace" opacity="0.75">
                    {outputLabel ? `UFH \u2022 ${outputLabel}` : "UFH"}
                  </text>
                  <text x={midX} y={midY + 15} textAnchor="middle" fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.6">
                    {`${areaM2} m\u00B2`}
                  </text>
                  {sel && (
                    <>
                      <circle cx={midX} cy={z.y} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                      <circle cx={midX} cy={z.y + z.h} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                      <circle cx={z.x} cy={midY} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                      <circle cx={z.x + z.w} cy={midY} r={9} fill={PAPER} stroke={AMBER} strokeWidth={2} />
                      <circle cx={z.x + z.w} cy={z.y + z.h} r={13} fill={AMBER} stroke={CANVAS_BG} strokeWidth={2} />
                    </>
                  )}
                </g>
              );
            })}
            {draftUfh && (
              <rect
                x={draftUfh.w < 0 ? draftUfh.x + draftUfh.w : draftUfh.x}
                y={draftUfh.h < 0 ? draftUfh.y + draftUfh.h : draftUfh.y}
                width={Math.abs(draftUfh.w)}
                height={Math.abs(draftUfh.h)}
                fill="url(#ufhPattern)"
                stroke={AMBER}
                strokeDasharray="6 4"
                strokeWidth={2}
              />
            )}

            {/* Draft room */}
            {draftRoom && (
              <rect
                x={draftRoom.w < 0 ? draftRoom.x + draftRoom.w : draftRoom.x}
                y={draftRoom.h < 0 ? draftRoom.y + draftRoom.h : draftRoom.y}
                width={Math.abs(draftRoom.w)}
                height={Math.abs(draftRoom.h)}
                fill="rgba(219,138,58,0.10)"
                stroke={AMBER}
                strokeDasharray="6 4"
                strokeWidth={2}
              />
            )}

            {/* Pipes */}
            <g mask="url(#floorPipeMask)">
            {pipes.map((p) => {
              const sel = selection?.type === "pipe" && selection.id === p.id;
              const color = PIPE_KIND_COLOR[p.kind] || FLOW;
              const lengthM = Math.hypot(p.x2 - p.x1, p.y2 - p.y1) * metersPerUnit;
              const tag = `${lengthM.toFixed(1)}m`;
              const midX = (p.x1 + p.x2) / 2;
              const midY = (p.y1 + p.y2) / 2;
              return (
                <g key={p.id}>
                  <line
                    x1={p.x1}
                    y1={p.y1}
                    x2={p.x2}
                    y2={p.y2}
                    stroke={color}
                    strokeWidth={sel ? 5 : 3.2}
                    strokeLinecap="round"
                    opacity={sel ? 1 : 0.9}
                  />
                  <text x={midX} y={midY - 8} textAnchor="middle" fill={INK} fontSize="10" fontFamily="ui-monospace, monospace" opacity="0.75">
                    {tag}
                  </text>
                </g>
              );
            })}
            </g>
            {draftPipe && (
              <line x1={draftPipe.x1} y1={draftPipe.y1} x2={draftPipe.x2} y2={draftPipe.y2} stroke={PIPE_KIND_COLOR[pipeKind] || FLOW} strokeWidth={3} strokeDasharray="5 5" />
            )}

            {/* Fixtures */}
            {fixtures.map((f) => {
              const sel = selection?.type === "fixture" && selection.id === f.id;
              const outputLabel = OUTPUT_CAPABLE.includes(f.type) ? formatOutput(f.output, f.unit) : null;
              return (
                <g key={f.id}>
                  <g transform={`translate(${f.x - 18}, ${f.y - 18})`}>
                    <FixtureGlyph type={f.type} size={36} stroke={INK} />
                  </g>
                  {outputLabel && (
                    <text x={f.x} y={f.y + 32} textAnchor="middle" fill={AMBER} fontSize="11" fontFamily="ui-monospace, monospace">
                      {outputLabel}
                    </text>
                  )}
                </g>
              );
          })}

            {/* Notes / captions */}
            {notes.map((n) => {
              const sel = selection?.type === "note" && selection.id === n.id;
              const lines = (n.text || "").split("\n");
              const lineHeight = 14;
              const padX = 6;
              const padY = 6;
              const longest = Math.max(...lines.map((l) => l.length), 1);
              const boxW = Math.max(50, longest * 6.4 + padX * 2);
              const boxH = lines.length * lineHeight + padY * 2;
              return (
                <g key={n.id}>
                  <rect
                    x={n.x}
                    y={n.y}
                    width={boxW}
                    height={boxH}
                    fill="rgba(247,242,231,0.92)"
                    stroke={sel ? AMBER : "#D9D2C2"}
                    strokeWidth={sel ? 2 : 1}
                    rx={3}
                  />
                  {lines.map((line, i) => (
                    <text key={i} x={n.x + padX} y={n.y + padY + (i + 1) * lineHeight - 4} fill={INK} fontSize="12" fontFamily="ui-monospace, monospace">
                      {line}
                    </text>
                  ))}
                </g>
              );
            })}
          </svg>
          <div className="print-only" style={{ marginTop: 12, fontFamily: "sans-serif", borderTop: "1px solid #ccc", paddingTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>Fixtures &amp; fittings</div>
            {[...new Set(fixtures.map((f) => f.type))].map((type) => (
              <div key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 16, marginBottom: 6 }}>
                <FixtureGlyph type={type} size={18} stroke={INK} />
                <span style={{ fontSize: 10 }}>{FIXTURES.find((f) => f.id === type)?.label || type}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div
          className="absolute bottom-3 left-3 flex gap-1.5 px-2 py-1 rounded font-mono border flex-wrap"
          style={{ backgroundColor: "rgba(247,242,231,0.92)", color: INK, borderColor: "#D9D2C2", maxWidth: 200, fontSize: "9px" }}
        >
          {Object.keys(PIPE_KIND_COLOR).map((k) => (
            <div key={k} className="flex items-center gap-1">
              <span style={{ width: 10, height: 2, backgroundColor: PIPE_KIND_COLOR[k], display: "inline-block" }} /> {PIPE_KIND_LABEL[k]}
            </div>
          ))}
        </div>

        {/* Zoom HUD */}
        <div
          className="absolute bottom-3 right-3 flex items-center gap-1 rounded border overflow-hidden"
          style={{ backgroundColor: "rgba(247,242,231,0.95)", borderColor: "#D9D2C2" }}
        >
          <button onClick={zoomOut} className="p-2" aria-label="Zoom out">
            <ZoomOut size={16} color={INK} />
          </button>
          <button onClick={zoomReset} className="px-2 text-xs font-mono" style={{ color: INK, minWidth: 42 }}>
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={zoomIn} className="p-2" aria-label="Zoom in">
            <ZoomIn size={16} color={INK} />
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
