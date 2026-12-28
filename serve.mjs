import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('./dist/回桌.html',import.meta.url));
const server=createServer((req,res)=>{
  if(req.url?.split('?')[0]!=='/'){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});res.end(html);
});
server.on('error',e=>{console.error(e.message);process.exitCode=1;});
server.listen(4178,'127.0.0.1',()=>console.log('回桌已启动：http://127.0.0.1:4178/  ·  Ctrl+C 停止'));
