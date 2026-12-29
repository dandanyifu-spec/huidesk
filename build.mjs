import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const project=new URL('./',import.meta.url);
const read=name=>readFile(new URL(name,project),'utf8');
const parts=[];
for(const name of ['model','store','sync-config','cloud-sync','sync-panel','audio','focus-audio','demo-effects','scene','view','app']) {
  const source=await read(name+'.mjs');
  parts.push(source.replace(/^import .*?;\r?\n/gm,'').replace(/^export /gm,''));
}
const styles=await read('style.css');
const tracks={};
for(const key of ['rain','waves','woods','pad']){
  tracks[key]=await readFile(new URL('sounds/'+key+'.wav',project),'base64');
}
const html=(await read('index.html'))
  .replace('id="soundSources">{}</script>',()=>'id="soundSources">'+JSON.stringify(tracks)+'</script>')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+styles+'</style>')
  .replace('<script type="module" src="app.mjs"></script>',()=>inline(parts.join('\n\n')));
function inline(js){return '<script type="module">\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>';}
const destination=new URL('dist/',project);
await mkdir(destination,{recursive:true});
await writeFile(new URL('回桌.html',destination),html,'utf8');
console.log(fileURLToPath(new URL('回桌.html',destination)));
