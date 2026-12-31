import {rideKinds} from './ride-route.js';
import {bedSettleTime} from './bicycle.js';
import {canUseFurniture,planVisit} from './furniture.js';
import {fireExposure, sootDurationRange, swallowAt, sceneDuration} from './surprises.js';
import {hamsterHoldRange} from './journal.js';
import {mix} from '../../engine/math.js';

const {sin, cos, hypot, abs} = Math;
const gap = (p,q) => hypot(p.x-q.x,p.y-q.y) / p.scale;
const forward = (p,q) => ((q.x-p.x)*sin(p.yaw)+(q.y-p.y)*cos(p.yaw))/p.scale;
const across = (p,q) => abs((q.x-p.x)*cos(p.yaw)-(q.y-p.y)*sin(p.yaw))/p.scale;
const speed = p => p.speed / p.scale;
const hopping = p => ['jump','jog','run'].includes(p.clip) || p.windup === 'pounce';
const approaching = (p,q,limit) => forward(p,q) > 22 && gap(p,q) < limit && across(p,q) < 60;
const chasing = (p,b) => p.goal_ball === String(b.id) &&
  (p.windup ? ['pounce','swat','seek'].includes(p.windup) : p.running || p.want_yarn);
const usable = p => p.pet_id && !p.hidden && !p.airborne && !p.antics_blocked && !p.protected;
const canVisit = p => p.pet_id && !p.hidden && !p.airborne && !p.furniture_blocked;
const mark = ({pet_id,species,x,y,yaw,scale}) => ({pet_id,species,x,y,yaw,scale});

