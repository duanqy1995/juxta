import { describe, expect, it } from 'vitest';
import {
  analyzePureBoxPath,
  parseViewBox,
  stretchBoxPathData,
  syncSvgForeignObjectLayout,
} from '@/lib/page/svg-layout';

const ARXIV_ABSTRACT_BOX_PATH =
  'M 0 5.53 L 0 1013.75 C 0 1016.8 2.48 1019.28 5.53 1019.28 L 471.84 1019.28 C 474.9 1019.28 477.38 1016.8 477.38 1013.75 L 477.38 5.53 C 477.38 2.48 474.9 0 471.84 0 L 5.53 0 C 2.48 0 0 2.48 0 5.53 Z';

const ARXIV_BADGE_PILL_PATH =
  'M 0 5.91 L 0 16.96 C 0 20.22 2.64 22.86 5.91 22.86 L 100.37 22.86 C 103.63 22.86 106.27 20.22 106.27 16.96 L 106.27 5.91 C 106.27 2.64 103.63 0 100.37 0 L 5.91 0 C 2.64 0 0 2.64 0 5.91 Z';

describe('svg-layout helpers', () => {
  it('parses valid viewBox values and rejects malformed ones', () => {
    expect(parseViewBox('0 0 477.38 1019.28')).toEqual({
      minX: 0,
      minY: 0,
      width: 477.38,
      height: 1019.28,
    });
    expect(parseViewBox('0,0,400,200')).toEqual({ minX: 0, minY: 0, width: 400, height: 200 });
    expect(parseViewBox('0 0 0 100')).toBeNull();
    expect(parseViewBox(null)).toBeNull();
  });

  it('recognizes full-card rounded box paths and rejects small badges or curved diagrams', () => {
    const analyzed = analyzePureBoxPath(ARXIV_ABSTRACT_BOX_PATH, 477.38, 1019.28);
    expect(analyzed).not.toBeNull();
    expect(analyzed!.midY).toBeCloseTo(509.64, 2);

    // Title pill badge is too small relative to the card -> must NOT be stretched
    expect(analyzePureBoxPath(ARXIV_BADGE_PILL_PATH, 477.38, 170.73)).toBeNull();

    // Complex path with interior Y vertex in middle band -> rejected
    const wavePath = 'M 0 0 L 0 200 L 200 100 L 400 200 L 400 0 Z';
    expect(analyzePureBoxPath(wavePath, 400, 200)).toBeNull();

    // Relative path commands -> rejected
    expect(analyzePureBoxPath('M 0 0 l 400 0 l 0 200 l -400 0 z', 400, 200)).toBeNull();
  });

  it('stretches bottom-edge vertices of Y-flipped and standard box paths accurately', () => {
    const stretchedFlipped = stretchBoxPathData(ARXIV_ABSTRACT_BOX_PATH, 300, 509.64, true);
    // Top Y values stay unchanged
    expect(stretchedFlipped).toContain('1019.28');
    expect(stretchedFlipped).toContain('1013.75');
    // Bottom Y values (0, 2.48, 5.53) shift downward by -300 in Y-flipped space
    expect(stretchedFlipped).toContain('-300');
    expect(stretchedFlipped).toContain('-297.52');
    expect(stretchedFlipped).toContain('-294.47');

    // Standard top-down rectangle shifts bottom Y values (+200 -> +350)
    const rectPath = 'M 0 0 L 400 0 L 400 200 L 0 200 Z';
    expect(stretchBoxPathData(rectPath, 150, 100, false)).toBe(
      'M 0 0 L 400 0 L 400 350 L 0 350 Z',
    );
  });

  it('expands overflowing SVG foreignObject cards and restores exact original attributes on cleanup', () => {
    document.body.innerHTML = `
      <svg id="card" class="ltx_picture" width="477.38" height="200" viewBox="0 0 477.38 200" overflow="visible">
        <g transform="translate(0,200) matrix(1 0 0 -1 0 0)">
          <g fill="#E6F2FF"><path id="bg" d="M 0 5 L 0 195 C 0 198 2 200 5 200 L 472 200 C 475 200 477.38 198 477.38 195 L 477.38 5 C 477.38 2 475 0 472 0 L 5 0 C 2 0 0 2 0 5 Z"></path></g>
          <g class="ltx_nestedsvg"><path id="pill" d="${ARXIV_BADGE_PILL_PATH}"></path></g>
          <g transform="matrix(1 0 0 1 14 14)">
            <foreignObject id="fo" width="448" height="170" overflow="visible" transform="matrix(1 0 0 -1 0 170)">
              <span class="ltx_foreignobject_container">
                <span class="ltx_foreignobject_content" id="content">
                  <span class="ltx_p" id="host">English paragraph<span class="jx-trans" data-juxta-trans="1">中文译文</span></span>
                </span>
              </span>
            </foreignObject>
          </g>
        </g>
      </svg>
    `;

    const svg = document.getElementById('card') as unknown as SVGSVGElement;
    const bg = document.getElementById('bg') as unknown as SVGPathElement;
    const pill = document.getElementById('pill') as unknown as SVGPathElement;
    const fo = document.getElementById('fo') as unknown as SVGForeignObjectElement;
    const content = document.getElementById('content') as HTMLElement;
    const host = document.getElementById('host') as HTMLElement;
    const trans = host.querySelector('[data-juxta-trans]') as HTMLElement;
    const origBgD = bg.getAttribute('d')!;

    // Simulate rendered geometry where content overflows 120px past original 200px SVG bottom
    let contentBottom = 420;
    svg.getBoundingClientRect = () => {
      const h = Number(svg.getAttribute('height') || 200);
      return { top: 100, bottom: 100 + h, left: 0, right: 477.38, width: 477.38, height: h } as DOMRect;
    };
    fo.getBoundingClientRect = () =>
      ({ top: 115, bottom: 285, left: 14, right: 462, width: 448, height: 170 } as DOMRect);
    content.getBoundingClientRect = () =>
      ({ top: 115, bottom: contentBottom, left: 14, right: 462, width: 448, height: contentBottom - 115 } as DOMRect);
    trans.getBoundingClientRect = () =>
      ({ top: 260, bottom: contentBottom, left: 14, right: 462, width: 448, height: Math.max(0, contentBottom - 260) } as DOMRect);

    syncSvgForeignObjectLayout(host);

    // Original bottom was 300 (100 + 200); overflow = 120 + 16px pad = +136 -> total height 336
    expect(Number(svg.getAttribute('height'))).toBeCloseTo(336, 0);
    expect(svg.getAttribute('viewBox')).toBe('0 0 477.38 336.00');
    expect(Number(fo.getAttribute('height'))).toBeGreaterThan(300);
    // Card background path stretched downward; nested pill path untouched
    expect(bg.getAttribute('d')).toContain('-136');
    expect(pill.getAttribute('d')).toBe(ARXIV_BADGE_PILL_PATH);

    // Switching to replace mode shrinks content back inside original 200px card -> restores exact original
    contentBottom = 280;
    syncSvgForeignObjectLayout(host);
    expect(svg.getAttribute('height')).toBe('200');
    expect(svg.getAttribute('viewBox')).toBe('0 0 477.38 200');
    expect(bg.getAttribute('d')).toBe(origBgD);

    // Expand again, then remove translation completely (Restore Original) -> full lossless restore
    contentBottom = 420;
    syncSvgForeignObjectLayout(host);
    expect(Number(svg.getAttribute('height'))).toBeGreaterThan(300);
    trans.remove();
    syncSvgForeignObjectLayout(host);
    expect(svg.getAttribute('height')).toBe('200');
    expect(svg.getAttribute('viewBox')).toBe('0 0 477.38 200');
    expect(fo.getAttribute('height')).toBe('170');
    expect(bg.getAttribute('d')).toBe(origBgD);
  });
});
