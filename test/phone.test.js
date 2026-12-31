import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../public/handy.html',import.meta.url),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];
const merge=runInNewContext(code.slice(0,code.indexOf('let archive='))+'\nmerge',{location:{protocol:'file:'}});

test('phone contains no simulator controls or device-side server',()=>{
  assert.doesNotMatch(html,/\/sim\/|HTTPServer|Shelly.addStatusHandler|Brenner EIN|Brenner AUS/);
  assert.doesNotThrow(()=>new Function(code));
});

test('phone archive deduplicates, upgrades undated runs and rejects conflicts',()=>{
  const packet={device:'test',time:100,rows:[{seq:1,start:null,end:null,duration:20}]};
  const old=merge(null,packet);
  const updated=merge(old,{...packet,rows:[{seq:1,start:10,end:30},{seq:2,start:40,end:50}]});
  const result=merge(updated,packet);
  assert.equal(result.rows.length,2);
  assert.equal(result.rows[0].start,10);
  assert.throws(()=>merge(result,{...packet,device:'other'}));
  assert.throws(()=>merge(result,{...packet,rows:[{seq:1,start:15,end:35}]}));
  assert.throws(()=>merge(result,{...packet,rows:[{seq:1,start:30,end:15}]}));
  assert.equal(old.rows[0].start,null);
});
