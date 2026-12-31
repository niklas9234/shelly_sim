import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../public/handy.html',import.meta.url),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];

test('phone has no persistent archive, file transfer or burner controls',()=>{
  assert.doesNotMatch(html,/\/sim\/|HTTPServer|Shelly.addStatusHandler|Brenner EIN|Brenner AUS|sessionStorage|indexedDB|type="file"|\.download=|Archiv/i);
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
      {phone_clock:true,logger_epoch:1800000000,storage_ok:true,oldest_seq:seq,newest_seq:seq,stored_runs:1}:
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

test('only rate and price survive reload and bad measurement sequences block printing',async()=>{
  const storage=new Map();
  function open(){
    const fields={};
    const ctx={
      document:{getElementById:id=>fields[id]??={value:''},querySelector:()=>({replaceChildren(){}}),createElement:()=>({append(){}})},
      location:{pathname:'/auswertung'},window:{addEventListener(){}},
      localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
      fetch:async path=>({ok:true,json:async()=>path.endsWith('Status')?
        {phone_clock:true,logger_epoch:1800000000,storage_ok:true,oldest_seq:1,newest_seq:2,stored_runs:2}:
        {accepted:true,runs:ctx.rows}})
    };
    runInNewContext(code,ctx);
    return {fields,ctx};
  }
  const a=open().fields;
  a.rate.valueAsNumber=2.3;
  a.price.valueAsNumber=1.05;
  a.sample.onclick();
  a.save.onclick();
  a.clear.onclick();
  assert.deepEqual([...storage.values()].map(v=>JSON.parse(v)),[{rate:2.3,price:1.05}]);
  const {fields,ctx}=open();
  assert.equal(fields.rate.value,2.3);
  assert.equal(fields.price.value,1.05);
  for(const [rows,message] of [
    [[{seq:2,start:4,end:10}],/Sequenzlücke/],
    [[{seq:1,start:1,end:8},{seq:2,start:7,end:12}],/Überlappende/]
  ]){
    ctx.rows=rows;
    await fields.read.onclick();
    assert.match(fields.warn.textContent,message);
    assert.equal(fields.pdf.disabled,true);
  }
});
