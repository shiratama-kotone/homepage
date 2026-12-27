(()=>{
'use strict';
const $=id=>document.getElementById(id);
let loaded=null, outputBlob=null, outputName='';
const status=(s)=>$('status').textContent=s;
const countNotes=s=>(s.match(/[1-4]/g)||[]).length;
function transformTja(text,factor){
 let inside=false, notesBefore=0, notesAfter=0, bigAfter=0, measures=0;
 const lines=text.split(/(\r\n|\n|\r)/);
 for(let i=0;i<lines.length;i+=2){
  const line=lines[i];
  const trimmed=line.trim();
  // Scale balloon hit requirements in the #BALLOON header by the same multiplier.
  if(!inside&&/^#BALLOON\s*:/i.test(trimmed)){
   const colon=line.indexOf(':');
   const prefix=line.slice(0,colon+1);
   const valueAndComment=line.slice(colon+1);
   const commentAt=valueAndComment.indexOf('//');
   const values=commentAt>=0?valueAndComment.slice(0,commentAt):valueAndComment;
   const comment=commentAt>=0?valueAndComment.slice(commentAt):'';
   lines[i]=prefix+values.replace(/\d+/g,n=>String(Number(n)*factor))+comment;
   continue;
  }
  if(/^#START\b/i.test(trimmed)){inside=true;continue;}
  if(/^#END\b/i.test(trimmed)){inside=false;continue;}
  if(!inside||!trimmed||trimmed.startsWith('#'))continue;
  // Separate inline comments first. TJA files often put // comments after note data.
  // Commas remain untouched as measure boundaries.
  const commentAt=line.indexOf('//');
  const notePart=commentAt>=0?line.slice(0,commentAt):line;
  const commentPart=commentAt>=0?line.slice(commentAt):'';
  if(!/^[0-9,\s]+$/.test(notePart))continue;
  let transformed='';
  for(const ch of notePart){
   if(ch===','){transformed+=ch;measures++;continue;}
   if(/\s/.test(ch)){transformed+=ch;continue;}
   if(/[1-4]/.test(ch)){
    notesBefore++; transformed+=ch.repeat(factor); notesAfter+=factor;
    if(ch==='3'||ch==='4')bigAfter+=factor;
   }else if(/[5-9]/.test(ch)){
    // Special-note markers are not duplicated. Keep the marker and subdivide its remaining cells as rests.
    transformed+=ch+'0'.repeat(factor-1);
   }else if(ch==='0')transformed+='0'.repeat(factor);
   else transformed+=ch;
  }
  lines[i]=transformed+commentPart;
 }
 return {text:lines.join(''),notesBefore,notesAfter,bigAfter,measures};
}
$('factor').addEventListener('change',()=>{$('custom').hidden=$('factor').value!=='custom';});
$('file').addEventListener('change',async e=>{
 loaded=null;outputBlob=null;$('convert').disabled=true;$('resultPanel').hidden=true;
 const f=e.target.files?.[0];if(!f){status('ファイルが選択されていないよ。');return;}
 try{
  const readEncoding=$('readEncoding').value;
  const isZip=/\.zip$/i.test(f.name)||f.type==='application/zip';
  if(isZip){
   if(typeof JSZip==='undefined')throw new Error('ZIPライブラリを読み込めなかったよ。通信状態を確認してね。');
   const zip=await JSZip.loadAsync(f,{decodeFileName:bytes=>new TextDecoder('shift_jis').decode(bytes)});
   const entries=Object.values(zip.files).filter(x=>!x.dir&&/\.tja$/i.test(x.name));
   if(!entries.length)throw new Error('ZIPの中にTJAファイルが見つからないよ。');
   const chosen=entries[0];loaded={kind:'zip',zip,tjaName:chosen.name,name:f.name,readEncoding};
   status(`読み込み完了：${f.name}\nTJA：${chosen.name}${entries.length>1?`\n※TJAが${entries.length}個あるため、先頭の譜面を変換するよ。`:''}`);
  }else if(/\.tja$/i.test(f.name)){
   loaded={kind:'tja',text:new TextDecoder(readEncoding).decode(await f.arrayBuffer()),name:f.name,readEncoding};status(`読み込み完了：${f.name}`);
  }else throw new Error('TJAまたはZIPファイルを選んでね。');
  $('convert').disabled=false;
 }catch(err){status('読み込みエラー：'+err.message);}
});
$('convert').addEventListener('click',async()=>{
 if(!loaded)return;
 let factor=$('factor').value==='custom'?Number($('custom').value):Number($('factor').value);
 if(!Number.isInteger(factor)||factor<2||factor>32){status('倍率は2〜32の整数にしてね。');return;}
 $('convert').disabled=true;status('変換中…');
 try{
  const source=loaded.kind==='zip'?new TextDecoder(loaded.readEncoding).decode(await loaded.zip.file(loaded.tjaName).async('uint8array')):loaded.text;
  if(!/#START\b/i.test(source)||!/#END\b/i.test(source))throw new Error('#START または #END が見つからないよ。');
  const result=transformTja(source,factor);
  if(!result.notesBefore)throw new Error('変換できる音符が見つからなかったよ。');
  const suffix=`_x${factor}`;
  const writeEncoding=$('writeEncoding').value;
  const outputEncoding=writeEncoding==='utf-8'?'UTF8':writeEncoding==='euc-jp'?'EUCJP':'SJIS';
  const encoded=Encoding.convert(Encoding.stringToCode(result.text),{to:outputEncoding,from:'UNICODE',type:'uint8array'});
  if(loaded.kind==='zip'){
   loaded.zip.file(loaded.tjaName,encoded);
   outputBlob=await loaded.zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6}});
   outputName=loaded.name.replace(/\.zip$/i,'')+suffix+'.zip';
  }else{
   outputBlob=new Blob([encoded],{type:`text/plain;charset=${writeEncoding}`});
   outputName=loaded.name.replace(/\.tja$/i,'')+suffix+'.tja';
  }
  $('before').textContent=result.notesBefore.toLocaleString();$('after').textContent=result.notesAfter.toLocaleString();$('big').textContent=result.bigAfter.toLocaleString();$('measures').textContent=result.measures.toLocaleString();$('resultPanel').hidden=false;
  status(`変換完了！ ${factor}倍の譜面を作成したよ。\n元の音符：${result.notesBefore.toLocaleString()}個 → ${result.notesAfter.toLocaleString()}個\n小節区切りとBPMなどの命令は維持しているよ。`);
 }catch(err){outputBlob=null;status('変換エラー：'+err.message);}finally{$('convert').disabled=false;}
});
$('download').addEventListener('click',()=>{if(!outputBlob)return;const url=URL.createObjectURL(outputBlob);const a=document.createElement('a');a.href=url;a.download=outputName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);});
$('reset').addEventListener('click',()=>{loaded=null;outputBlob=null;$('file').value='';$('convert').disabled=true;$('resultPanel').hidden=true;status('TJAまたはZIPファイルを選択してね。');});
})();
