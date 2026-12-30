import {surpriseMotion,surprisePose} from '../../behavior/antics/surprises.js';
import {defineAnimal} from '../../engine/runtime.js';
import {TAU, smoothstep} from '../../engine/math.js';
import {felineSkeleton, TAIL_SEGS} from '../cat/skeleton.js';
import {buildCatSurface} from '../cat/geometry.js';
import {drawFX, drawGroundShadow} from '../cat/effects.js';
import {fur} from '../cat/material.js';
import {birdSkeleton,birdSkin,isBird} from './birds.js';
import {motionSet,companionDynamics} from './motions.js';
import {Pose} from '../cat/pose.js';
import {createPursuitBehavior} from '../cat/behavior.js';
import {personalities} from '../cat/personality.js';
import {coatPalette, packedColor} from '../coat-colors.js';
import {signature} from './tricks.js';
import {companionBones,pace} from './rig.js';
import {crabSkeleton,drawCrab} from './crab.js';
import {dinoSkeleton} from './dino.js';
import {expressions} from './expressions.js';
import {garden,shapeGarden,buildGarden,gardenTrick} from './garden.js';
import {buildFeatures, companionCoat} from './skin.js';
import {addDogWag,solveDogTail} from './dog-tail.js';

// Variant numbers are mirrored by the WebGL coat functions.
const breeds = [
  [9,'shiba','柴犬','犬',0.95,'lihua'],
  [10,'corgi','柯基','犬',0.92,'golden'],
  [11,'husky','哈士奇','犬',1,'tuxedo'],
  [12,'beagle','比格犬','犬',0.94,'siamese'],
  [13,'retriever','金毛寻回犬','犬',1,'ragdoll'],
  [14,'dalmatian','斑点狗','犬',1,'silver'],
  [15,'poodle','泰迪贵宾犬','犬',0.86,'whiteCat'],
  [16,'borderCollie','边境牧羊犬','犬',0.98,'silver'],
  [17,'dachshund','腊肠犬','犬',0.86,'ginger'],
  [18,'dino','小恐龙','小恐龙',0.99,'ginger'],
  [19,'cornSnake','玉米蛇','玉米蛇',0.77,'british'],
  [20,'lamb','小羊','小羊',0.8,'ragdoll'],
  [21,'rabbit','兔子','兔子',0.73,'whiteCat'],
  [22,'cockatiel','玄凤鹦鹉','玄凤鹦鹉',0.69,'siamese'],
  [23,'chick','小鸡','小鸡',0.71,'golden'],
  [24,'crab','螃蟹','螃蟹',0.71,'lihua'],
  [25,'snail','蜗牛','蜗牛',0.67,'british'],
  [26,'bee','蜜蜂','蜜蜂',0.61,'golden'],
  [27,'turtle','乌龟','乌龟',0.74,'ragdoll'],
  [28,'gecko','守宫','守宫',0.68,'siamese'],
  [29,'chameleon','变色龙','变色龙',0.72,'silver'],
  [30,'raccoon','浣熊','浣熊',0.9,'lihua']
];
const calls = {浣熊:'咕叽',螃蟹:'咔嚓',蜗牛:'啵',蜜蜂:'嗡嗡',乌龟:'咕噜',守宫:'啾',变色龙:'咻',犬:'汪！',小恐龙:'嗷呜',玉米蛇:'嘶嘶',小羊:'咩～',兔子:'啾'};
const yawn = clips=>({label:'哈欠喷火',duration:2.05,frames:48,loop:false,pose(q) {
  const t=q*2.05, role={since:t};
  surpriseMotion({id:'fireYawn',cast:[],t},0,role);
  return surprisePose(clips.idle.pose(q),role);
}});
const peck = clips=>({label:'啄米',duration:1.45,frames:36,loop:false,pose(q) {
  const p=clips.idle.pose(q);
  const dip=Math.sin(q*Math.PI*3)**4;
  p.head.y-=20*dip;
  p.head.z+=10*dip;
  p.head.pitch+=0.76*dip;
  p.chest.y-=6*dip;
  p.tail.side+=Math.sin(q*TAU*3)*0.45;
  return p;
}});
const wag = clips=>({label:'摇尾讨好',duration:1.8,frames:36,loop:false,pose(q) {
  const p = clips.sit.pose(q);
  addDogWag(p.tail,q*TAU*5,0.87*Math.sin(Math.PI*q));
  p.head.roll += 0.16*Math.sin(TAU*q);
  p.mouth.open = Math.sin(Math.PI*q);
  return p;
}});
function skeletonFor(id,dog) {
  if(id==='crab') return crabSkeleton;
  if(id==='dino') return dinoSkeleton;
  if(isBird(id)) return birdSkeleton(id);
  // Adapt the common support points before IK. This also covers live locomotion,
  // blended poses, keyboard play and the wardrobe.
  return {bones:companionBones(id,Boolean(garden[id]),dog), constrain(source, root) {
    const p = Pose.clone(source);
    if (garden[id]) shapeGarden(p,id);
    if (!p.fx.bicycle && (id === 'corgi' || id === 'dachshund')) {
      const length = id === 'corgi' ? 1.18 : 1.52;
      for (const key of ['chest','pelvis','head','legFL','legFR','legBL','legBR']) p[key].z *= length;
      const down = smoothstep(13,22,p.pelvis.y)*(id === 'corgi' ? 6 : 9);
      for (const key of ['chest','pelvis','head']) p[key].y -= down;
    }
    if (id === 'rabbit' && !p.fx.bicycle) {
      const bounce = Math.max(0, p.legBL.y, p.legBR.y);
      p.head.y += bounce*0.4;
      p.chest.y += bounce*0.42;
      p.earL.pitch -= bounce*0.04;
      p.earR.pitch -= bounce*0.04;
    }
    if (id === 'cornSnake') {
      p.head.y = 18 + p.head.y*0.36;
      p.head.z = 23 + p.head.z*0.36;
      p.head.x += Math.sin(p.tail.phase)*4;
    }
    const rig=felineSkeleton.constrain(p,root);
    if(dog) rig.dogTail=solveDogTail(rig,id);
    if(id==='snail') rig.headSize*=0.81;
    return rig;
  }};
}
function companion([variant,id,label,species,bodyScale,temper]) {
  const dog = species === '犬';
  const {clips,stride}=motionSet(id,dog);
  if(dog) clips.wag=wag(clips);
  if(id==='dino') clips.yawn=yawn(clips);
  if(id==='chick') clips.peck=peck(clips);
  const special=garden[id]?gardenTrick(id,clips):signature(id,clips);
  if(special) clips.trick=special;
  function createSkin(colors) {
    if(isBird(id)) return birdSkin(id,colors);
    const rim = id==='dino' ? '#253e36' : id==='gecko' ? '#ffe7ab' : '#fff7e6';
    const palette = [...coatPalette(id,colors), ...['#282029','#f48992',rim,'#843f40'].map(packedColor)];
    const coat = companionCoat(id,palette,dog,Boolean(garden[id]));
    const tailCols = new Uint32Array(TAIL_SEGS+1).fill(palette[0]);
    return {
      build(s,rig) {
        if(id==='crab') {
          drawCrab(s,rig);
          expressions(s,rig,id);
          return;
        }
        buildCatSurface(s,rig,coat);
        if (garden[id]) buildGarden(s,rig,id);
        else buildFeatures(s,rig,id,dog);
        expressions(s,rig,id);
      },
      material:fur(coat,palette,tailCols), shadow:drawGroundShadow,
      effects:(c,r,p) => drawFX(c,r,p,calls[species]),
      gpuSpec:{kind:'cat',variant,palette,tailCols}
    };
  }
  return {...defineAnimal({id,label,pose:Pose,skeleton:skeletonFor(id,dog),clips,bodyScale,skin:createSkin()}),
    createSkin,species,call:'greet',createBehavior:(animal,world,rng)=>createPursuitBehavior(animal,world,rng,companionDynamics(animal)),intercept:'pounce',tap:special?'trick':id==='chick'?'peck':'pawLeft',
    gaitPose:stride,pace:pace[id],
    personality:{...personalities[temper]},hints:['移动鼠标引导宠物 · 轻抚头顶','点击地面互动 · 拖动抛出网球'],
    actions:[...(special?[['trick',special.label,'trick',35,0.42]]:[]),['follow','自由跟随','walk',70,0.2],['sit','坐下','sit',0,0],['greet','打招呼','greet',-15,0.42],
      ['roll',clips.roll.label,'roll',35,0.25],['tennis','玩网球','run',65,0.3],['sleep','睡觉','sleep',0,0.25]]};
}
export const companions = breeds.map(companion);
