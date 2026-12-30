import {addPupil,PUPIL} from '../engine/render/matte-eye.js';
import {addOval} from '../engine/render/surface.js';
import {turnAxes} from '../engine/math.js';

// Proportions use the frog socket as the unit. Blink compresses both layers,
// while focus moves only the pupil within its ring.
const profiles = {
  round:      {rx:3.30, ry:3.45, rz:2.05},
  horizontal: {rx:3.55, ry:1.40, rz:2.00},
  vertical:   {rx:1.38, ry:3.64, rz:1.94}
};
const species = {
  frog:'round', naiwaFrog:'round', orangeFrog:'horizontal',
  gecko:'vertical', dino:'horizontal', turtle:'round', cornSnake:'round', chameleon:'round'
};

export function socketEye(s,rig,id,side,eye,open,ring,part=PUPIL,dx=0,dy=0) {
  const {rx,ry,rz}=profiles[species[id]];
  const {scale,axes,at}=eye;
  const blink=1-open;
  addOval(s,at(side*0.10,0.20,0.3),axes,4.45*scale,(4.60-4.25*blink)*scale,1.75*scale,ring);
  const axis=id==='orangeFrog' ? turnAxes(axes,0,0,side*0.14) : axes;
  addPupil(s,rig,side,at(dx,dy*open,1.30),axis,rx*scale,ry*(1-0.9*blink)*scale,
    (rz-0.9*blink)*scale,part,0.85);
}
