import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,page,begin,settings,tick,settle,daily,dayKey} from '../model.mjs';
import {view,clockText} from '../view.mjs';
const at=n=>({mono:n,wall:1700000000000+n});
test('A04 参数与边界',()=>{
  for(const pair of [['35','3'],[' 1 ','1'],['180','12'],['20','2']])assert.ok(settings(...pair));
  for(const pair of [['','1'],['1','13'],['181','1'],['1.5','1'],['0','3'],['-1','1']])assert.ok(!settings(...pair));
});
test('A05–07 达标、主动结算和整周期',()=>{
  let s=begin(page(initial(),'setup'),at(0)), total=0;
  for(const [index,seconds] of [2305,2100,2100].entries()){
    if(index)s=begin({...s,page:'review'},at(total),false);
    for(let i=1;i<=seconds;i++){
      s=tick(s,at(total),at(total+1000));total+=1000;
      if(i===2099)assert.equal(settle(s,at(total)).record,undefined);
      if(i===2100)assert.ok(s.round.running && s.round.reached!==null);
    }
    const r=settle(s,at(total));assert.equal(r.record.ms,seconds*1000);
    s=r.state; assert.equal(s.page,index===2?'summary':'recover');
  }
  assert.equal(s.cycle.completed,3);assert.equal(total,6505000);
});
test('A08 跨午夜的前台区间',()=>{
  const start=Date.parse('2026-12-01T15:50:00Z'), min=60000;
  const record={zone:'Asia/Shanghai',start,reached:start+20*min,end:start+20*min,complete:true,
    spans:[{start,end:start+8*min,ms:8*min},{start:start+13*min,end:start+20*min,ms:7*min}]};
  const days=daily([record]);assert.equal(days.get('2026-12-01').ms,8*min);assert.equal(days.get('2026-12-02').completed,1);
  assert.equal(days.get('2026-12-02').ms,7*min);
  const crossing={...record,spans:[{start,end:start+20*min,ms:20*min}]};
  assert.equal(daily([crossing]).get(dayKey(start,record.zone)).ms,10*min);
});
test('A09 异常间隔不计，退出保留中断时长',()=>{
  let s=begin(page(initial(),'setup'),at(0));s=tick(s,at(0),at(1000));
  for(const dt of [{mono:1001,wall:at(28800000).wall},at(28800000),{mono:2000,wall:at(0).wall}]){
    const stopped=tick(s,at(1000),dt);assert.equal(stopped.round.ms,1000);assert.equal(stopped.round.running,false);
    const {state,record}=settle(stopped,dt,true);assert.equal(state.cycle.completed,0);assert.equal(record.complete,false);
  }
});
test('A02 三档反馈的四个边界和活动时间',()=>{
  for(const [sec,text] of [[44,'这么快'],[45,'正好'],[179,'正好'],[180,'没关系']])
    assert.ok(view({...initial(),page:'seat',waterMs:sec*1000},[]).includes(text));
  let s={...initial(),page:'move',stepMs:14998};
  s=tick(s,at(0),at(1));assert.equal(s.page,'move');
  s=tick(s,at(1),at(2));assert.equal(s.page,'water');assert.equal(s.stepMs,0);
});
test('A03 冥想到时只打开一次，关闭后保持到时状态',()=>{
  const s={...initial(),page:'med',stepMs:239000,overlay:true};
  const first=tick(s,at(0),at(1000));assert.ok(first.overlay&&first.prompted);
  const again=tick({...first,overlay:false},at(1000),at(2000));
  assert.equal(again.stepMs,240000);assert.equal(again.overlay,false);assert.equal(again.page,'med');
});
test('A09a 两种计时模式离开十分钟，手动继续五秒',()=>{
  for(const [ms,frozen,continued] of [[900000,'20:00','19:55'],[2305000,'38:25','38:30']]){
    const start=begin(page(initial(),'setup'),at(0));
    start.round.ms=ms;start.round.reached=ms>=start.round.goal?at(0).wall:null;
    let s=tick(start,at(0),at(0),'页面已隐藏');
    s=tick(s,at(0),at(600000));s=tick(s,at(600000),at(630000));assert.equal(clockText(s),frozen);
    s={...s,round:{...s.round,running:true}};
    s=tick(s,at(630000),at(635000));assert.equal(clockText(s),continued);
  }
});
