const sides=[['left',1],['right',-1]];
const {cos,sin}=Math;

export function rideDinosaur(set,pedal,grip,spin,turn) {
  set('pelvis',{x:.65*sin(spin),y:43,z:-12,roll:.046*sin(spin)});
  set('chest',{x:turn*1.8,y:56+.52*cos(2*spin),z:4,roll:.07*turn});
  set('head',{x:turn*3,y:74+.7*cos(2*spin-.35),z:12,yaw:turn*.19,pitch:-.04,roll:.1*turn});
  set('tail',{lift:1.25,side:-.53*turn+.13*sin(spin-.8),wave:0});
  for(const [side,d] of [['L',1],['R',-1]]) {
    const foot=pedal(d);
    set('legB'+side,{...foot,z:foot.z-4,curl:0});
    set('legF'+side,grip(d));
  }
}

export function rideDuck(set,pedal,grip,spin,turn) {
  // The tucked wings brace the swept-back handles while the webbed feet pedal.
  set('body',{x:.42*sin(spin),y:43,z:-5,roll:.055*turn+.025*sin(spin),pitch:0,yaw:0});
  set('head',{x:0,y:21+.7*cos(2*spin-.45),z:8,yaw:.17*turn,pitch:.035*cos(spin),roll:.045*turn});
  set('tail',{yaw:-turn*.2,pitch:.08*cos(spin-.6)});
  set('feet',{tucked:0});
  for(const [side,d] of sides) {
    const foot=pedal(d),handle=grip(d);
    set(side+'Foot',{...foot,z:foot.z-1.5,pitch:.17*d*sin(spin)});
    set(side+'Wing',{x:d*13,y:5,z:10,roll:-d*.27,yaw:-d*1.17});
    set(side+'Tip',{x:handle.x-d*22});
  }
}

export function rideHamster(set,pedal,grip,spin,turn) {
  set('pelvis',{x:.55*sin(spin),y:41,z:-9,yaw:0,pitch:0,roll:.06*sin(spin)});
  set('chest',{x:turn*1.1,y:50+.5*cos(2*spin),z:1,yaw:0,pitch:.05,roll:.07*turn});
  set('head',{x:turn*1.8,y:62+.5*cos(2*spin-.5),z:8,yaw:.15*turn,pitch:.12,roll:.09*turn});
  for(const [side,d] of sides) {
    const foot=pedal(d);
    set(side+'Foot',{...foot,z:foot.z-2});
    set(side+'Hand',grip(d));
  }
}

export function rideFrog(set,pedal,grip,spin,turn) {
  set('body',{x:turn*1.45,y:45+.65*cos(2*spin),z:-11,pitch:0,roll:.065*turn});
  set('head',{x:0,y:13+.6*cos(2*spin-.35),z:12,yaw:turn*.18,pitch:-.25,roll:.09*turn});
  set('legs',{extend:0,tuck:.75,crawl:0});
  for(const [side,d] of sides) {
    const foot=pedal(d),hand=grip(d);
    set(side+'Foot',{...foot,x:foot.x-d*2.3,z:foot.z-1});
    set(side+'Hand',{...hand,y:hand.y-1.85,z:hand.z-3.2});
  }
}
