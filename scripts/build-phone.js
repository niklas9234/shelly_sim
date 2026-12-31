import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {minify} from 'terser';

mkdirSync('dist',{recursive:true});
// Preserve device syntax. Only rename local variables and remove whitespace.
const logger=readFileSync('device/burner_logger.js','utf8');
const output=await minify(logger,{compress:false,mangle:{toplevel:true},format:{semicolons:true}});
writeFileSync('dist/burner_logger.js',output.code+'\n');

const page=readFileSync('public/handy.html','utf8');
const script=page.split('<script>')[1].split('</script>')[0];
const js=await minify(script,{mangle:{toplevel:true}});
const shell=page.replace(/<script>[\s\S]*?<\/script>/,'<script src="heizungjs"></script>');
// The device serves static assets only. No logging storage or secrets here.
function endpoint(name,type,body){
  return `HTTPServer.registerEndpoint("${name}", function(req,res) {
  res.code = 200;
  res.headers = [["Content-Type","${type}; charset=utf-8"],["Cache-Control","no-store"],["X-Frame-Options","DENY"]];
  res.body = ${JSON.stringify(body)};
  res.send();
});\n`;
}
writeFileSync('dist/anzeige.js',endpoint('heizung','text/html',shell)+endpoint('heizungjs','application/javascript',js.code));
// Mirror the same two responses in the local simulator.
writeFileSync('dist/heizung.html',shell);
writeFileSync('dist/heizungjs.js',js.code);
