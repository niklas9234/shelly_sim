import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
const html=readFileSync('public/handy.html','utf8');
const logger=readFileSync('device/burner_logger.js','utf8');
const demo=`
{
 let input=false, uptime=0, handler
 const data=new Map(), methods=new Map()
 const Shelly={
   getComponentStatus:key=>key==='sys'?{uptime,unixtime:null}:{state:input},
   addStatusHandler:fn=>handler=fn
 }
 const Script={
   storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
   addRpcHandler:(name,fn)=>methods.set(name,fn)
 }
 ${logger}
 rpc=(name,p={})=>new Promise((result,reject)=>methods.get(name)({result,error:(code,msg)=>reject(Error(msg))},p))
 el('demo').hidden=false
 el('mode').textContent='SIMULATION'
 el('switcher').onclick=()=>{input=!input;handler({component:'input:0',delta:{state:input}});read()}
 el('advance').onclick=()=>{uptime+=600;read()}
}
`;
mkdirSync('dist',{recursive:true});
writeFileSync('dist/handy.html',html.replace('// DEMO',()=>demo));
writeFileSync('dist/anzeige.js',`HTTPServer.registerEndpoint("heizung", function(req,res) {
  res.code = 200;
  res.headers = [["Content-Type","text/html; charset=utf-8"],["Cache-Control","no-store"]];
  res.body = ${JSON.stringify(html)};
  res.send();
});
`);
writeFileSync('dist/burner_logger.js',logger);
