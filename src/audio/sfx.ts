// GameEvent -> sound mapping (DESIGN §11, §8.4).
import type { GameEvent } from '../sim/events';
import type { EnemyType, ProjectileKind } from '../sim/types';
import { MORTAR_FLIGHT_TIME } from '../sim/data/turrets';
import type { Engine } from './engine';
import { clampPan } from './ambience';
import * as S from './synth';
import type { AudioView } from './index';
import { ENEMY_SFX, PROJECTILE_SFX, TURRET_SFX } from './kinds';
import { MECH_SFX } from './mech';
import { FORT_SFX } from './fort';

const SMALL: ReadonlySet<EnemyType> = new Set<EnemyType>(['scuttler', 'raider', 'shieldbearer', 'flitwing']);
const OVERCHARGE_PITCH = Math.pow(2, 3 / 12);

const jitter = (amt: number) => 1 + (Math.random() * 2 - 1) * amt;
const weapon = () => jitter(0.05);
const impact = () => jitter(0.12);
const semi = (n: number) => Math.pow(2, n / 12);

/** Per-frame caps so a huge event batch never even attempts hundreds of voices. */
const FRAME_CAP = { fire: 10, hit: 6, death: 8, explode: 6 };

export class Sfx {
  private pickupStep = 0;
  private lastPickup = -1;

  constructor(private readonly e: Engine) {}

