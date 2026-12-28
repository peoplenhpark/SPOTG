import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Invoked at build time only, with a validated local video path.
function ffmpeg(file, options, start=0) {
  try {
    return execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-nostdin','-hide_banner','-loglevel','error','-ss',String(start),
      '-protocol_whitelist','file','-i',file,'-map','0:v:0','-an','-sn',...options
    ], {windowsHide:true, maxBuffer:32*1024*1024});
  } catch (error) {
    if (error.code==='ENOENT') throw Error('장면 추출에 FFmpeg가 필요합니다. FFMPEG_PATH에 실행 파일 경로를 지정하세요.');
    throw error;
  }
}

// Rank visual changes, not evenly spaced samples. Avoid clusters of adjacent cuts.
function detectCuts(file, seconds) {
  const filter = 'fps=2:round=up,scale=160:-2,select=gte(scene\\,0),metadata=print:key=lavfi.scene_score:file=-';
  const scores = ffmpeg(file,['-vf',filter,'-f','null','-']).toString();
  const candidates = [...scores.matchAll(/pts_time:([\d.]+)\s+lavfi\.scene_score=([\d.]+)/g)]
    .map(([,at,score])=>({at:Number(at),score:Number(score)}))
    .filter(s=>s.at<seconds-1 && s.score>=0.10)
    .sort((a,b)=>b.score-a.score);
  const times = [0];
  for (const {at} of candidates) {
    if (times.every(t=>Math.abs(t-at)>=4)) times.push(at);
    if (times.length>=Math.ceil(seconds/8)) break;
  }
  return times.sort((a,b)=>a-b).map((at,i)=>({at,title:i?'장면 '+(i+1):'처음부터'}));
}

function extractFrame(file, at) {
  const bytes = ffmpeg(file,[
    '-vf','scale=400:400:force_original_aspect_ratio=decrease',
    '-frames:v','1','-c:v','mjpeg','-q:v','4','-f','image2pipe','-'
  ],at);
  assert(bytes.length>0,'장면을 추출할 수 없는 시각입니다. '+at);
  return 'data:image/jpeg;base64,'+bytes.toString('base64');
}

export function shortSummary({description, title}) {
  const message = '1분 미만 영상은 3~5문장으로 설명하세요. '+title;
  assert(typeof description==='string',message);
  const summary = description.trim().replace(/\s+/g,' ');
  const segmenter = new Intl.Segmenter('ko',{granularity:'sentence'});
  const sentences = [...segmenter.segment(summary)];
  assert(sentences.length>=3 && sentences.length<=5,message);
  return summary;
}

export function videoScenes(item, file, suppliedPoster) {
  if (item.seconds<60) return [];
  // Reviewed cues take precedence, including for a continuous, single-camera demo.
  const scenes = item.scenes ?? (file ? detectCuts(file,item.seconds) : null);
  assert(Array.isArray(scenes) && scenes.length,'주요 장면의 시간과 대표 화면을 지정하세요. '+item.title);
  let previous=-1;
  return scenes.map(({at,title,poster})=>{
    assert(Number.isFinite(at) && at>=0 && at<item.seconds && at>previous,'장면 시각과 순서를 확인하세요. '+item.title);
    assert(typeof title==='string' && title.trim(),'장면 이름이 필요합니다. '+item.title);
    assert(file || (poster && Number.isInteger(at)),'YouTube 장면에는 초 단위 시각과 이미지가 필요합니다. '+item.title);
    previous=at;
    return {at,title,image:poster ? suppliedPoster(poster) : extractFrame(file,at)};
  });
}

export function sceneTime(at) {
  const pad=n=>String(Math.floor(n)).padStart(2,'0');
  const fraction = String(Math.floor(at*1000)%1000).padStart(3,'0').replace(/0+$/,'');
  return (at>=3600 ? pad(at/3600)+':' : '')+pad(at/60%60)+':'+pad(at%60)+(fraction ? '.'+fraction : '');
}
