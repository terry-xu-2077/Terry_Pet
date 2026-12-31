import {SE} from '../../engine/math.js';
import {pouncePhase} from '../../toys/ball.js';

// Position the preview ball against the extended toes at impact, using
// the same model and screen scales as the tennis-ball renderer.
export function kickBallPosition(animal,clip,yaw,x,y,scale,travel){
  const impact=animal.sample(clip,pouncePhase,yaw);
  const rig=animal.solve(impact);
  const toe=rig.joints[impact.fx.kick>0?'legBLToe':'legBRToe'];
  const distance=travel+8+14*Math.min(1.08/scale,.86);
  return {
    x:x+scale*(toe.x*animal.bodyScale+Math.sin(yaw)*distance),
    y:y+scale*(toe.y*animal.bodyScale+Math.cos(yaw)*distance*SE),
    spin:travel/18
  };
}
