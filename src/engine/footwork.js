import { clamp, mix, smoothstep, ramp } from './math.js';
const {sin, cos, abs, PI, hypot} = Math;

// Feet are listed in left/right pairs. Anchors belong to a single actor.
export function createFootwork(feet) {
  const count = feet.length;
  const maxActive = Math.max(1, Math.floor(count / 2));
  const prefX = new Float64Array(count), prefZ = new Float64Array(count), strain = new Float64Array(count);
  return {
    legs: Array.from({length: count}, () => ({
      homeX: 0, homeZ: 0, fromX: 0, fromZ: 0, toX: 0, toZ: 0,
      clock: 0, duration: 0.14, height: 0, planted: false, stepping: false
    })),
    reset() {
      for (const l of this.legs) { l.planted = false; l.stepping = false; l.clock = 0; }
    },
    plant(pose, worldX, worldZ, totalYaw, travelVx, travelVz, turnRate, dt, lifted) {
      const sy = sin(totalYaw), cy = cos(totalYaw);
      const fwdX = sy, fwdZ = cy;
      const leftX = cy, leftZ = -sy;
      const spd = hypot(travelVx, travelVz);
      const pace = spd + 20 * abs(turnRate);
      const dur = clamp(0.16 - pace * 0.0002, 0.09, 0.16);
      const quiet = spd < 14 && abs(turnRate) < 0.6;

      let active = 0;

      for (let i = 0; i < count; i++) {
        const f = pose[feet[i]];
        const px = worldX + leftX * f.x + fwdX * f.z;
        const pz = worldZ + leftZ * f.x + fwdZ * f.z;
        prefX[i] = px; prefZ[i] = pz;
        const leg = this.legs[i];

        if (lifted || f.y > 0.9) {
          leg.planted = false; leg.stepping = false;
          leg.homeX = px; leg.homeZ = pz; leg.height = 0;
          strain[i] = -1;
        } else if (leg.stepping) {
          leg.clock += dt;
          const u = clamp(leg.clock / leg.duration);
          const lead = ramp(u, 0.72, 0.32);
          leg.toX = mix(leg.toX, px + travelVx * dur * 0.5, lead);
          leg.toZ = mix(leg.toZ, pz + travelVz * dur * 0.5, lead);
          const su = smoothstep(0, 1, u);
          leg.homeX = mix(leg.fromX, leg.toX, su);
          leg.homeZ = mix(leg.fromZ, leg.toZ, su);
          f.y += leg.height * sin(PI * u);
          leg.stepping = u < 1;
          leg.planted = !leg.stepping;
          if (leg.stepping) active++;
          strain[i] = -1;
        } else {
          if (!leg.planted) { leg.homeX = px; leg.homeZ = pz; leg.planted = true; }
          strain[i] = hypot(leg.homeX - px, leg.homeZ - pz);
        }
      }

      for (let n = 0; n < count; n++) {
        let idx = -1, worst = 0;
        for (let j = 0; j < count; j++) if (strain[j] > worst) { worst = strain[j]; idx = j; }
        if (idx < 0) break;
        strain[idx] = -1;
        const large = worst > 16;
        if (large || (active < maxActive && !this.legs[idx ^ 1]?.stepping && worst > (quiet ? 2.4 : 8.5))) {
          const l = this.legs[idx];
          l.stepping = true; l.clock = 0; l.duration = dur * (large ? 0.75 : 1);
          l.fromX = l.homeX; l.fromZ = l.homeZ;
          l.toX = prefX[idx]; l.toZ = prefZ[idx];
          l.height = clamp(2.8 + worst * 0.32, 3.5, 8.0);
          active++;
        }
      }

      for (let i = 0; i < count; i++) {
        const l = this.legs[i];
        if (!l.planted && !l.stepping) continue;
        let dx = l.homeX - prefX[i], dz = l.homeZ - prefZ[i];
        const d = hypot(dx, dz);
        if (d > 14) { dx *= 14 / d; dz *= 14 / d; }
        const f = pose[feet[i]];
        f.x += dx * leftX + dz * leftZ;
        f.z += dx * fwdX  + dz * fwdZ;
      }
    }
  };
}
