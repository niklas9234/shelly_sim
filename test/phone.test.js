import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../public/handy.html',import.meta.url),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];

test('phone has no persistent archive, file transfer or burner controls',()=>{
  assert.doesNotMatch(html,/\/sim\/|HTTPServer|Shelly.addStatusHandler|Brenner EIN|Brenner AUS|localStorage|sessionStorage|indexedDB|type="file"|\.download=|Archiv/i);
});

test('each read replaces the snapshot, pagehide and discard clear it',async()=>{
  const fields={}, events={};
  let seq=3;
  const document={
    getElementById:id=>fields[id]??={value:'',replaceChildren(){}},
    createElement:()=>({append(){}}),querySelector:()=>({replaceChildren(){}})
  };
  const ctx={document,location:{pathname:'/auswertung'},window:{addEventListener:(k,v)=>events[k]=v},
    fetch:async path=>({ok:true,json:async()=>path.endsWith('Status')?
      {storage_ok:true,oldest_seq:seq,newest_seq:seq,stored_runs:1}:
      {accepted:true,runs:[{seq,start:null,end:null,duration:seq}]}})};
  runInNewContext(code,ctx);
  await fields.read.onclick();
  assert.equal(fields.total.textContent,'0 h 0 min 3 s');
  seq++;
  await fields.read.onclick();
  assert.equal(fields.total.textContent,'0 h 0 min 4 s');
  events.pagehide();
  assert.equal(runInNewContext('shown',ctx),null);
  fields.sample.onclick();
  fields.clear.onclick();
  assert.equal(runInNewContext('shown',ctx),null);
});
