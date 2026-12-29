// Reserve different preferred edges without blocking movement or claiming a food bowl.
export function preferredCorner(id, roster, display, scale) {
  const index = [...roster].sort().indexOf(id);
  const {workLeft:l,workRight:r,workTop:t,workBottom:b} = display;
  const row = Math.floor(Math.max(0,index) / 4);
  const dx = Math.min((95 + row * 130) * scale, (r - l) * 0.42);
  return {x:index % 2 ? r - dx : l + dx, y:index % 4 < 2 ? b - 46 * scale : t + 108 * scale,
    kind:'corner', interest:1.12};
}
