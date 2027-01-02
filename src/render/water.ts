// MAPS2 §5.3 water: one mesh per map (pools as 32-segment fans, channels as ribbons), one transparent ShaderMaterial,
// fog-aware, no render targets. Colour mixes deep → shallow toward the shore, scrolling hash-noise sparkles (one layer
// on mobile-low), an animated foam line at the shore, a view-angle tint toward the horizon colour. Flood uniforms:
// uFill (0 = drained / hidden … 1 = full) and uFront (reveal edge in channel arc units, with a foam crest).
import * as THREE from 'three';
import type { Look, WaterDef } from './looks';

export interface WaterUniforms {
  uTime: { value: number };
  uFill: { value: number };
  uFront: { value: number };
  /** 1: the front reveals water at arc ≥ uFront; 0: no front (whole surface). */
  uFrontOn: { value: number };
  uShallow: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uFoam: { value: THREE.Color };
  uSky: { value: THREE.Color };
  uLayers: { value: number };
  /** Flow speed along channels (arc units / s): a flood runs fast, a stream slowly. */
  uFlow: { value: number };
  /** Extra muddiness 0..1 (silted flood water). */
  uSilt: { value: number };
}

export type WaterMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> & { userData: { u: WaterUniforms; level: number } };

function geometry(w: WaterDef): THREE.BufferGeometry {
  const pos: number[] = [];
  const shore: number[] = [];
  const arc: number[] = [];
  const push = (x: number, z: number, s: number, a: number) => { pos.push(x, 0, z); shore.push(s); arc.push(a); };
  for (const [cx, cz, rx, rz] of w.pools) {
    const N = 32;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      // two rings: centre → 0.7 → edge, so the shore band has its own vertices
      const ring = (a: number, k: number): [number, number] => [cx + Math.cos(a) * rx * k, cz + Math.sin(a) * rz * k];
      const [ax, az] = ring(a0, 0.7);
      const [bx, bz] = ring(a1, 0.7);
      const [ex, ez] = ring(a0, 1.04);
      const [fx, fz] = ring(a1, 1.04);
      push(cx, cz, 0, -1); push(bx, bz, 0.6, -1); push(ax, az, 0.6, -1);
      push(ax, az, 0.6, -1); push(bx, bz, 0.6, -1); push(fx, fz, 1, -1);
      push(ax, az, 0.6, -1); push(fx, fz, 1, -1); push(ex, ez, 1, -1);
    }
  }
  for (const c of w.channels) {
    const p = c.pts;
    let acc = c.arc0 ?? 0;
    const half = c.half * 1.05;
    const side = (i: number): [number, number] => {
      const a = p[Math.max(0, i - 1)]!;
      const b = p[Math.min(p.length - 1, i + 1)]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    for (let i = 0; i < p.length - 1; i++) {
      const [a0, a1] = p[i]!;
      const [b0, b1] = p[i + 1]!;
      const seg = Math.hypot(b0 - a0, b1 - a1);
      const [sa0, sa1] = side(i);
      const [sb0, sb1] = side(i + 1);
      const A = acc;
      const B = acc + seg;
      // three rows across: left edge (1) · centre (0) · right edge (1)
      const L = (x: number, z: number, s0: number, s1: number, k: number): [number, number] => [x + s0 * half * k, z + s1 * half * k];
      const [al0, al1] = L(a0, a1, sa0, sa1, 1);
      const [ar0, ar1] = L(a0, a1, sa0, sa1, -1);
      const [bl0, bl1] = L(b0, b1, sb0, sb1, 1);
      const [br0, br1] = L(b0, b1, sb0, sb1, -1);
      push(al0, al1, 1, A); push(a0, a1, 0, A); push(bl0, bl1, 1, B);
      push(a0, a1, 0, A); push(b0, b1, 0, B); push(bl0, bl1, 1, B);
      push(a0, a1, 0, A); push(ar0, ar1, 1, A); push(b0, b1, 0, B);
      push(ar0, ar1, 1, A); push(br0, br1, 1, B); push(b0, b1, 0, B);
      acc = B;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute('aArc', new THREE.Float32BufferAttribute(arc, 1));
  g.computeBoundingSphere();
  return g;
}

/** The water surface of a look, or null for looks without water. `lowQuality`: one sparkle layer. */
export function buildWater(look: Look, lowQuality = false): WaterMesh | null {
  const w = look.terrain.water;
  if (!w || (w.pools.length === 0 && w.channels.length === 0)) return null;
  const u: WaterUniforms = {
    uTime: { value: 0 },
    uFill: { value: w.visible === false ? 0 : 1 },
    uFront: { value: -1e4 },
    uFrontOn: { value: 0 },
    uShallow: { value: new THREE.Color(w.shallow) },
    uDeep: { value: new THREE.Color(w.deep) },
    uFoam: { value: new THREE.Color(w.foam) },
    uSky: { value: new THREE.Color(look.sky.horizon) },
    uLayers: { value: lowQuality ? 1 : 2 },
    uFlow: { value: 0.6 },
    uSilt: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: /* glsl */ `
      attribute float aShore;
      attribute float aArc;
      varying float vShore;
      varying float vArc;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vShore = aShore;
        vArc = aArc;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uFill; uniform float uFront; uniform float uFrontOn;
      uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFoam; uniform vec3 uSky;
      uniform float uLayers; uniform float uFlow; uniform float uSilt;
      varying float vShore; varying float vArc; varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        if (uFill <= 0.001) discard;
        float reveal = 1.0;
        float crest = 0.0;
        if (uFrontOn > 0.5 && vArc > -0.5) {
          float d = vArc - uFront;
          if (d < 0.0) discard;
          crest = exp(-d * 0.35) ;
        }
        vec3 col = mix(uDeep, uShallow, smoothstep(0.0, 1.0, vShore));
        col = mix(col, vec3(0.15, 0.11, 0.06), uSilt * 0.6); // linear: muddy brown
        // flow: channels scroll along the arc, pools drift
        vec2 p = vWorld.xz;
        vec2 flow = vArc > -0.5 ? vec2(uTime * uFlow, 0.0) : vec2(uTime * 0.08, uTime * 0.05);
        float n1 = vnoise(p * 0.55 + flow);
        float s1 = smoothstep(0.82, 0.97, vnoise(p * 1.7 - flow * 1.6));
        float s2 = uLayers > 1.5 ? smoothstep(0.86, 0.99, vnoise(p * 3.1 + vec2(-flow.y, flow.x) * 2.2 + 13.0)) : 0.0;
        col *= 0.9 + n1 * 0.18;
        // flood: churning streaks running down the channel
        col += vec3(0.9, 0.85, 0.75) * smoothstep(0.72, 0.95, vnoise(vec2(p.x * 0.22 - uTime * uFlow * 0.35, p.y * 1.6))) * 0.1 * uSilt;
        // view-angle tint toward the horizon (cheap fresnel on a flat surface)
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(v.y, 0.0, 1.0), 3.0);
        col = mix(col, uSky, fres * 0.35);
        col += vec3(1.0) * (s1 * 0.22 + s2 * 0.16);
        // shore foam line (animated) and the flood crest
        float foamLine = smoothstep(0.84, 0.98, vShore) * (0.55 + 0.45 * sin(uTime * 2.0 + vArc * 0.6 + p.x * 0.4));
        float foam = clamp(foamLine * 0.8 + crest * (0.7 + 0.3 * vnoise(p * 2.0 + uTime * 3.0)), 0.0, 1.0);
        col = mix(col, uFoam, foam);
        float alpha = mix(0.86, 0.55, smoothstep(0.5, 1.0, vShore)) * reveal;
        alpha = mix(alpha, 0.8, uSilt); // silted flood water: murky, but the bed (and its lane) still shows through
        alpha = max(alpha, foam * 0.9) * smoothstep(0.0, 0.25, uFill);
        // ragged soft outer edge (no hard polygon outline)
        float edge = 0.9 + 0.1 * vnoise(p * 0.9 + 7.0);
        alpha *= 1.0 - smoothstep(edge - 0.08, edge + 0.04, vShore);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(mat.uniforms, u);
  const mesh = new THREE.Mesh(geometry(w), mat) as unknown as WaterMesh;
  mesh.userData.u = mat.uniforms as unknown as WaterUniforms;
  mesh.userData.level = w.level;
  mesh.position.y = w.level;
  mesh.renderOrder = 2;
  mesh.name = 'water';
  return mesh;
}

/** Set the flood level: fill 0..1 raises the surface from 0.35 below `level` to `level`. */
export function setWaterFill(mesh: WaterMesh, fill: number): void {
  mesh.userData.u.uFill.value = fill;
  mesh.position.y = mesh.userData.level - (1 - Math.min(1, fill)) * 0.35;
}
