/**
 * Dynamic, reversible layout expansion for `<svg>` containers with embedded HTML `<foreignObject>`
 * blocks (e.g., LaTeXML/arXiv `tcolorbox` title/abstract/callout cards rendered as `svg.ltx_picture`).
 *
 * When bilingual translation expands HTML inside a `<foreignObject>`, standard SVG elements keep
 * their fixed `viewBox` / `height` and spill overflow visually over following paragraphs. This
 * module grows the SVG `viewBox`, `height`, `<foreignObject>` hit-test height, and full-card
 * background `<path>` / `<rect>` geometry downward without shrinking horizontal scale, and restores
 * every attribute losslessly when switching to replace mode or turning translation off.
 */

interface ParsedViewBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

interface ForeignObjectSnapshot {
  fo: SVGForeignObjectElement;
  origHeightAttr: string | null;
  parsedHeight: number;
}

interface BoxPathSnapshot {
  el: SVGPathElement;
  origD: string;
  isYFlipped: boolean;
  midY: number;
}

interface BoxRectSnapshot {
  el: SVGRectElement;
  origYAttr: string | null;
  origHeightAttr: string | null;
  numY: number;
  numHeight: number;
  isYFlipped: boolean;
}

interface OriginalSvgSnapshot {
  origViewBoxAttr: string | null;
  parsedViewBox: ParsedViewBox | null;
  origHeightAttr: string | null;
  parsedHeightAttr: number | null;
  heightUnit: string;
  origStyleHeight: string;
  origStyleHeightPriority: string;
  origStyleMarginBottom: string;
  origMarginBottomPx: number;
  foSnapshots: ForeignObjectSnapshot[];
  boxPaths: BoxPathSnapshot[];
  boxRects: BoxRectSnapshot[];
}

const svgSnapshots = new WeakMap<SVGSVGElement, OriginalSvgSnapshot>();

const PATH_TOKEN_RE = /[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const SUPPORTED_BOX_PATH_COMMANDS = new Set(['M', 'L', 'C', 'H', 'V', 'Z']);
const Y_FLIPPED_TRANSFORM_RE =
  /(?:matrix\(\s*1(?:\.0+)?[\s,]+0(?:\.0+)?[\s,]+0(?:\.0+)?[\s,]+-1(?:\.0+)?[\s,]+|scale\(\s*1(?:\.0+)?[\s,]+-1(?:\.0+)?\s*\))/;

export function parseViewBox(raw: string | null): ParsedViewBox | null {
  if (!raw) return null;
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) return null;
  const [minX, minY, width, height] = nums;
  if (width <= 0 || height <= 0) return null;
  return { minX, minY, width, height };
}

function parseNumericLength(raw: string | null): { value: number; unit: string } | null {
  if (!raw) return null;
  const match = /^\s*([-+]?(?:\d+\.?\d*|\.\d+))(px)?\s*$/i.exec(raw);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, unit: match[2] ?? '' };
}

interface AnalyzedBoxPath {
  midY: number;
  width: number;
  height: number;
}

/**
 * Inspect an SVG path `d` string and determine whether it represents a simple full-card
 * rectangular or rounded-rectangular frame (absolute `M/L/C/H/V/Z` commands with all Y vertices
 * clustered near top/bottom edges and zero interior Y points).
 */
