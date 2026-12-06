import {test} from 'node:test';
import assert from 'node:assert/strict';
import {traceVerticalIntervals,intervalsFromVerifiedRows,drawIntervalChart} from '../supabase/functions/radin-instagram-production/interval-chart.mjs';
test('traced age axis preserves every relationship, with no made-up printed ages or pasted raster',()=>{
 const a=[[0,950],[10,900],[20,850],[30,800],[40,750],[50,700],[60,650],[70,600],[80,550]];
 const chart=traceVerticalIntervals({anchors:a,ceiling:85,segments:Array.from({length:13},(_,i)=>({label:'رابطه '+i,startY:950-i*3,endY:810-i*21}))});
 assert.equal(chart.rows.length,13);assert.equal(chart.ticks.at(-1),80);assert.equal(chart.precision,'visually-traced');
 assert.equal(chart.rows[0].end,28);assert.equal(chart.rows.at(-1).end,78.4);
 const svg=drawIntervalChart(chart,(s)=>'<text>'+s+'</text>');
 assert.match(svg,/رابطه 12/);assert.match(svg,/>۸۰</);assert.doesNotMatch(svg,/<image|78\.4/);
 assert.throws(()=>traceVerticalIntervals({anchors:[[0,100],[10,150]],ceiling:90,segments:[]}),/calibration_invalid/);
});
test('explicit intervals require evidenced start AND end, never a single OCR guess',()=>{
 const r=[{label:'گروه الف',value:'۱۰ تا ۳۰',source_index:1,evidence:'گروه الف ۱۰ تا ۳۰ سال'},{label:'گروه ب',value:'۲۰ تا ۴۰',source_index:1,evidence:'گروه ب ۲۰ تا ۴۰ سال'}];
 const g={narrative:'interval',unit:'سال',rows:r};assert.equal(intervalsFromVerifiedRows(g).rows[1].end,40);
 assert.equal(intervalsFromVerifiedRows({...g,rows:[r[0],{...r[1],value:'۴۰'}]}),null);
 assert.equal(intervalsFromVerifiedRows({...g,rows:[r[0],{...r[1],evidence:undefined}]}),null);
});
