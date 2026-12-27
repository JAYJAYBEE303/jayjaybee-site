// Lays out the crops strip.py made: node strip.mjs <work folder> <out folder>  ->  roll-newcastle.png, roll-brentford.png
import { launch } from './cdp.mjs'; import fs from 'node:fs';
const [dir, out] = process.argv.slice(2), data = JSON.parse(fs.readFileSync(`${dir}/strip.json`)), b = await launch(), p = await b.page(); await p.size(1400, 900);
for (const r of Object.values(data)) {
  const img = s => `<img src="data:image/png;base64,${fs.readFileSync(`${dir}/${s.f}`).toString('base64')}">`;
  const row = x => `<div class="r"><div class="l"><b>${x.label}</b><span>${x.ms ? `${x.ms} ms, ${x.shots.length} frames` : 'still'}</span></div>${x.shots.map(img).join('')}</div>`;
  await p.ev(`document.body.innerHTML=${JSON.stringify(`<style>body{margin:0;background:#0d1117;color:#e6edf3;font:15px system-ui;width:max-content}main{padding:20px 24px 24px;width:max-content}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 14px;color:#a7b0ba}.r{display:flex;gap:4px;align-items:center;margin-top:4px}.l{width:132px;display:grid}.l b{font-size:18px}.l span{color:#a7b0ba;font-size:13px}img{width:176px;height:176px;display:block}</style><main><h1>${r.title}</h1><p>One row for each falling leaf, every frame at 30 a second. First leaf lifts at ${r.lift} s, last one lands at ${r.land} s.</p>${r.rows.map(row).join('')}</main>`)}; Promise.all([...document.images].map(i=>i.decode())).then(()=>1)`);
  const [w, h] = await p.ev('(m=>[Math.ceil(m.width),Math.ceil(m.height)])(document.querySelector("main").getBoundingClientRect())'); await p.size(w, h); await p.shot(`${out}/roll-${r.title.toLowerCase()}.png`); }
await b.close(); setTimeout(() => process.exit(0), 1000);