export function analyzePureBoxPath(
  d: string,
  svgWidth: number,
  svgHeight: number,
): AnalyzedBoxPath | null {
  const tokens = d.match(PATH_TOKEN_RE);
  if (!tokens || tokens.length < 8) return null;

  let cmd = '';
  let i = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const yValues: number[] = [];

  const recordX = (x: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  };
  const recordY = (y: number) => {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    yValues.push(y);
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[A-Za-z]$/.test(tok)) {
      if (!SUPPORTED_BOX_PATH_COMMANDS.has(tok)) return null;
      cmd = tok;
      i++;
      if (cmd === 'Z') continue;
    }
    if (!cmd || cmd === 'Z') return null;

    if (cmd === 'M' || cmd === 'L') {
      if (i + 1 >= tokens.length) return null;
      const x = Number(tokens[i]);
      const y = Number(tokens[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      recordX(x);
      recordY(y);
      i += 2;
      if (cmd === 'M') cmd = 'L';
    } else if (cmd === 'C') {
      if (i + 5 >= tokens.length) return null;
      for (let pair = 0; pair < 3; pair++) {
        const x = Number(tokens[i + pair * 2]);
        const y = Number(tokens[i + pair * 2 + 1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        recordX(x);
        recordY(y);
      }
      i += 6;
    } else if (cmd === 'H') {
      const x = Number(tokens[i]);
      if (!Number.isFinite(x)) return null;
      recordX(x);
      i += 1;
    } else if (cmd === 'V') {
      const y = Number(tokens[i]);
      if (!Number.isFinite(y)) return null;
      recordY(y);
      i += 1;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || yValues.length < 4) return null;
  const width = maxX - minX;
  const height = maxY - minY;
  if (width < svgWidth * 0.85 || height < svgHeight * 0.65) return null;

  // Reject complex charts/diagrams that have interior vertices across the vertical middle band.
  const lowBand = minY + height * 0.35;
  const highBand = maxY - height * 0.35;
  for (const y of yValues) {
    if (y > lowBand && y < highBand) return null;
  }

  return { midY: (minY + maxY) / 2, width, height };
}

/**
 * Shift only the bottom edge vertices of a verified rectangular/rounded-rect path downward by
 * `extraUnits` in screen space (`-extraUnits` in Y-flipped LaTeXML coordinates, `+extraUnits` in
 * standard top-down SVG coordinates).
 */
export function stretchBoxPathData(
  origD: string,
  extraUnits: number,
  midY: number,
  isYFlipped: boolean,
): string {
  if (extraUnits <= 0) return origD;
  const tokens = origD.match(PATH_TOKEN_RE);
  if (!tokens) return origD;

  const fmt = (n: number) => String(Number(n.toFixed(2)));
  const shiftY = (y: number): string => {
    if (isYFlipped) {
      return y <= midY ? fmt(y - extraUnits) : fmt(y);
    }
    return y >= midY ? fmt(y + extraUnits) : fmt(y);
  };

  const out: string[] = [];
  let cmd = '';
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[A-Za-z]$/.test(tok)) {
      cmd = tok;
      out.push(cmd);
      i++;
      if (cmd === 'Z') continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      out.push(tokens[i], shiftY(Number(tokens[i + 1])));
      i += 2;
      if (cmd === 'M') cmd = 'L';
    } else if (cmd === 'C') {
      for (let pair = 0; pair < 3; pair++) {
        out.push(tokens[i + pair * 2], shiftY(Number(tokens[i + pair * 2 + 1])));
      }
      i += 6;
    } else if (cmd === 'H') {
      out.push(tokens[i]);
      i += 1;
    } else if (cmd === 'V') {
      out.push(shiftY(Number(tokens[i])));
      i += 1;
    } else {
      return origD;
    }
  }

  return out.join(' ');
}

function collectTopLevelBoxShapes(
  svg: SVGSVGElement,
  vbWidth: number,
  vbHeight: number,
): { boxPaths: BoxPathSnapshot[]; boxRects: BoxRectSnapshot[] } {
  const boxPaths: BoxPathSnapshot[] = [];
  const boxRects: BoxRectSnapshot[] = [];

  const inspectGroup = (container: Element, isYFlipped: boolean, allowNestedTransform: boolean) => {
    for (const child of Array.from(container.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'g') {
        if (child.classList.contains('ltx_nestedsvg')) continue;
        const transform = (child.getAttribute('transform') ?? '').trim();
        if (transform) {
          if (allowNestedTransform && Y_FLIPPED_TRANSFORM_RE.test(transform)) {
            inspectGroup(child, true, false);
          }
          continue;
        }
        inspectGroup(child, isYFlipped, false);
      } else if (tag === 'path') {
        const d = child.getAttribute('d');
        if (!d) continue;
        const analyzed = analyzePureBoxPath(d, vbWidth, vbHeight);
        if (analyzed) {
          boxPaths.push({
            el: child as SVGPathElement,
            origD: d,
            isYFlipped,
            midY: analyzed.midY,
          });
        }
      } else if (tag === 'rect') {
        const w = Number(child.getAttribute('width') ?? 0);
        const h = Number(child.getAttribute('height') ?? 0);
        const y = Number(child.getAttribute('y') ?? 0);
        if (
          Number.isFinite(w) &&
          Number.isFinite(h) &&
          Number.isFinite(y) &&
          w >= vbWidth * 0.85 &&
          h >= vbHeight * 0.65
        ) {
          boxRects.push({
            el: child as SVGRectElement,
            origYAttr: child.getAttribute('y'),
            origHeightAttr: child.getAttribute('height'),
            numY: y,
            numHeight: h,
            isYFlipped,
          });
        }
      }
    }
  };

  inspectGroup(svg, false, true);
  return { boxPaths, boxRects };
}

function captureSnapshot(
  svg: SVGSVGElement,
  fos: SVGForeignObjectElement[],
): OriginalSvgSnapshot {
  const origViewBoxAttr = svg.getAttribute('viewBox');
  const parsedViewBox = parseViewBox(origViewBoxAttr);
  const origHeightAttr = svg.getAttribute('height');
  const parsedLen = parseNumericLength(origHeightAttr);
  const computed =
    typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(svg)
      : null;
  const origMarginBottomPx = computed ? parseFloat(computed.marginBottom) || 0 : 0;

  const foSnapshots: ForeignObjectSnapshot[] = fos.map((fo) => {
    const hAttr = fo.getAttribute('height');
    const hNum = parseNumericLength(hAttr)?.value ?? 0;
    return { fo, origHeightAttr: hAttr, parsedHeight: hNum };
  });

  const { boxPaths, boxRects } = parsedViewBox
    ? collectTopLevelBoxShapes(svg, parsedViewBox.width, parsedViewBox.height)
    : { boxPaths: [], boxRects: [] };

  return {
    origViewBoxAttr,
    parsedViewBox,
    origHeightAttr,
    parsedHeightAttr: parsedLen ? parsedLen.value : null,
    heightUnit: parsedLen ? parsedLen.unit : '',
    origStyleHeight: svg.style.height,
    origStyleHeightPriority: svg.style.getPropertyPriority('height'),
    origStyleMarginBottom: svg.style.marginBottom,
    origMarginBottomPx,
    foSnapshots,
    boxPaths,
    boxRects,
  };
}

function restoreSvgSnapshot(svg: SVGSVGElement, snap: OriginalSvgSnapshot): void {
  if (snap.origViewBoxAttr !== null) {
    svg.setAttribute('viewBox', snap.origViewBoxAttr);
  } else {
    svg.removeAttribute('viewBox');
  }

  if (snap.origHeightAttr !== null) {
    svg.setAttribute('height', snap.origHeightAttr);
  } else {
    svg.removeAttribute('height');
  }

  if (snap.origStyleHeight) {
    svg.style.setProperty('height', snap.origStyleHeight, snap.origStyleHeightPriority);
  } else {
    svg.style.removeProperty('height');
  }

  if (snap.origStyleMarginBottom) {
    svg.style.marginBottom = snap.origStyleMarginBottom;
  } else {
    svg.style.removeProperty('margin-bottom');
  }

  for (const foSnap of snap.foSnapshots) {
    if (foSnap.origHeightAttr !== null) {
      foSnap.fo.setAttribute('height', foSnap.origHeightAttr);
    } else {
      foSnap.fo.removeAttribute('height');
    }
  }

  for (const p of snap.boxPaths) {
    p.el.setAttribute('d', p.origD);
  }

  for (const r of snap.boxRects) {
    if (r.origYAttr !== null) r.el.setAttribute('y', r.origYAttr);
    else r.el.removeAttribute('y');
    if (r.origHeightAttr !== null) r.el.setAttribute('height', r.origHeightAttr);
    else r.el.removeAttribute('height');
  }
}

/**
 * Synchronize the layout height and card backdrop of an enclosing `<svg>` whenever a translated
 * block inside `<foreignObject>` is rendered, switched between bilingual/replace mode, or removed.
 */
export function syncSvgForeignObjectLayout(host: HTMLElement): void {
  const svg = host.closest('svg') as SVGSVGElement | null;
  if (!svg) return;

  const existing = svgSnapshots.get(svg);
  const hasAnyTrans = Boolean(svg.querySelector('[data-juxta-trans]'));
  if (!hasAnyTrans) {
    if (existing) {
      restoreSvgSnapshot(svg, existing);
      svgSnapshots.delete(svg);
    }
    return;
  }

  const fos = Array.from(svg.querySelectorAll('foreignObject')) as SVGForeignObjectElement[];
  if (fos.length === 0) return;

  const snap = existing ?? captureSnapshot(svg, fos);
  if (!existing) svgSnapshots.set(svg, snap);

  const svgRect = svg.getBoundingClientRect();
  if (svgRect.width <= 0) return;

  let scale = 1;
  let origRenderedHeight = 0;
  if (snap.parsedViewBox && snap.parsedViewBox.width > 0) {
    scale = svgRect.width / snap.parsedViewBox.width;
    origRenderedHeight = snap.parsedViewBox.height * scale;
  } else if (snap.parsedHeightAttr && snap.parsedHeightAttr > 0) {
    origRenderedHeight = snap.parsedHeightAttr;
  } else {
    return;
  }
  if (scale <= 0 || origRenderedHeight <= 0) return;

  const origSvgBottom = svgRect.top + origRenderedHeight;
  let maxContentBottom = origSvgBottom;

  for (const foSnap of snap.foSnapshots) {
    const { fo } = foSnap;
    const contentRoot =
      fo.querySelector<HTMLElement>('.ltx_foreignobject_content') ??
      (fo.firstElementChild instanceof HTMLElement ? fo.firstElementChild : null);
    let foContentBottom = 0;
    if (contentRoot) {
      foContentBottom = Math.max(foContentBottom, contentRoot.getBoundingClientRect().bottom);
    }
    for (const trans of Array.from(fo.querySelectorAll<HTMLElement>('[data-juxta-trans]'))) {
      const r = trans.getBoundingClientRect();
      if (r.height > 0) foContentBottom = Math.max(foContentBottom, r.bottom);
    }

    if (foContentBottom > maxContentBottom) {
      maxContentBottom = foContentBottom;
    }

    // Also expand `<foreignObject height>` so links and text selection work in the overflow region.
    if (foContentBottom > 0 && foSnap.parsedHeight > 0) {
      const foTop = fo.getBoundingClientRect().top;
      const neededFoUnits = (foContentBottom - foTop) / scale + 8;
      if (neededFoUnits > foSnap.parsedHeight + 1) {
        fo.setAttribute('height', neededFoUnits.toFixed(2));
      } else if (foSnap.origHeightAttr !== null) {
        fo.setAttribute('height', foSnap.origHeightAttr);
      }
    }
  }

  const rawOverflowPx = maxContentBottom - origSvgBottom;
  if (rawOverflowPx <= 2) {
    restoreSvgSnapshot(svg, snap);
    return;
  }

  const padBottomPx = Math.max(12, Math.min(22, Math.round(16 * scale)));
  const extraPx = rawOverflowPx + padBottomPx;
  const extraUnits = extraPx / scale;

  if (snap.parsedViewBox) {
    const { minX, minY, width, height } = snap.parsedViewBox;
    svg.setAttribute('viewBox', `${minX} ${minY} ${width} ${(height + extraUnits).toFixed(2)}`);
    if (snap.parsedHeightAttr !== null) {
      svg.setAttribute(
        'height',
        `${(snap.parsedHeightAttr + extraUnits).toFixed(2)}${snap.heightUnit}`,
      );
    }
    // If an external stylesheet forces a fixed CSS height on the SVG, override it safely.
    const updatedHeight = svg.getBoundingClientRect().height;
    const targetHeightPx = origRenderedHeight + extraPx;
    if (updatedHeight < targetHeightPx - 4) {
      svg.style.setProperty('height', `${targetHeightPx.toFixed(1)}px`, 'important');
    } else if (snap.origStyleHeight) {
      svg.style.setProperty('height', snap.origStyleHeight, snap.origStyleHeightPriority);
    } else {
      svg.style.removeProperty('height');
    }
  } else {
    svg.style.marginBottom = `${(snap.origMarginBottomPx + extraPx).toFixed(1)}px`;
  }

  for (const p of snap.boxPaths) {
    p.el.setAttribute('d', stretchBoxPathData(p.origD, extraUnits, p.midY, p.isYFlipped));
  }

  for (const r of snap.boxRects) {
    if (r.isYFlipped) {
      r.el.setAttribute('y', (r.numY - extraUnits).toFixed(2));
    }
    r.el.setAttribute('height', (r.numHeight + extraUnits).toFixed(2));
  }
}
