// 'mine' projectile (PHASE3 §P3-B). Lobbed from the layer to (p.tx, p.tz) over p.flightTime (MINE_ARM_TIME), then
// stationary and armed. Triggers when a targetable ground enemy's edge is within st.mines.trigger (Tremor Charge mines also
// feel a burrowed boss), or when a chain fuse set by a neighbour's blast runs out (p.data.fuse > 0). Orphaned mines
// (their layer sold) go off at once. `detonate`: Tremor → forceSurface on burrowed bosses within st.tremorRadius (so
// the blast can hit them), then splash damage × (1 + chainBonus × depth), then arm a fuse on every armed mine within
// st.mines.chainRadius that is not already fused (depth + 1). Returns kills.
import { ENEMIES } from '../../data/enemies';
import { MINE_CHAIN_FUSE, MINE_CHAIN_MAX_DEPTH } from '../../data/turrets/mine';
import { forceSurface } from '../../boss';
import { applySplash } from '../../damage';
import { isTargetable } from '../../targeting';
import type { GameState, Projectile } from '../../types';
import type { ProjectileKindDef } from '../types';

function armed(p: Projectile): boolean {
  return p.t >= p.flightTime;
}

function triggered(s: GameState, p: Projectile): boolean {
  const mc = p.stats.mines;
  if (!mc) return true;
  const tremor = (p.stats.tremorRadius ?? 0) > 0;
  for (const e of s.enemies) {
    const def = ENEMIES[e.type];
    if (def.flying) continue;
    const live = isTargetable(e) || (tremor && def.boss && e.burrowed && e.hp > 0);
    if (!live) continue;
    const rr = (mc.trigger + def.radius) ** 2;
    if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 <= rr) return true;
  }
  return false;
}

export const MINE_CHARGE: ProjectileKindDef = {
  update(s, p, dt) {
    const d = (p.data ??= { fuse: 0, chain: 0 });
    if (!armed(p)) {
      const k = Math.min(1, p.t / p.flightTime);
      p.x = p.ox + (p.tx - p.ox) * k;
      p.z = p.oz + (p.tz - p.oz) * k;
      return false;
    }
    p.x = p.tx;
    p.z = p.tz;
    if ((d.fuse ?? 0) > 0) {
      d.fuse! -= dt;
      return d.fuse! <= 0;
    }
    if (!s.turrets.some((t) => t.id === p.ownerId)) return true;
    return triggered(s, p);
  },
  detonate(s, p) {
    const st = p.stats;
    const mc = st.mines;
    const depth = Math.min(MINE_CHAIN_MAX_DEPTH, p.data?.chain ?? 0);
    const tr = st.tremorRadius ?? 0;
    if (tr > 0) {
      const r2 = tr * tr;
      for (const e of s.enemies) {
        if (e.burrowed && e.hp > 0 && ENEMIES[e.type].boss && (e.x - p.tx) ** 2 + (e.z - p.tz) ** 2 <= r2) forceSurface(s, e);
      }
    }
    const dmg = st.damage * (1 + (mc?.chainBonus ?? 0) * depth);
    const kills = applySplash(s, p.tx, p.tz, st.splash ?? 0, dmg, {
      src: 'mine', turretId: p.ownerId, hitAir: false, hitGround: true, armorPierce: st.armorPierce,
    });
    if (mc) {
      const c2 = mc.chainRadius * mc.chainRadius;
      for (const q of s.projectiles) {
        if (q === p || q.kind !== 'mine' || !armed(q)) continue;
        const qd = (q.data ??= { fuse: 0, chain: 0 });
        if ((qd.fuse ?? 0) > 0) continue;
        if ((q.tx - p.tx) ** 2 + (q.tz - p.tz) ** 2 > c2) continue;
        qd.fuse = MINE_CHAIN_FUSE;
        qd.chain = (p.data?.chain ?? 0) + 1;
      }
    }
    return kills;
  },
};
