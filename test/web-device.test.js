import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {Simulator} from '../src/simulator.js';
import {cycle,log,status,epoch} from '../test-support/logger.js';

const asset=name=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');

test('packaged web script registers both assets without touching storage',()=>{
  const routes=new Map();
  runInNewContext(asset('anzeige.js'),{HTTPServer:{registerEndpoint:(name,fn)=>routes.set(name,fn)}});
  assert.deepEqual([...routes.keys()],['heizung','heizungjs']);
  for(const [name,file] of [['heizung','heizung.html'],['heizungjs','heizungjs.js']]){
    let sent=0;
    const res={send:()=>sent++};
    routes.get(name)({method:'GET'},res);
    assert.equal(sent,1);
    assert.equal(res.code,200);
    assert.equal(res.body,asset(file));
    assert.match(res.headers[0][1],name==='heizung'?/text\/html/:/javascript/);
  }
  assert.match(asset('heizung.html'),/src="heizungjs"/);
});

test('packaged logger survives wrap, sync and reboot with 200 visible intervals',t=>{
  const dir=mkdtempSync(join(tmpdir(),'i4web-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const sim=new Simulator(dir,'dist/burner_logger.js');
  const r=sim.runtime;
  for(let i=0;i<251;i++)cycle(r,60);
  assert.equal(r.rpc('Script.SyncBurnerClock',{epoch:epoch+251*60}).accepted,true);
  r.restart();
  assert.equal(status(r).stored_runs,200);
  assert.equal(status(r).storage_ok,true);
  assert.equal(sim.storage.length,7);
  assert.deepEqual(log(r,{limit:1}).runs,[{seq:52,start:epoch+51*60,end:epoch+52*60}]);
});

test('incompatible old ring is left intact',t=>{
  const dir=mkdtempSync(join(tmpdir(),'i4legacy-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const sim=new Simulator(dir,'dist/burner_logger.js');
  const before=sim.storage.getItem('metaA');
  sim.storage.setItem('b5','legacy');
  sim.runtime.restart();
  assert.equal(status(sim.runtime).recording_paused,true);
  cycle(sim.runtime);
  assert.equal(sim.storage.getItem('metaA'),before);
  assert.equal(sim.storage.getItem('b5'),'legacy');
});
