// WebGLRenderer + post chain: RenderPass → UnrealBloomPass (half res) → FinalPass → OutputPass.
// `nofx` renders directly without post-processing. Bloom, exposure and the final-pass highlight shoulder follow the
// map's Look.post (world.ts puts it on scene.userData.post) eased by the effects load Juice writes to uLoad
// (post/readability.ts, release review #1 S2).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FinalShader } from './post/finalPass';
import { CAPPED_HIGH_PASS, DEFAULT_POST, adaptPost, postOf, type PostLook } from './post/readability';

class HalfBloomPass extends UnrealBloomPass {
  override setSize(width: number, height: number): void {
    super.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
  }
}

export interface PostUniforms {
  uTime: { value: number };
  uChroma: { value: number };
  uFlash: { value: THREE.Color };
  uVignette: { value: number };
  uDamage: { value: number };
  uDesat: { value: number };
  uHaze: { value: number };
  uGrain: { value: number };
  uEdgeGlow: { value: THREE.Color };
  /** Effects load 0..1 (Juice): eases bloom, exposure and the highlight shoulder. */
  uLoad: { value: number };
  /** Highlight shoulder (post/readability.ts): knee and headroom, linear HDR. */
  uKnee: { value: number };
  uHeadroom: { value: number };
}

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  post: PostUniforms | null;
  resize(camera: THREE.PerspectiveCamera): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setPixelRatio(dpr: number): void;
  setShadows(on: boolean, scene: THREE.Scene): void;
  setBloom(on: boolean): void;
  /** Film grain in the final pass (chroma is driven by Juice). */
  setGrain(on: boolean): void;
  readonly pixelRatio: number;
  readonly shadows: boolean;
  readonly bloom: boolean;
}

export function createRenderer(canvas: HTMLCanvasElement, opts: { nofx: boolean }): RendererBundle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.nofx, powerPreference: 'high-performance', stencil: false });
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let composer: EffectComposer | null = null;
  let bloom: HalfBloomPass | null = null;
  let renderPass: RenderPass | null = null;
  let post: PostUniforms | null = null;
  if (!opts.nofx) {
    composer = new EffectComposer(renderer);
    renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    composer.addPass(renderPass);
    bloom = new HalfBloomPass(new THREE.Vector2(256, 256), DEFAULT_POST.bloomStrength, DEFAULT_POST.bloomRadius, DEFAULT_POST.bloomThreshold);
    // capped high-pass: one pixel feeds at most `luminosityCap` into the bloom (no white discs from stacked sparks)
    const hp = bloom.highPassUniforms as Record<string, { value: unknown }>;
    hp['luminosityCap'] = { value: DEFAULT_POST.bloomCap };
    hp['smoothWidth']!.value = 0.35;
    bloom.materialHighPassFilter.fragmentShader = CAPPED_HIGH_PASS;
    bloom.materialHighPassFilter.needsUpdate = true;
    composer.addPass(bloom);
    const final = new ShaderPass(FinalShader);
    composer.addPass(final);
    composer.addPass(new OutputPass());
    post = final.uniforms as unknown as PostUniforms;
  }

  const resize = (camera: THREE.PerspectiveCamera) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(dpr);
    composer?.setSize(w, h);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };

  return {
    renderer,
    post,
    resize,
    render(scene, camera) {
      if (composer && renderPass) {
        if (post) {
          const look = postOf(scene.userData.post as PostLook | undefined);
          const a = adaptPost(look, post.uLoad.value);
          if (bloom) {
            bloom.strength = a.strength;
            bloom.radius = a.radius;
            bloom.threshold = a.threshold;
            (bloom.highPassUniforms as Record<string, { value: unknown }>)['luminosityCap']!.value = a.cap;
          }
          renderer.toneMappingExposure = a.exposure;
          post.uKnee.value = look.knee;
          post.uHeadroom.value = a.headroom;
        }
        renderPass.scene = scene;
        renderPass.camera = camera;
        composer.render();
      } else renderer.render(scene, camera);
    },
    setPixelRatio(n) {
      dpr = n;
      renderer.setPixelRatio(n);
      composer?.setPixelRatio(n);
      composer?.setSize(window.innerWidth, window.innerHeight);
    },
    setShadows(on, scene) {
      renderer.shadowMap.enabled = on;
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
      });
    },
    setBloom(on) {
      if (bloom) bloom.enabled = on;
    },
    setGrain(on) {
      if (post) post.uGrain.value = on ? 0.03 : 0;
    },
    get pixelRatio() { return dpr; },
    get shadows() { return renderer.shadowMap.enabled; },
    get bloom() { return bloom !== null && bloom.enabled; },
  };
}
