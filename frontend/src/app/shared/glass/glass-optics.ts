import { DOCUMENT, EnvironmentProviders, Injectable, inject, provideAppInitializer } from '@angular/core';

export function provideGlassOptics(): EnvironmentProviders {
  return provideAppInitializer(() => {
    inject(GlassRefractionRegistry).init();
  });
}

function supportsBackdropRefraction(doc: Document): boolean {
  const win = doc.defaultView;
  if (!win) return false;
  const brands = (win.navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData
    ?.brands;
  const isChromium = !!brands?.some((b) => b.brand === 'Chromium');
  const cssOk = win.CSS?.supports?.('backdrop-filter', 'url(#a) blur(1px)') ?? false;
  const capableDevice = win.matchMedia('(pointer: fine)').matches;
  const wantsLessTransparency = win.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  return isChromium && cssOk && capableDevice && !wantsLessTransparency;
}

@Injectable({ providedIn: 'root' })
export class GlassRefractionRegistry {
  private readonly doc = inject(DOCUMENT);
  private defs: SVGDefsElement | null = null;
  private readonly entries = new Map<string, { el: Element; refs: number }>();

  get enabled(): boolean {
    return this.defs !== null;
  }

  init(): void {
    if (this.defs || !supportsBackdropRefraction(this.doc)) return;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = this.doc.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
    this.defs = this.doc.createElementNS(ns, 'defs');
    svg.appendChild(this.defs);
    this.doc.body.prepend(svg);
  }

  acquire(key: string, width: number, height: number, map: string, scale: number): string | null {
    if (!this.defs || width < 8 || height < 8 || scale <= 0) return null;
    const w = Math.round(width);
    const h = Math.round(height);
    const id = `oen-refract-${key.replace(/[^a-z0-9]/gi, '_')}-s${Math.round(scale)}`;
    const hit = this.entries.get(id);
    if (hit) {
      hit.refs++;
      return id;
    }
    this.defs.insertAdjacentHTML(
      'beforeend',
      `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" ` +
        `primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
        `<feImage href="${map}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
        `<feDisplacementMap in="SourceGraphic" in2="map" scale="${Math.round(scale * 2)}" ` +
        `xChannelSelector="R" yChannelSelector="G"/></filter>`,
    );
    this.entries.set(id, { el: this.defs.lastElementChild!, refs: 1 });
    return id;
  }

  release(id: string | null): void {
    if (!id) return;
    const entry = this.entries.get(id);
    if (!entry || --entry.refs > 0) return;
    entry.el.remove();
    this.entries.delete(id);
  }
}
