import {drawSleepLilyPad} from '../animals/frog/skin.js';
import {drawPropBox} from '../desktop/prop-box.js';
import {TAU} from '../engine/math.js';

function seed(ctx,x,y,rotation) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(rotation);
  ctx.fillStyle = '#c69253';
  ctx.strokeStyle = '#624335';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(0,-8);
  ctx.bezierCurveTo(-12,10,12,10,0,-8);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#fff1be';
  ctx.beginPath(); ctx.moveTo(0,-5); ctx.lineTo(0,3); ctx.stroke();
  ctx.restore();
}

// Clip the lower body behind the front rim, leaving ears and eyes visible.
export function drawInBox(ctx, animal, pose, shelter, scale, decorate, outlineScale) {
  const {x,y} = shelter.home;
  const bob = 3 * Math.sin(shelter.remaining * 5);
  ctx.save();
  ctx.translate(x, y - scale * 23);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-35,-98);
  ctx.lineTo(-35,0);
  ctx.quadraticCurveTo(0,21,35,0);
  ctx.lineTo(35,-98);
  ctx.closePath();
  ctx.clip();
  animal.draw(ctx,0,29 + bob,0.88,pose,false,decorate,0,outlineScale);
  ctx.restore();
}

export function drawHabitat(ctx, habitat, world, climate) {
  const {scale,simTime,width,height} = world;
  ctx.save();
  if (climate?.hour === 23) {
    ctx.fillStyle = 'rgba(38,55,98,0.13)';
    ctx.fillRect(0,0,width,height);
  }
  if (climate?.raining) {
    ctx.strokeStyle = 'rgba(80,148,177,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i=0; i<48; i++) {
      const y = (i * 97 + simTime * 230) % height;
      const x = (i * 157 - 0.12 * y + width) % width;
      ctx.moveTo(x,y); ctx.lineTo(x-1.6,y+11);
    }
    ctx.stroke();
  }
  if (habitat) {
    for (const leaf of habitat.leaves) {
      ctx.save();
      ctx.translate(leaf.x,leaf.y);
      ctx.scale(scale,scale);
      drawSleepLilyPad(ctx,{root:{y:0},fx:{phase:simTime * 0.52}},1);
      ctx.restore();
    }
    for (const box of habitat.boxes) {
      drawPropBox(ctx,box.x,box.y - 13 * scale,scale,{open:true});
      const count = habitat.items.filter(i => i.owner === box.owner && i.state === 'stored').length;
      ctx.save();
      ctx.translate(box.x,box.y);
      ctx.scale(scale,scale);
      for (let i=0; i<count; i++) seed(ctx,-16 + i*11,14 + 3*(i%2),i-1);
      ctx.restore();
    }
    for (const item of habitat.items) {
      if (item.state !== 'ground') continue;
      ctx.save();
      ctx.translate(item.x,item.y);
      ctx.scale(scale,scale);
      if (item.kind === 'seed') seed(ctx,0,0,item.v * 4);
      else {
        const flap = 0.55 + 0.42 * Math.sin(simTime * 34);
        for (const side of [-1,1]) {
          ctx.fillStyle = '#d6f4fc'; ctx.strokeStyle = '#688ca3';
          ctx.beginPath(); ctx.ellipse(side * 5,-5,4,7,side*flap,0,TAU); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#3b4059';
        ctx.beginPath(); ctx.ellipse(0,0,4.5,6,0.3,0,TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