// Every participant follows the same initial coordinates and clock. Only slot 0
// arbitrates simultaneous opportunities and owns the journal reservation.
export function createEnsemble(journal, random = Math.random) {
  const yawnAt = new Map();
  let time = 0, scene, ticket, bedVisit, bedTicket, pouchVisit, pouchTicket, rideIndex;
  const seen = new Map(), shots = new Map(), moving = new Map();
  function struck(id, petId, ball) {
    if (petId) shots.set(String(id),{petId, at:time, vx:ball.vx, vy:ball.vy, fresh:true});
  }
  function releaseBall(id) {
    shots.delete(String(id));
    if (scene?.ball?.id === String(id)) end();
  }
  function end(complete = false) {
    if (complete) ticket?.complete();
    else ticket?.cancel();
    scene = ticket = null;
    shots.clear();
    return null;
  }
  function endBed(complete = false) {
    if (complete) bedTicket.complete();
    else bedTicket?.cancel();
    bedVisit = bedTicket = null;
  }
  function endPouch(complete = false) {
    if (complete) pouchTicket.complete();
    else pouchTicket?.cancel();
    pouchVisit = pouchTicket = null;
  }
  function advance(dt,{pets, balls = [], furnishings = [], rideArea, blocked = false, fits = () => true, requireAck = false}) {
    time += dt;
    const ballFor = id => balls.find(b => String(b.id) === id && !b.held && !b.hidden);
    function valid(visit) {
      if (visit.station && !furnishings.some(f => f.id===visit.id && f.x===visit.station.x &&
          f.y===visit.station.y && !f.moving)) return false;
      if (visit.ball && !ballFor(visit.ball.id)) return false;
      for (const role of visit.cast) {
        const p = pets.find(p => p.pet_id === role.pet_id && p.species === role.species);
        if (!p || !(visit.invited ? canVisit(p) : usable(p)) ||
            (requireAck && visit.t > 0.35 && p.performing !== visit.id)) return false;
      }
      return true;
    }
    function releaseIfRequested(pouch) {
      if (pouch.t >= swallowAt && pets.some(p=>p.pet_id===pouch.cast[0].pet_id && p.request_spit)) {
        pouch.spit_at=Math.min(pouch.spit_at,pouch.t);
      }
    }
    if (bedVisit) {
      if (!valid(bedVisit)) endBed();
      else if ((bedVisit.t+=dt)>=sceneDuration(bedVisit)) endBed(true);
    }
    if (pouchVisit) {
      if (blocked || !valid(pouchVisit)) endPouch();
      else {
        releaseIfRequested(pouchVisit);
        if ((pouchVisit.t+=dt)>=sceneDuration(pouchVisit)) endPouch(true);
      }
    }
    if (scene && ((!scene.invited && blocked) || !valid(scene))) end();
    for (const [key,at] of yawnAt) if (time>=at) yawnAt.delete(key);
    for (const [key,last] of seen) if (time - last > 2) seen.delete(key);
    for (const [key,last] of moving) if (time - last > 0.65) moving.delete(key);
    const pouch=scene?.id==='cheekPouch'?scene:pouchVisit;
    const ready = pets.filter(p => usable(p) && !p.performing && p.pet_id!==bedVisit?.cast[0].pet_id &&
      !pouchVisit?.cast.some(role=>role.pet_id===p.pet_id) &&
      ['idle','sit','walk','run','jog','jump','roll','rollForward'].includes(p.clip));
    const free = ready.filter(p => !p.windup && !p.want_yarn && p.available);
    function tryFurniture(invited) {
      for (const item of furnishings) {
        if (item.moving || Boolean(item.requested)!==invited || bedVisit?.id===item.id || scene?.id===item.id) continue;
        const candidates=(invited?pets.filter(canVisit):free).filter(p =>
          p.pet_id!==pouch?.cast[1].pet_id &&
          canUseFurniture(item.id,p.species) && (invited || gap(p,item)<156));
        const distance=p=>invited?hypot(p.x-item.x,p.y-item.y):gap(p,item);
        candidates.sort((a,b)=>distance(a)-distance(b));
        for (const p of candidates) {
          const key=JSON.stringify([item.id,p.pet_id]);
          if (!invited && seen.has(key)) { seen.set(key,time); continue; }
          const bike=item.id==='bicycle';
          if(bike) rideIndex??=Math.floor(random()*rideKinds.length);
          const options=bike?{kind:rideKinds[rideIndex],random,...rideArea?.(item,p)}:undefined;
          const station=planVisit(p,item,undefined,options);
          if(!station) {seen.set(key,time);continue;}
          const proposal={id:item.id,cast:[mark(p)],t:0,station,ball:null,invited};
          if (!fits(proposal)) {
            // At a screen or play area edge, approach and leave on the open side.
            proposal.station=planVisit(p,item,-proposal.station.side,options);
            if (!proposal.station || !fits(proposal)) continue;
          }
          if (invited && p.pet_id===pouch?.cast[0].pet_id) {
            pouch.spit_at=Math.min(pouch.spit_at,Math.max(swallowAt,pouch.t));
            return false;
          }
          if (invited && item.id==='cushion') proposal.station.sleepSeconds=mix(600,1800,random());
          seen.set(key,time);
          const nextTicket=journal.begin(item.id,[p],{invited});
          if (!nextTicket) break;
          if (scene?.id==='cheekPouch') {
            pouchVisit=scene;
            pouchTicket=ticket;
          } else if (scene) end();
          if (bedVisit?.cast[0].pet_id===p.pet_id) endBed();
          ticket=nextTicket;
          if(bike) rideIndex=(rideIndex+1)%rideKinds.length;
          scene=proposal;
          return true;
        }
      }
      return false;
    }
    if (tryFurniture(true)) return scene;
    if (scene) {
      if (scene.id === 'cheekPouch') releaseIfRequested(scene);
      scene.t += dt;
      if (scene.t >= sceneDuration(scene)) return end(true);
      if (scene.station?.sleepSeconds!=null && scene.t>=scene.station.arrive+bedSettleTime) {
        bedVisit=scene;
        bedTicket=ticket;
        scene=ticket=null;
      }
      return scene;
    }
    if (blocked) return null;
    const attempt = (id,cast,b) => {
      const key = JSON.stringify([id,...cast.map(p => p.pet_id).sort()]);
      const tried = seen.has(key);
      seen.set(key,time);
      if (tried) return false;
      const proposal = {id,t:0,cast:cast.map(mark),
        ball:b ? {id:String(b.id),x:b.x,y:b.y} : null};
      if (id === 'cheekPouch') {
        const hold=cast[1].species==='仓鼠'?hamsterHoldRange:[5,10];
        proposal.spit_at=swallowAt+mix(...hold,random());
      }
      if (!fits(proposal)) {
        if (id !== 'fireYawn' || cast.length < 2) return false;
        proposal.escape_scale = 0.6;
        if (!fits(proposal)) return false;
      }
      ticket = journal.begin(id,cast,id==='cheekPouch'?{duration:sceneDuration(proposal)}:undefined);
      if (!ticket) return false;
      if (id === 'fireYawn') {
        for (const target of proposal.cast.slice(1)) target.sootDuration=mix(...sootDurationRange,random());
      }
      scene = proposal;
      return true;
    };
    for (const [key,shot] of shots) {
      const b = ballFor(key), p = ready.find(p => p.pet_id === shot.petId);
      if (!b || !p || time-shot.at > 2.4 || hypot(b.vx,b.vy) < 15*p.scale) {
        shots.delete(key);
        continue;
      }
      if (shot.fresh && b.ballType === 'yarn' && gap(p,b) < 93 && attempt('yarnSnag',[p],b)) return scene;
      shot.fresh = false;
      shot.bounced ||= shot.vx*b.vx < 0 || shot.vy*b.vy < 0;
      shot.vx = b.vx;
      shot.vy = b.vy;
      if (shot.bounced && gap(p,b) < 58 && (p.x-b.x)*b.vx+(p.y-b.y)*b.vy > 0 &&
          abs((p.x-b.x)*b.vy-(p.y-b.y)*b.vx) < 32*p.scale*hypot(b.vx,b.vy) &&
          attempt('rebound',[p],b)) return scene;
    }
    if (tryFurniture(false)) return scene;
    for (const p of free) {
      if (p.species !== '小恐龙' || speed(p) > 12 || time < (yawnAt.get(p.pet_id) ?? 0)) continue;
      yawnAt.set(p.pet_id,time+15);
      const targets = free.filter(q => p !== q && fireExposure(p,q));
      if (attempt('fireYawn',[p,...targets])) return scene;
    }
    if (ready.length < 2) return null;
    for (const b of balls) {
      if (b.held || b.hidden) continue;
      const players = ready.filter(p => chasing(p,b) && gap(p,b) < 205);
      for (const p of players) {
        if (p.species === '青蛙' && gap(p,b) < 100) {
          const other = players.find(q => q !== p && q.species === '青蛙' && gap(q,b) < 100 && gap(p,q) > 67 &&
            (p.x-b.x)*(q.x-b.x)+(p.y-b.y)*(q.y-b.y) < 0);
          if (other && attempt('tongueKnot',[p,other],b)) return scene;
        }
        if (p.windup !== 'pounce' || p.species === '仓鼠') continue;
        const rival = players.find(q => q !== p && q.species !== '仓鼠' && gap(p,q) > 92 &&
          (q.running || q.windup === 'pounce') && forward(q,b) > 15 &&
          (p.x-b.x)*(q.x-b.x)+(p.y-b.y)*(q.y-b.y) < 0);
        if (rival && attempt('airBump',[p,rival],b)) return scene;
        if (p.species === '猫') {
          const duck = ready.find(q => q.species === '鸭' && !q.windup && gap(q,b) < 74 &&
            approaching(p,q,178) && gap(p,q)>67);
          if (duck && attempt('duckRide',[p,duck],b)) return scene;
        }
      }
    }
    for (const p of free) {
      if (['猫','犬','青蛙'].includes(p.species)) {
        const guest = free.find(q => q.species==='仓鼠' && gap(p,q)<128) ??
          (p.species!=='犬' && free.find(q => ['小羊','兔子','玄凤鹦鹉'].includes(q.species) && gap(p,q)<128));
        if (guest && attempt('cheekPouch',[p,guest])) return scene;
      }
      if (p.species === '鸭') {
        if (speed(p) > 28) moving.set(p.pet_id,time);
        if (speed(p) < 10 && moving.has(p.pet_id)) {
          const line = [p];
          while (line.length < free.length) {
            const last = line.at(-1);
            const follower = free.find(q => q.species === '鸭' && !line.includes(q) && speed(q)>14 &&
              q.following === last.pet_id && approaching(q,last,192));
            if (!follower) break;
            line.push(follower);
          }
          if (line.length >= 3 && attempt('duckDomino',line)) return scene;
        }
      }
      if (p.species === '仓鼠') {
        if (speed(p)>90 || ['roll','rollForward'].includes(p.clip)) {
          const pins = free.filter(q => q !== p && approaching(p,q,207)).sort((a,b) => gap(p,a)-gap(p,b));
          if (pins.length >= 2 && attempt('bowling',[p,...pins.slice(0,3)])) return scene;
        }
        const cat = free.find(q => q.species === '猫' && speed(q)<8 && ['idle','sit'].includes(q.clip) &&
          approaching(p,q,134) && forward(q,p)<12);
        if (cat && speed(p)>12 && attempt('catRide',[p,cat])) return scene;
      }
      if (p.species === '青蛙' && hopping(p)) {
        for (const q of free) {
          if (p === q || !approaching(p,q,149) || gap(p,q)<65) continue;
          if (q.species === '青蛙' && hopping(q) && attempt('frogBoost',[p,q])) return scene;
          if (q.species === '鸭' && speed(q)<64 && attempt('frogPerch',[p,q])) return scene;
        }
      }
    }
    return null;
  }
  return {advance,struck,releaseBall,cancel() { endBed(); endPouch(); return end(); },
    get current() { return scene; },get bedVisit() { return bedVisit; },get pouchVisit() { return pouchVisit; }};
}