  handle(events: readonly GameEvent[], view: AudioView): void {
    const speed = Math.max(1, view.speed || 1);
    const fast = speed > 2;
    const overcharged = view.state.abilities.overcharge.activeT > 0;
    const pan = (x: number, z: number) => clampPan(view.panOf(x, z));
    const used = { fire: 0, hit: 0, death: 0, explode: 0 };
    let hadKill = false;
    for (const ev of events) if (ev.t === 'death') { hadKill = true; break; }
    const e = this.e;

    for (const ev of events) {
      switch (ev.t) {
        case 'fire': {
          if (used.fire >= FRAME_CAP.fire) break;
          if (fast && Math.random() > 1.5 / speed) break;
          used.fire++;
          const p: S.P = { pan: pan(ev.x, ev.z), pitch: weapon() * (overcharged ? OVERCHARGE_PITCH : 1) };
          const kindFire = TURRET_SFX[ev.type]?.fire;
          if (kindFire) { kindFire(e, p, ev); break; }
          switch (ev.type) {
            case 'pulse':
              if (ev.branch === 'A') S.gatlingShot(e, p);
              else if (ev.branch === 'B') S.sabotShot(e, p);
              else S.pulseShot(e, p);
              break;
            case 'mortar':
              S.mortarLaunch(e, p);
              if (!fast) S.mortarWhistle(e, { pan: clampPan((p.pan + pan(ev.tx, ev.tz)) / 2), pitch: p.pitch }, MORTAR_FLIGHT_TIME / speed);
              break;
            case 'arc': S.arcZap(e, p); break;
            case 'lance':
              if (ev.branch === 'B') S.prismZap(e, p);
              else S.lanceShot(e, p, ev.branch === 'A');
              break;
            case 'flak':
              if (ev.branch === 'B') S.missileLaunch(e, p);
              else S.flakPop(e, p);
              break;
            case 'stasis': S.cryoPulse(e, p); break;
          }
          break;
        }
        case 'explode': {
          const p: S.P = { pan: pan(ev.x, ev.z), pitch: impact() };
          if (ev.kind === 'orbital') { S.orbitalImpact(e, p); break; }
          if (used.explode >= FRAME_CAP.explode) break;
          if (fast && ev.kind !== 'cannon' && Math.random() > 2 / speed) break;
          used.explode++;
          const kindExplode = PROJECTILE_SFX[ev.kind as ProjectileKind]?.explode;
          if (kindExplode) { kindExplode(e, p, ev); break; }
          switch (ev.kind) {
            case 'mortar': case 'cannon': case 'overload': S.explosionMed(e, p); break;
            case 'bomblet': S.bomblet(e, p); break;
            case 'flak': case 'missile': S.flakBurst(e, p); break;
          }
          break;
        }
        case 'orbitalCast':
          S.orbitalRiser(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev.delay / speed);
          break;
        case 'hit': {
          if (used.hit >= FRAME_CAP.hit) break;
          if (fast && Math.random() > 1 / speed) break;
          used.hit++;
          const p: S.P = { pan: pan(ev.x, ev.z), pitch: impact() };
          if (ev.shield) S.shieldHit(e, p);
          else S.hitTick(e, p, ev.armored);
          break;
        }
        case 'shieldBreak':
          S.shieldBreak(e, { pan: pan(ev.x, ev.z), pitch: impact() });
          break;
        case 'death': {
          const p: S.P = { pan: pan(ev.x, ev.z), pitch: impact() };
          if (ev.type === 'leviathan') { S.deathGiant(e, p); break; }
          if (used.death >= FRAME_CAP.death) break;
          used.death++;
          const kindDeath = ENEMY_SFX[ev.type]?.death;
          if (kindDeath) kindDeath(e, p, ev);
          else if (SMALL.has(ev.type)) {
            const steps = Math.min(12, Math.max(0, ev.combo - 1));
            S.deathSmall(e, { pan: p.pan, pitch: p.pitch * semi(steps) });
          } else {
            S.deathHeavy(e, p);
          }
          if (ev.overkill) S.overkill(e, { pan: p.pan, pitch: impact() });
          break;
        }
        case 'cannonFire':
          S.cannonFire(e, { pan: pan(ev.tx, ev.tz) * 0.6, pitch: weapon() });
          break;
        case 'bossSurface': {
          const p: S.P = { pan: pan(ev.x, ev.z), pitch: 1 };
          S.rumbleHit(e, p);
          S.leviathanRoar(e, p);
          break;
        }
        case 'bossBurrow':
          S.burrowRumble(e, { pan: pan(ev.x, ev.z), pitch: 1 });
          break;
        case 'leak': S.coreAlarm(e); break;
        case 'waveStart': S.waveHorn(e, ev.boss); break;
        case 'combo':
          if (ev.callout !== null) S.comboCallout(e, ev.tier);
          break;
        case 'build': S.uiBuild(e); break;
        case 'upgrade': S.uiUpgrade(e); break;
        case 'sell': S.uiSell(e); break;
        case 'overcharge':
          if (ev.on) S.overchargeOn(e);
          else S.overchargeOff(e);
          break;
        case 'earlyCall': S.earlyCall(e); break;
        case 'gameOver': S.stinger(e, ev.won); break;
        case 'turretStun': {
          const tr = view.state.turrets.find((t) => t.id === ev.turretId);
          S.turretStun(e, { pan: tr ? pan(tr.x, tr.z) : 0, pitch: 1 });
          break;
        }
        case 'money':
          if (ev.delta > 0 && hadKill) this.pickup();
          break;
        // reserved phase-3 events → the owning entity's sound kind (audio/kinds/types.ts)
        case 'surface': ENEMY_SFX[ev.type]?.onEvent?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break;
        case 'split': ENEMY_SFX.splitter?.onEvent?.(e, { pan: pan(ev.x, ev.z), pitch: impact() }, ev); break;
        case 'wallHit': ENEMY_SFX.bulwark?.onEvent?.(e, { pan: pan(ev.x, ev.z), pitch: impact() }, ev); break;
        case 'plateBreak': case 'podLaunch': ENEMY_SFX.colossus?.onEvent?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break;
        case 'mineSeed': TURRET_SFX.mine?.onEvent?.(e, { pan: pan(ev.x, ev.z), pitch: weapon() }, ev); break;
        case 'mech': MECH_SFX[ev.k]?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break; // MAPS2
        case 'fort': FORT_SFX[ev.k]?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break; // fort:
        default:
          break;
      }
    }
  }

  private pickup(): void {
    const now = this.e.ctx.currentTime;
    if (now - this.lastPickup < 0.06) return; // heavy rate limit on top of the voice limiter
    this.pickupStep = now - this.lastPickup < 0.35 ? Math.min(7, this.pickupStep + 1) : 0;
    this.lastPickup = now;
    S.solitePickup(this.e, this.pickupStep);
  }

  reset(): void {
    this.pickupStep = 0;
    this.lastPickup = -1;
  }
}
