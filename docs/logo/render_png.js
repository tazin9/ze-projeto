const { chromium } = require('playwright'); const fs=require('fs');
const P='/home/claude/ze-projeto/apps/web/public/';
const jobs=[['a.svg','pwa-192x192.png',192],['a.svg','pwa-512x512.png',512],['a-mask.svg','maskable-icon-512x512.png',512],['a-mask.svg','apple-touch-icon.png',180],['a.svg','favicon-32x32.png',32]];
(async()=>{const b=await chromium.launch();for(const [src,out,z] of jobs){const p=await b.newPage({viewport:{width:z,height:z}});
await p.setContent(`<style>*{margin:0}</style><img src="data:image/svg+xml;base64,${fs.readFileSync('./'+src).toString('base64')}" width=${z} height=${z} style="display:block">`);
await p.screenshot({path:P+out,omitBackground:true});await p.close();}await b.close();})();
