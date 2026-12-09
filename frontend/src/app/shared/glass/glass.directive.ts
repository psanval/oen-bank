import {
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  isDevMode,
  input,
  numberAttribute,
  signal,
} from '@angular/core';
import { GlassGeometry, GlassMaps, GlassShape, glassMapsKey, requestGlassMaps } from './glass-engine';
import { GlassRefractionRegistry } from './glass-optics';
import { GlassElevation, GlassRadius, GlassRefraction, GlassVariant } from './glass.types';

export interface GlassConfig {
  variant: GlassVariant;
  elevation: GlassElevation;
  radius: GlassRadius;
  refract: GlassRefraction;
  interactive: boolean;
}

const DEFAULTS: GlassConfig = {
  variant: 'clear',
  elevation: 1,
  radius: 'lg',
  refract: 'auto',
  interactive: false,
};

const UNSUPPORTED = new Set(
  ['INPUT', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'IFRAME', 'UL', 'OL', 'TABLE'],
);

const RADIUS: Record<GlassRadius, string> = {
  sm: 'var(--oen-radius-sm)',
  md: 'var(--oen-radius-md)',
  lg: 'var(--oen-radius-lg)',
  xl: 'var(--oen-radius-xl)',
  '2xl': 'var(--oen-radius-2xl)',
  full: 'var(--oen-radius-full)',
  control: 'var(--glass-radius-control)',
  card: 'var(--glass-radius-card)',
  pill: 'var(--glass-radius-pill)',
};

const AUTO_REFRACTION: Record<GlassVariant, Exclude<GlassRefraction, 'auto'>> = {
  clear: 'strong',
  soft: 'subtle',
  tinted: 'subtle',
  frosted: 'subtle',
  solid: 'none',
  danger: 'none',
};
const REFRACTION_SCALE = { subtle: 0.55, strong: 1 } as const;

const LAYERS = ['ground', 'wall', 'body', 'tint', 'shade', 'light'] as const;

const toElevation = (v: unknown) =>
  v == null || v === '' ? undefined : (Math.max(0, Math.min(3, numberAttribute(v, 1))) as GlassElevation);
