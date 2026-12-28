import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { videoScenes, sceneTime, shortSummary } from '../src/scenes.mjs';

const cue = at=>({at,title:'장면 '+at,poster:'frame-'+at+'.jpg'});
const reviewed = (seconds, times, file)=>videoScenes(
  {seconds,scenes:times.map(cue)},file,name=>'./media/'+name
);

test('clips under one minute never get scene links', ()=>{
  assert.deepEqual(reviewed(59.99,[0,12],'short.mp4'),[]);
  assert.deepEqual(videoScenes({seconds:44.5},'short.mp4'),[]);
});

test('short clips use a single paragraph of three to five sentences', ()=>{
  const summary = '화면을 연다. 설정을 선택한다. 표시를 확인한다.';
  assert.equal(shortSummary({description:summary.replaceAll('. ','.\n')}),summary);
  const five = summary+' 메뉴를 닫는다. 변경 사항을 확인한다.';
  assert.equal(shortSummary({description:five}),five);
  for (const description of [undefined, '', '화면을 연다. 메뉴를 닫는다.', five+' 다시 연다.']) {
    assert.throws(()=>shortSummary({description}),/3~5문장/);
  }
});

test('the one-minute boundary accepts reviewed cues and preserves playback times', ()=>{
  assert.deepEqual(reviewed(60,[0,18,42]).map(s=>s.at),[0,18,42]);
  assert.equal(reviewed(60,[18])[0].image,'./media/frame-18.jpg');
  assert.equal(reviewed(60,[12.5],'demo.mp4')[0].at,12.5);
  assert.equal(sceneTime(60),'01:00');
  assert.equal(sceneTime(9.5),'00:09.5');
  assert.equal(sceneTime(3662),'01:01:02');
});

test('reject invalid times and missing images for online-only sources', ()=>{
  for (const times of [[],[-1],[60],[7,7],[9,5],[1.5]]) {
    assert.throws(()=>reviewed(60,times),assert.AssertionError);
  }
  assert.throws(()=>videoScenes({seconds:61,scenes:[{at:6,title:'시작'}]}),assert.AssertionError);
});

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
test('extract distinct JPEG frames at uneven scene changes', {
  skip:spawnSync(ffmpeg,['-version'],{windowsHide:true}).status!==0 && 'FFmpeg unavailable'
}, t=>{
  const dir = mkdtempSync(join(tmpdir(),'spotg-scenes-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file = join(dir,'test.mp4');
  const video = 'color=black:s=96x64:r=4:d=9.5[a];color=white:s=96x64:r=4:d=26[b];'+
    'color=red:s=96x64:r=4:d=24.5[c];[a][b][c]concat=n=3:v=1:a=0';
  execFileSync(ffmpeg,['-loglevel','error','-f','lavfi','-i',video,'-c:v','mpeg4',file],{windowsHide:true});
  const frames = videoScenes({seconds:60},file);
  assert.deepEqual(frames.map(s=>s.at),[0,9.5,35.5]);
  assert.equal(new Set(frames.map(s=>s.image)).size,3);
  for (const frame of frames) assert.ok(frame.image.startsWith('data:image/jpeg;base64,/9j/'));
});
