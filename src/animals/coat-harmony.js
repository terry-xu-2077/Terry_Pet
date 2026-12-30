// All generation and contrast checks use perceptual coordinates. Only the final
// sRGB swatches are persisted, so reopening a pet never re-rolls its colours.
const rad = Math.PI / 180;
function linear(c) {
  c /= 255;
  return c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
}

export function toLab(hex) {
  const n = parseInt(hex.slice(1),16);
  const r = linear(n>>16), g = linear(n>>8 & 255), b = linear(n & 255);
  const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
  const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
  const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
  return [
    0.2104542553*l + 0.793617785*m - 0.0040720468*s,
    1.9779984951*l - 2.428592205*m + 0.4505937099*s,
    0.0259040371*l + 0.7827717662*m - 0.808675766*s
  ];
}

function channel(x) {
  const v = x <= 0.0031308 ? 12.92*x : 1.055*x**(1/2.4)-0.055;
  return Math.round(255*v).toString(16).padStart(2,'0');
}

// Reduce chroma at constant lightness and hue when a pastel is outside sRGB.
// Clipping channels individually can turn a pale apricot into a flat yellow.
export function swatch(L,C,h,saturation=1,minChroma=0) {
  const a = Math.cos(h*rad), b = Math.sin(h*rad);
  function rgb(c) {
    const l = (L + (0.3963377774*a + 0.2158037573*b)*c)**3;
    const m = (L - (0.1055613458*a + 0.0638541728*b)*c)**3;
    const s = (L - (0.0894841775*a + 1.291485548*b)*c)**3;
    return [
      4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
      -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
      -0.0041960863*l - 0.7034186147*m + 1.707614701*s
    ];
  }
  const fits = values => values.every(v => v >= 0 && v <= 1);
  if (!fits(rgb(C))) {
    let low=0, high=C;
    for(let i=0;i<12;i++) {
      const mid=(low+high)/2;
      if(fits(rgb(mid))) low=mid;
      else high=mid;
    }
    C=low;
  }
  // Use a fraction of the available chroma for *this* hue and lightness.
  // A fixed high C would clip many different draws to the same sRGB colour.
  const chroma=Math.min(C,Math.max(minChroma,C*saturation));
  return '#'+rgb(chroma).map(channel).join('');
}

function chooseScheme(random) {
  const roll=random();
  return roll<0.20 ? 'soft' : roll<0.40 ? 'vivid' : roll<0.70 ? 'contrast' : 'complement';
}

// Each scheme fills the same ordered slots. Only the number of slots varies.
export function generateTones(scheme='soft', random=Math.random, offset=0) {
  const range=(lo,hi)=>lo+(hi-lo)*random();
  const hue=(range(0,360)+offset)%360;
  if(scheme==='soft') {
    const yellow=hue>=78 && hue<116;
    const green=hue>=116 && hue<194;
    const cool=hue>=194 && hue<322;
    const L=range(yellow?0.78:green?0.71:0.65,0.85);
    const C=range(yellow?0.093:0.046,yellow?0.14:0.12);
    const drift=green ? range(4,21) : cool ? range(-4,10) :
      yellow ? range(-25,-15) : range(-18,-5);
    const shadeL=L-range(0.162,0.207);
    const deepL=Math.min(0.49,shadeL-range(0.119,0.158));
    const base=swatch(L,C,hue);
    const shade=swatch(shadeL,C*range(0.91,1.14),hue+drift);
    const deep=swatch(deepL,Math.min(0.09,C*range(0.64,0.93)),hue+1.38*drift);
    const light=swatch(range(0.957,0.981),cool?range(0.009,0.022):range(0.024,0.05),
      cool?hue:range(73,98));
    return {base,shade,light,deep};
  }

  const vivid=scheme==='vivid';
  const turn=scheme==='complement' ? 180 : (random()<0.5?-1:1)*
    (vivid ? range(8,26) : range(102,145));
  const partner=(hue+turn+360)%360;
  // Give at least one of the two colours a strong saturation.
  const primarySat=vivid ? range(0.83,1) : range(0.51,1);
  const markSat=primarySat<0.76 ? range(0.88,1) : range(0.62,0.98);
  const colour=(L,h,sat)=>swatch(L,0.265,h,sat,0.056);
  const mainL=hue>=77 && hue<126 ? range(0.79,0.87) :
    hue>=126 && hue<198 ? range(0.685,0.81) : range(0.625,0.775);
  // Lift contrasting yellows so they don't turn brown in shadow.
  const sunny=!vivid && partner>=69 && partner<124;
  const markL=sunny ? range(0.797,0.87) : mainL-range(0.135,0.194);
  const base=colour(mainL,hue,primarySat);
  const shade=colour(markL,partner,markSat);
  const deep=colour(Math.min(0.50,markL-0.118),partner,markSat*0.92);
  const light=swatch(range(0.958,0.98),range(0.025,0.063),partner);
  return {base,shade,light,deep};
}

export function generateColors(count, current, random=Math.random, scheme=chooseScheme(random)) {
  const compare=current?.length===count && current.every(hex=>/^#[0-9a-f]{6}$/i.test(hex));
  // Rotate away from a near-repeat even with a constant random source.
  let best, maxChange=-1;
  for(let i=0;i<12;i++) {
    const draw=()=>(random()+i*0.382)%1;
    const {base,shade,light,deep}=generateTones(scheme,draw,i*137.5);
    const colors=[base,shade,light,deep].slice(0,count);
    if(!compare) return colors;
    const change=coatDistance(current,colors);
    if(change>=0.06) return colors;
    if(change>maxChange) { best=colors; maxChange=change; }
  }
  return best;
}

export function distance(first,second) {
  const [L,a,b]=toLab(first), [l,x,y]=toLab(second);
  return Math.hypot(L-l,a-x,b-y);
}

export function coatDistance(previous, candidate) {
  return Math.max(...candidate.map((color,i)=>distance(previous[i],color)));
}
