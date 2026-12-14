import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const output=resolve('test-results/performance');
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
const results={};
try {
  for(const [name,dir,port] of [['before','baseline',4174],['after','.',4175]]) {
    const url='http://127.0.0.1:'+port+'/';
    const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:resolve(dir),stdio:'inherit'});
    try {
      for(let i=0;;i++){
        try{if((await fetch(url)).ok)break;}catch{}
        if(i>=50)throw Error('Preview did not start: '+name);
        await new Promise(r=>setTimeout(r,200));
      }
      results[name]={};
      for(const [variant,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
        const runs=[];
        for(let trial=0;trial<3;trial++){
          const page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:variant==='mobile',hasTouch:variant==='mobile'});
          try{
            let manifestRequests=0;
            page.on('request',r=>{if(new URL(r.url()).pathname==='/brand/assets.json')manifestRequests++;});
            await page.addInitScript(()=>{
              window.__motionMetrics={draws:0,repeatDraws:0};
              const last=new WeakMap(), original=CanvasRenderingContext2D.prototype.drawImage;
              CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
                if(this.canvas.classList.contains('sequence-canvas')){
                  const previous=last.get(this.canvas);
                  const key=[image.src,this.canvas.width,this.canvas.height].join('|');
                  window.__motionMetrics.draws++;
                  if(previous===key)window.__motionMetrics.repeatDraws++;
                  last.set(this.canvas,key);
                }
                return original.call(this,image,...args);
              };
            });
            await page.coverage.startCSSCoverage();
            await page.goto(url);
            await page.getByRole('button',{name:'Ablehnen',exact:true}).click();
            await page.waitForFunction(()=>document.querySelector('.brand-logo')?.getAttribute('src')?.endsWith('logo-light.webp'));
            await page.waitForFunction(()=>document.querySelector('#start canvas')?.classList.contains('is-ready'));
            await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';});
            const trace=await page.evaluate(async()=>{
              const stage=document.querySelector('#start .sequence-stage');
              const start=Number(stage.dataset.scrollStart),end=Number(stage.dataset.scrollEnd);
              const frameIntervals=[];
              let previous=performance.now();
              const t0=previous;
              await new Promise(resolve=>{
                const step=now=>{
                  const elapsed=now-t0;
                  frameIntervals.push(now-previous);previous=now;
                  const progress=Math.min(1,elapsed/2400);
                  window.scrollTo(0,start+(end-start)*(.05+.9*progress));
                  if(progress<1)requestAnimationFrame(step);else resolve();
                };
                requestAnimationFrame(step);
              });
              return frameIntervals.sort((a,b)=>a-b);
            });
            await page.waitForTimeout(500);
            const canvas=await page.evaluate(()=>({...window.__motionMetrics}));
            await page.locator('.menu-preview button').nth(2).click();
            await page.waitForFunction(()=>document.querySelector('.food-detail')?.dataset.art==='generated'&&document.querySelector('.food-card.is-active img')?.naturalWidth>0);
            const svgCount=await page.locator('.food-card .product-art').count();
            if(trial===0)await page.screenshot({path:output+'/'+name+'-'+variant+'-menu.png'});
            const coverage=(await page.coverage.stopCSSCoverage()).map(x=>({url:new URL(x.url).pathname,bytes:x.text.length,covered:x.ranges.reduce((s,r)=>s+r.end-r.start,0)}));
            runs.push({manifestRequests,svgCount,...canvas,scrollFrameIntervalP95Ms:trace[Math.floor((trace.length-1)*.95)],cssCoverage:coverage});
          }finally{await page.close();}
        }
        results[name][variant]=runs;
      }
    }finally{server.kill();}
  }
}finally{await browser.close();}
await writeFile(output+'/comparison.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results,null,2));