const toOptionalNumber = (v: unknown) => (v == null || v === '' ? undefined : numberAttribute(v));
const toOptionalBool = (v: unknown) => (v == null ? undefined : booleanAttribute(v));
const tokenNumber = (cs: CSSStyleDeclaration, name: string, fallback: number) => {
  const v = parseFloat(cs.getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

@Directive({
  selector: '[oenGlass]',
  host: {
    class: 'glass',
    '[attr.data-variant]': 'config().variant',
    '[attr.data-elevation]': 'config().elevation',
    '[attr.data-refract]': 'refraction()',
    '[attr.data-interactive]': 'config().interactive ? "" : null',
    '[style.--glass-alpha]': 'glassAlpha()',
    '[style.--glass-intensity]': 'glassIntensity()',
    '[style.--glass-radius]': 'radiusValue()',
    '[style.--glass-refract]': 'refractFilter()',
  },
})
export class GlassDirective {
  readonly variant = input<GlassVariant>();
  readonly glassVariant = input<GlassVariant>();
  readonly glassElevation = input<GlassElevation | undefined, unknown>(undefined, { transform: toElevation });
  readonly glassIntensity = input<number | undefined, unknown>(undefined, { transform: toOptionalNumber });
  readonly glassAlpha = input<number | undefined, unknown>(undefined, { transform: toOptionalNumber });
  readonly glassRadius = input<GlassRadius | undefined>(undefined);
  readonly glassRefract = input<GlassRefraction | undefined>(undefined);
  readonly glassInteractive = input<boolean | undefined, unknown>(undefined, { transform: toOptionalBool });

  private readonly el: HTMLElement = inject(ElementRef).nativeElement;
  private readonly hostDefaults = signal<() => Partial<GlassConfig>>(() => ({}));
  use(defaults: () => Partial<GlassConfig>): void {
    this.hostDefaults.set(defaults);
  }

  protected readonly config = computed<GlassConfig>(() => {
    const host = this.hostDefaults()();
    return {
      variant: this.glassVariant() ?? this.variant() ?? host.variant ?? DEFAULTS.variant,
      elevation: this.glassElevation() ?? host.elevation ?? DEFAULTS.elevation,
      radius: this.glassRadius() ?? host.radius ?? DEFAULTS.radius,
      refract: this.glassRefract() ?? host.refract ?? DEFAULTS.refract,
      interactive: this.glassInteractive() ?? host.interactive ?? DEFAULTS.interactive,
    };
  });

  protected readonly radiusValue = computed(() => RADIUS[this.config().radius]);

  protected readonly refraction = computed(() => {
    const { refract, variant } = this.config();
    const resolved = refract === 'auto' ? AUTO_REFRACTION[variant] : refract;
    return resolved === 'none' ? null : resolved;
  });

  private readonly registry = inject(GlassRefractionRegistry);
  private readonly measurement = signal<{
    geometry: GlassGeometry;
    shape: GlassShape;
    lensPx: number;
    nested: boolean;
  } | null>(null);
  private readonly maps = signal<{ key: string; maps: GlassMaps } | null>(null);
  private readonly filterId = signal<string | null>(null);
  protected readonly refractFilter = computed(() => (this.filterId() ? `url(#${this.filterId()})` : null));

  constructor() {
    const el = this.el;
    const doc = el.ownerDocument;
    if (isDevMode() && UNSUPPORTED.has(el.tagName)) {
      console.warn(
        `[oenGlass] <${el.tagName.toLowerCase()}> cannot hold the glass layers. ` +
          'Put oenGlass on a <div> that wraps it.',
      );
    }
    const destroyRef = inject(DestroyRef);

    const layers = LAYERS.map((name) => {
      const span = doc.createElement('span');
      span.className = `glass-layer glass-${name}`;
      span.setAttribute('aria-hidden', 'true');
      return span;
    });
    el.prepend(...layers);

    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const nested = !!el.parentElement?.closest('.glass');
      const measure = (width: number, height: number) => {
        if (width < 4 || height < 4) return;
        const cs = getComputedStyle(el);
        const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, width / 2, height / 2);
        const dpr = Math.min(2, Math.max(1, Math.round(doc.defaultView?.devicePixelRatio ?? 1)));
        const shape: GlassShape = {
          bevel: tokenNumber(cs, '--glass-bevel', 14),
          curvature: tokenNumber(cs, '--glass-curvature', 0.82),
          depth: Math.round(tokenNumber(cs, '--glass-depth', 3)),
          dpr,
        };
        const geometry: GlassGeometry = { w: Math.round(width), h: Math.round(height), r: Math.round(radius) };
        const prev = this.measurement();
        if (prev && glassMapsKey(prev.geometry, prev.shape) === glassMapsKey(geometry, shape)) return;
        this.measurement.set({ geometry, shape, lensPx: tokenNumber(cs, '--glass-refraction', 16), nested });
      };
      const resizeObserver = new ResizeObserver(([entry]) => {
        const box = entry.borderBoxSize?.[0];
        measure(box ? box.inlineSize : el.offsetWidth, box ? box.blockSize : el.offsetHeight);
      });
      resizeObserver.observe(el);
      destroyRef.onDestroy(() => resizeObserver.disconnect());
    });

    effect(() => {
      const current = this.measurement();
      if (!current) return;
      const key = glassMapsKey(current.geometry, current.shape);
      requestGlassMaps(current.geometry, current.shape).then((maps) => {
        const latest = this.measurement();
        if (latest && glassMapsKey(latest.geometry, latest.shape) === key) this.maps.set({ key, maps });
      });
    });

    effect(() => {
      const maps = this.maps()?.maps;
      if (!maps) return;
      const style = el.style;
      style.setProperty('--glass-light-map', maps.light);
      style.setProperty('--glass-tint-map', maps.tint);
      style.setProperty('--glass-shade-map', maps.shade);
      if (maps.wall) style.setProperty('--glass-wall-map', maps.wall);
      else style.removeProperty('--glass-wall-map');
    });

    effect((onCleanup) => {
      const entry = this.maps();
      const current = this.measurement();
      const strength = this.refraction();
      if (!this.registry.enabled || !entry || !current || current.nested || !strength) {
        this.filterId.set(null);
        return;
      }
      const id = this.registry.acquire(
        entry.key,
        current.geometry.w,
        current.geometry.h,
        entry.maps.displacement,
        current.lensPx * REFRACTION_SCALE[strength],
      );
      this.filterId.set(id);
      onCleanup(() => this.registry.release(id));
    });
  }
}
