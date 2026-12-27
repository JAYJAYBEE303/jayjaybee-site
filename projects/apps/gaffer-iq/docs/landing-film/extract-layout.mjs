// Reads the landing intro's card layout out of the live page: every glyph's position on its card, in
// tile widths (--w), for the desktop and portrait set, and the size of every digit. Writes layout.json, which scene.py builds from.
// The film's two sides are given here, and set on the page's own cards before they are measured: the page itself is not changed.
//   node extract-layout.mjs <cdp.mjs> <gaffer-iq root> <out.json> Arsenal 68 Tottenham 32 75,88,29,79,72,64
// The last argument is the home side's six scores, front card to back: the app's own weights (js/config.js) bring them to its 68.
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [cdp, root, out, home, homeScore, away, awayScore, metrics] = process.argv.slice(2);
const { serve, launch } = await import(pathToFileURL(cdp));
const srv = await serve(root), b = await launch(), layout = {};
for (const [name, w, h] of [['desktop', 3840, 2160], ['portrait', 1560, 3376]]) {
  const p = await b.page(); await p.size(w, h); await p.goto(srv.url + '/'); await p.ev('document.fonts.ready.then(()=>1)');
  layout[name] = await p.ev(`(async()=>{
    const L=document.querySelector('.landing'); L.classList.add('is-done');
    for(const [k,name,score] of ${JSON.stringify([['home', home, homeScore], ['away', away, awayScore]])}) document.querySelectorAll('.tile--'+k+' .card--new').forEach(c=>{c.querySelector('.tile__cap').textContent=name; c.querySelector('b').textContent=score});
    ${JSON.stringify(metrics.split(','))}.forEach((v,i)=>{document.querySelectorAll('.landing .plate:not(.plate--in) b')[i].textContent=v});
    const st=document.createElement('style'); st.textContent='.landing .scene, .landing .scene *{transform:none!important;animation:none!important}.landing .scene{perspective:none!important}'; document.head.append(st);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const W=document.querySelector('.tile').getBoundingClientRect().width, cv=document.createElement('canvas').getContext('2d'), n=v=>+(v/W).toFixed(6);
    const text=(el,host)=>{ const H=host.getBoundingClientRect(), cs=getComputedStyle(el), fs=parseFloat(cs.fontSize), glyphs=[];
      const probe=document.createElement('span'); probe.style.cssText='display:inline-block;width:0;height:0'; const tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT), nodes=[]; while(tw.nextNode()) nodes.push(tw.currentNode);
      if(!nodes.length) return null; el.prepend(probe); const base=probe.getBoundingClientRect().bottom, r0=document.createRange(); r0.setStart(nodes[0],0); r0.setEnd(nodes[0],1); const drop=base-r0.getBoundingClientRect().top;
      cv.font=cs.fontWeight+' 1000px '+cs.fontFamily;
      for(const t of nodes) for(let i=0;i<t.data.length;i++){ const ch=t.data[i]; if(!ch.trim()) continue; const r=document.createRange(); r.setStart(t,i); r.setEnd(t,i+1); const q=r.getBoundingClientRect(), m=cv.measureText(ch);
        glyphs.push({ch,x:n(q.left-H.left),base:n(q.top+drop-H.top),adv:n(q.width),l:-m.actualBoundingBoxLeft/1000,r:m.actualBoundingBoxRight/1000,a:m.actualBoundingBoxAscent/1000,d:m.actualBoundingBoxDescent/1000,w:m.width/1000}); }
      probe.remove(); return {size:n(fs),spacing:cs.letterSpacing,family:cs.fontFamily.split(',')[0],color:cs.color,glyphs}; };
    const o={w:W, plates:[], tiles:{}};
    document.querySelectorAll('.landing .plate').forEach(e=>{const f=e.querySelector('.plate__face'); const num=e.querySelector('b'); o.plates.push({in:e.classList.contains('plate--in'),k:+e.style.getPropertyValue('--k'),num:num&&text(num,f),label:text(e.querySelector('i'),f)})});
    for(const k of ['home','away']){const e=document.querySelector('.tile--'+k), c=e.querySelector(':scope > .half--t .card'), l=e.querySelector('.leaf > .half--t .card'); o.tiles[k]={cap:text(c.querySelector('.tile__cap'),e),num:text(c.querySelector('b'),e),oldCap:text(l.querySelector('.tile__cap'),e),oldNum:text(l.querySelector('b'),e)};}
    { const c=getComputedStyle(document.querySelector('.tile--home b')); cv.font=c.fontWeight+' 1000px '+c.fontFamily; o.digits={}; for(const ch of '0123456789'){ const m=cv.measureText(ch); o.digits[ch]={l:-m.actualBoundingBoxLeft/1000,r:m.actualBoundingBoxRight/1000,a:m.actualBoundingBoxAscent/1000,d:m.actualBoundingBoxDescent/1000,w:m.width/1000}; } }   // for the numbers the counters roll through, which the page never sets
    const s=getComputedStyle(document.querySelector('.scene')); o.anchor=[parseFloat(s.left)/innerWidth,parseFloat(s.top)/innerHeight];
    return o})()`);
}
fs.writeFileSync(out, JSON.stringify(layout, null, 1)); await b.close(); srv.close(); setTimeout(() => process.exit(0), 1000);
