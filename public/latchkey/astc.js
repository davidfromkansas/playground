'use strict';
/* Packs pictures for the graphics chip on phones: ASTC 4x4, a quarter of the memory of plain pixels.
   Every 4x4 block keeps two 8-bit colours and eight steps between them. Done on the phone, so the download stays small. */
window.ASTC = (()=>{
  const px = new Float32Array(48), wt = new Uint8Array(16), REV = [0,4,2,6,1,5,3,7]; // weights are stored from the far end, bits reversed
  /* src: RGBA rows, w wide, h high; writes blocks for rows y0..y0+rows into out, starting at block row `at` */
  function block(src,w,h,bx,by,out,o){
    let r0 = 0, g0 = 0, b0 = 0, lr = 255, lg = 255, lb = 255, hr = 0, hg = 0, hb = 0;
    for(let j=0,k=0;j<4;j++){ const y = Math.min(by+j,h-1)*w; for(let i=0;i<4;i++,k+=3){ const s = (y+Math.min(bx+i,w-1))*4, r = src[s], g = src[s+1], b = src[s+2];
      px[k] = r; px[k+1] = g; px[k+2] = b; r0 += r; g0 += g; b0 += b; if(r<lr) lr = r; if(r>hr) hr = r; if(g<lg) lg = g; if(g>hg) hg = g; if(b<lb) lb = b; if(b>hb) hb = b; } }
    let ar = lr, ag = lg, ab = lb, zr = hr, zg = hg, zb = hb;
    if(hr-lr+hg-lg+hb-lb>0){
      r0 /= 16; g0 /= 16; b0 /= 16; let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
      for(let k=0;k<48;k+=3){ const r = px[k]-r0, g = px[k+1]-g0, b = px[k+2]-b0; rr += r*r; rg += r*g; rb += r*b; gg += g*g; gb += g*b; bb += b*b; }
      let x, y, z; if(rr>=gg&&rr>=bb){ x = rr; y = rg; z = rb; } else if(gg>=bb){ x = rg; y = gg; z = gb; } else { x = rb; y = gb; z = bb; }
      for(let i=0;i<3;i++){ const a = rr*x+rg*y+rb*z, b = rg*x+gg*y+gb*z, c = rb*x+gb*y+bb*z, m = Math.max(Math.abs(a),Math.abs(b),Math.abs(c))||1; x = a/m; y = b/m; z = c/m; }
      const n = 1/Math.hypot(x,y,z); x *= n; y *= n; z *= n; let lo = 1e9, hi = -1e9;
      for(let k=0;k<48;k+=3){ const d = (px[k]-r0)*x+(px[k+1]-g0)*y+(px[k+2]-b0)*z; if(d<lo) lo = d; if(d>hi) hi = d; }
      const s = 7/((hi-lo)||1); // best two colours for these steps, by least squares
      let aa = 0, az = 0, zz = 0, pr = 0, pg = 0, pb = 0, qr = 0, qg = 0, qb = 0;
      for(let k=0;k<48;k+=3){ const t = Math.round(((px[k]-r0)*x+(px[k+1]-g0)*y+(px[k+2]-b0)*z-lo)*s)/7, u = 1-t; aa += u*u; az += u*t; zz += t*t; pr += u*px[k]; pg += u*px[k+1]; pb += u*px[k+2]; qr += t*px[k]; qg += t*px[k+1]; qb += t*px[k+2]; }
      const det = aa*zz-az*az, q = v=>v<0?0:v>255?255:Math.round(v);
      if(det>1e-6){ const e = 1/det; ar = q((zz*pr-az*qr)*e); ag = q((zz*pg-az*qg)*e); ab = q((zz*pb-az*qb)*e); zr = q((aa*qr-az*pr)*e); zg = q((aa*qg-az*pg)*e); zb = q((aa*qb-az*pb)*e); }
      if(zr+zg+zb<ar+ag+ab){ let t = ar; ar = zr; zr = t; t = ag; ag = zg; zg = t; t = ab; ab = zb; zb = t; } // the format wants the brighter one last
    }
    const dr = zr-ar, dg = zg-ag, db = zb-ab, len = dr*dr+dg*dg+db*db, f = len?7/len:0;
    for(let i=0,k=0;i<16;i++,k+=3){ const v = ((px[k]-ar)*dr+(px[k+1]-ag)*dg+(px[k+2]-ab)*db)*f; wt[i] = REV[v<=0?0:v>=7?7:(v+.5)|0]; }
    // header (4x4 weights, eight steps, one pair of RGB colours), then the colours from bit 17
    out[o] = 0x53; out[o+1] = 0; out[o+2] = 1|(ar<<1); out[o+3] = ar>>7|zr<<1; out[o+4] = zr>>7|ag<<1; out[o+5] = ag>>7|zg<<1; out[o+6] = zg>>7|ab<<1; out[o+7] = ab>>7|zb<<1; out[o+8] = zb>>7; out[o+9] = 0;
    for(let e=0;e<2;e++){ const i = e*8, v = wt[i]<<21|wt[i+1]<<18|wt[i+2]<<15|wt[i+3]<<12|wt[i+4]<<9|wt[i+5]<<6|wt[i+6]<<3|wt[i+7], p = o+15-e*3; out[p] = v>>16; out[p-1] = v>>8; out[p-2] = v; }
  }
  function rows(src,w,h,out,at){ const bw = (w+3)>>2, bh = (h+3)>>2; for(let y=0;y<bh;y++) for(let x=0;x<bw;x++) block(src,w,h,x*4,y*4,out,((at+y)*bw+x)*16); }
  function half(src,w,h,out,ow,oh,at){ // next smaller size: average of 2x2, written from row `at`
    for(let y=0;y<h>>1&&at+y<oh;y++) for(let x=0;x<ow;x++){ const a = (y*2*w+x*2)*4, b = a+w*4, o = ((at+y)*ow+x)*4; for(let c=0;c<3;c++) out[o+c] = (src[a+c]+src[a+c+4]+src[b+c]+src[b+c+4]+2)>>2; } }
  const size = (w,h)=>((w+3)>>2)*((h+3)>>2)*16;
  let desk = null; // one small drawing surface for all pictures, so a big one never sits in memory as plain pixels
  /* picture (upright) -> levels for the graphics chip (first row at the bottom). rest() gives the screen a turn between strips. */
  async function pack(im,w,h,mips,rest){
    const S = 64; desk ||= document.createElement('canvas').getContext('2d',{willReadFrequently:true}); if(desk.canvas.width<w||desk.canvas.height<S){ desk.canvas.width = Math.max(w,2048); desk.canvas.height = S; }
    desk.imageSmoothingQuality = 'high'; const levels = [{data:new Uint8Array(size(w,h)),width:w,height:h}]; let nw = Math.max(1,w>>1), nh = Math.max(1,h>>1), next = mips&&w>1&&h>1 ? new Uint8Array(nw*nh*4) : null;
    for(let y=0;y<h;y+=S){ const n = Math.min(S,h-y); desk.setTransform(1,0,0,-1,0,h-y); desk.drawImage(im,0,0,w,h); const d = desk.getImageData(0,0,w,n).data; rows(d,w,n,levels[0].data,y>>2); if(next) half(d,w,n,next,nw,nh,y>>1); await rest(); }
    while(next){ const cur = next, cw = nw, ch = nh, l = {data:new Uint8Array(size(cw,ch)),width:cw,height:ch}; levels.push(l); const bw = (cw+3)>>2;
      for(let y=0;y<ch;y+=S){ const n = Math.min(S,ch-y); rows(cur.subarray(y*cw*4,(y+n)*cw*4),cw,n,l.data,y>>2); await rest(); }
      if(cw===1&&ch===1) break; nw = Math.max(1,cw>>1); nh = Math.max(1,ch>>1); next = new Uint8Array(nw*nh*4);
      if(cw>1&&ch>1) half(cur,cw,ch,next,nw,nh,0); else for(let i=0;i<nw*nh;i++) for(let c=0;c<3;c++) next[i*4+c] = (cur[i*8+c]+cur[i*8+4+c]+1)>>1; }
    return levels;
  }
  return {pack,rows,size};
})();
