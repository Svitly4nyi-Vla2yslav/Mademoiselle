import { mkdtemp, mkdir, readdir, stat, copyFile, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const output=resolve('test-results/media-candidates');
await mkdir(output,{recursive:true});
const work=await mkdtemp(join(tmpdir(),'mademoiselle-webp-'));
const results=[];
const ffmpeg=args=>{
  const result=spawnSync('ffmpeg',['-hide_banner','-nostdin',...args],{encoding:'utf8',maxBuffer:8*1024*1024});
  if(result.error||result.status!==0)throw result.error||Error(result.stderr);
  return result.stderr;
};
const frames=async dir=>(await readdir(dir)).filter(f=>/^frame-\d{4}\.webp$/.test(f)).sort();
const bytes=async(dir,names)=>(await Promise.all(names.map(n=>stat(join(dir,n))))).reduce((s,x)=>s+x.size,0);
try{
  for(const variant of ['desktop','mobile']){
    const base=resolve('public/media/interior',variant);
    const original=await frames(base);
    const before=await bytes(base,original);
    for(const quality of [64,60]){
      const dest=join(work,variant+'-'+quality);
      await mkdir(dest);
      const width=variant==='desktop'?1280:720;
      ffmpeg(['-v','error','-y','-i','media-source/interior/'+variant+'.mp4','-an','-vf','fps=15,scale='+width+':-2:flags=lanczos','-c:v','libwebp','-quality',String(quality),'-compression_level','6','-start_number','0',join(dest,'frame-%04d.webp')]);
      const candidate=await frames(dest);
      if(candidate.join()!==original.join())throw Error('Frame count or order changed: '+variant);
      const after=await bytes(dest,candidate);
      const report=ffmpeg(['-framerate','15','-start_number','0','-i',join(base,'frame-%04d.webp'),'-framerate','15','-start_number','0','-i',join(dest,'frame-%04d.webp'),'-lavfi','ssim','-f','null','-']);
      const ssim=Number(report.match(/All:([\d.]+)/)?.[1]);
      if(!Number.isFinite(ssim))throw Error('Missing SSIM result');
      results.push({variant,quality,width,fps:15,frames:candidate.length,beforeBytes:before,afterBytes:after,ssim,percentSaved:100*(before-after)/before});
      for(const index of [0,Math.floor(candidate.length/2),candidate.length-1]){
        const filename=candidate[index];
        await copyFile(join(base,filename),join(output,variant+'-original-'+filename));
        await copyFile(join(dest,filename),join(output,variant+'-q'+quality+'-'+filename));
      }
    }
  }
  await writeFile(join(output,'comparison.json'),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
}finally{await rm(work,{recursive:true,force:true});}
