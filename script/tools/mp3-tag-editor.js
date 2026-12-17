(() => {
  const $ = (id) => document.getElementById(id);
  const audioExts = new Set(["mp3","wav","m4a","mp4","aac","ogg","oga","flac","opus","webm","aif","aiff"]);
  const fields = ["title","artist","album","albumArtist","composer","genre","year","track","disc","comment"];
  const rows = [];
  let currentId = null, directoryHandle = null, directWrite = false;
  let artworkOverride = null, artworkRemoved = false, artUrl = null;
  const extOf = (name) => (name.split(".").pop() || "").toLowerCase();
  const isAudio = (file) => audioExts.has(extOf(file.name)) || (file.type || "").startsWith("audio/");
  const isMp3 = (file) => extOf(file.name) === "mp3";
  const setStatus = (message) => { $("mp3-status").textContent = message; };
  const setProgress = (value, message) => {
    $("mp3-progress").hidden = false; $("mp3-progress").value = value;
    if (message) setStatus(message);
  };
  const emptyMeta = () => Object.fromEntries(fields.map((key) => [key, ""]));
  const syncsafe = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
  const readSyncsafe = (b,p) => (b[p]<<21)|(b[p+1]<<14)|(b[p+2]<<7)|b[p+3];
  const readU32 = (b,p) => ((b[p]*0x1000000)+(b[p+1]<<16)+(b[p+2]<<8)+b[p+3])>>>0;
  const writeU32 = (n) => [(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];

  function decodeText(bytes, encoding) {
    try {
      const enc = encoding===1 ? "utf-16" : encoding===2 ? "utf-16be" : encoding===3 ? "utf-8" : "iso-8859-1";
      return new TextDecoder(enc).decode(bytes).replace(/\0+$/g,"");
    } catch (_) { return ""; }
  }
  function splitZero(bytes,start,wide) {
    if(wide){for(let i=start;i+1<bytes.length;i+=2)if(bytes[i]===0&&bytes[i+1]===0)return [bytes.slice(start,i),i+2];}
    else{for(let i=start;i<bytes.length;i++)if(bytes[i]===0)return [bytes.slice(start,i),i+1];}
    return [bytes.slice(start),bytes.length];
  }
  function parseId3(buffer) {
    const bytes=new Uint8Array(buffer), meta=emptyMeta(); let art=null;
    if(bytes.length<10||String.fromCharCode(...bytes.slice(0,3))!=="ID3")return {meta,art};
    const version=bytes[3], end=Math.min(bytes.length,10+readSyncsafe(bytes,6));
    const map={TIT2:"title",TPE1:"artist",TALB:"album",TPE2:"albumArtist",TCOM:"composer",TCON:"genre",TYER:"year",TDRC:"year",TRCK:"track",TPOS:"disc"};
    let pos=10;
    while(pos+10<=end){
      const id=String.fromCharCode(...bytes.slice(pos,pos+4));
      if(!/^[A-Z0-9]{4}$/.test(id))break;
      const size=version===4?readSyncsafe(bytes,pos+4):readU32(bytes,pos+4);
      if(!size||pos+10+size>end)break;
      const body=bytes.slice(pos+10,pos+10+size);
      if(map[id]&&body.length)meta[map[id]]=decodeText(body.slice(1),body[0]).split("\0")[0];
      if(id==="COMM"&&body.length>4){const enc=body[0],part=splitZero(body,4,enc===1||enc===2);meta.comment=decodeText(body.slice(part[1]),enc);}
      if(id==="APIC"&&body.length>5){
        let p=1;while(p<body.length&&body[p]!==0)p++;
        const mime=new TextDecoder().decode(body.slice(1,p))||"image/jpeg";p+=2;
        const part=splitZero(body,p,body[0]===1||body[0]===2);
        if(part[1]<body.length)art=new Blob([body.slice(part[1])],{type:mime});
      }
      pos+=10+size;
    }
    return {meta,art};
  }
  function utf16be(value) {
    const out=new Uint8Array(2+value.length*2);out.set([0xfe,0xff]);
    for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);out[2+i*2]=c>>8;out[3+i*2]=c&255;}
    return out;
  }
  function frame(id,body) {
    const head=new Uint8Array(10);for(let i=0;i<4;i++)head[i]=id.charCodeAt(i);
    head.set(writeU32(body.length),4);const out=new Uint8Array(10+body.length);out.set(head);out.set(body,10);return out;
  }
  async function makeId3(meta,art) {
    const parts=[], map={title:"TIT2",artist:"TPE1",album:"TALB",albumArtist:"TPE2",composer:"TCOM",genre:"TCON",year:"TYER",track:"TRCK",disc:"TPOS"};
    for(const [key,id] of Object.entries(map))if(meta[key]){
      const txt=utf16be(meta[key]),body=new Uint8Array(1+txt.length);body[0]=1;body.set(txt,1);parts.push(frame(id,body));
    }
    if(meta.comment){const txt=utf16be(meta.comment),body=new Uint8Array(4+txt.length);body[0]=1;body.set([101,110,103],1);body.set(txt,4);parts.push(frame("COMM",body));}
    if(art&&art.size){
      const mime=new TextEncoder().encode(art.type||"image/jpeg"),data=new Uint8Array(await art.arrayBuffer());
      const body=new Uint8Array(1+mime.length+1+1+4+data.length);
      let p=0;body[p++]=1;body.set(mime,p);p+=mime.length;body[p++]=0;body[p++]=3;
      body.set([0xfe,0xff,0,0],p);p+=4;body.set(data,p);parts.push(frame("APIC",body));
    }
    const length=parts.reduce((n,p)=>n+p.length,0),payload=new Uint8Array(length);let offset=0;
    for(const p of parts){payload.set(p,offset);offset+=p.length;}
    const header=new Uint8Array(10);header.set([73,68,51,3,0,0]);header.set(syncsafe(payload.length),6);
    const output=new Uint8Array(10+payload.length);output.set(header);output.set(payload,10);return output;
  }

  function showArt(blob) {
    const img=$("mp3-art-preview");
    if(artUrl){URL.revokeObjectURL(artUrl);artUrl=null;}
    if(blob){artUrl=URL.createObjectURL(blob);img.src=artUrl;img.hidden=false;}
    else{img.removeAttribute("src");img.hidden=true;}
  }
  function renderList() {
    const list=$("mp3-list");list.replaceChildren();
    rows.forEach((row)=>{
      const item=document.createElement("div");item.className="mp3-item"+(row.id===currentId?" active":"");
      const check=document.createElement("input");check.type="checkbox";check.checked=row.selected;check.setAttribute("aria-label",row.file.name+"を選択");
      check.addEventListener("change",()=>{row.selected=check.checked;});
      const button=document.createElement("button");button.type="button";
      const title=document.createElement("strong");title.textContent=row.file.name;
      const sub=document.createElement("small");sub.textContent=(row.path||row.file.name)+" ・ "+(isMp3(row.file)?"MP3タグ編集":"MP3に変換して保存");
      button.append(title,sub);button.addEventListener("click",()=>selectRow(row.id));
      item.append(check,button);list.append(item);
    });
    $("mp3-summary").textContent=rows.length+" 個の音声ファイルを読み込んだよ。音声以外は無視したよ。";
    $("mp3-editor").hidden=!rows.length;
    $("mp3-save-card").hidden=!rows.length;
  }
  function selectRow(id) {
    currentId=id;const row=rows.find(x=>x.id===id);if(!row)return;
    if(!row.selected&&rows.filter(x=>x.selected).length<=1)rows.forEach(x=>x.selected=x.id===id);
    for(const key of fields)$("tag-"+key).value=row.meta[key]||"";
    artworkOverride=null;artworkRemoved=false;showArt(row.art);
    const selected=rows.filter(x=>x.selected);
    $("mp3-edit-target").textContent=selected.length>1?selected.length+" 曲を選択中。表示中のタグをまとめて適用できるよ。":"編集中: "+row.file.name;
    renderList();
  }
  function currentMeta(){return Object.fromEntries(fields.map(key=>[key,$("tag-"+key).value.trim()]));}
  async function addFiles(files,handleMap=null) {
    rows.length=0;currentId=null;directoryHandle=handleMap?.directory||null;directWrite=false;
    const candidates=Array.from(files).filter(isAudio);
    if(!candidates.length){$("mp3-summary").textContent="音声ファイルが見つからなかったよ。";$("mp3-list").replaceChildren();$("mp3-editor").hidden=true;$("mp3-save-card").hidden=true;return;}
    $("mp3-summary").textContent="音声ファイルを確認中…";
    for(let i=0;i<candidates.length;i++){
      const file=candidates[i],parsed=isMp3(file)?parseId3(await file.arrayBuffer()):{meta:emptyMeta(),art:null};
      const entry=handleMap?.handles?.get(file);
      const handle=entry?.handle||null;
      const relPath=entry?.path||file.webkitRelativePath||file.name;
      rows.push({id:i,file,path:relPath,handle,meta:parsed.meta,art:parsed.art,selected:i===0});
    }
    renderList();selectRow(rows[0].id);
    if(directoryHandle){$("mp3-permission").hidden=false;setStatus("フォルダを読み込んだよ。元ファイルへの書き込みはまだ許可されていないよ。");}
    else{$("mp3-permission").hidden=true;setStatus("読み込み完了。保存するとZIPファイルでダウンロードするよ。");}
  }
  async function walkDirectory(dir,path="",files=[],handles=new Map()) {
    for await(const [name,handle] of dir.entries()){
      if(handle.kind==="directory")await walkDirectory(handle,path+name+"/",files,handles);
      else if(handle.kind==="file"){
        const file=await handle.getFile();
        if(isAudio(file)){files.push(file);handles.set(file,{handle,path:path+name});}
      }
    }
    return {files,handles};
  }
  $("mp3-folder-button").addEventListener("click",async()=>{
    if(window.showDirectoryPicker){
      try{
        const dir=await window.showDirectoryPicker({mode:"read"});
        const result=await walkDirectory(dir);
        await addFiles(result.files,{directory:dir,handles:result.handles});
      }catch(error){if(error.name!=="AbortError")setStatus("フォルダを開けなかったよ: "+error.message);}
    }else{$("mp3-folder-input").click();}
  });
  $("mp3-files-button").addEventListener("click",()=>$("mp3-files-input").click());
  $("mp3-folder-input").addEventListener("change",async(e)=>{await addFiles(e.target.files);e.target.value="";});
  $("mp3-files-input").addEventListener("change",async(e)=>{await addFiles(e.target.files);e.target.value="";});

  $("mp3-allow").addEventListener("click",async()=>{
    if(!directoryHandle)return;
    try{
      let permission=await directoryHandle.queryPermission({mode:"readwrite"});
      if(permission!=="granted")permission=await directoryHandle.requestPermission({mode:"readwrite"});
      directWrite=permission==="granted";
      $("mp3-permission").hidden=true;
      setStatus(directWrite?"書き込みが許可されたよ。保存するとMP3は上書き、その他の音声はMP3として追加するよ。":"許可されなかったため、ZIPで保存するね。");
    }catch(error){directWrite=false;setStatus("直接編集の許可を確認できなかったため、ZIPで保存するね。");}
  });
  $("mp3-apply").addEventListener("click",()=>{
    if(currentId===null)return;const meta=currentMeta(),targets=rows.filter(x=>x.selected);
    if(!targets.length){const row=rows.find(x=>x.id===currentId);if(row)targets.push(row);}
    targets.forEach(row=>{row.meta={...meta};if(artworkOverride)row.art=artworkOverride;else if(artworkRemoved)row.art=null;});
    renderList();setStatus(targets.length+" 曲にタグを適用したよ。");
  });
  $("mp3-select-all").addEventListener("click",()=>{rows.forEach(x=>x.selected=true);renderList();});
  $("mp3-select-none").addEventListener("click",()=>{rows.forEach(x=>x.selected=false);renderList();});
  $("mp3-art-input").addEventListener("change",(e)=>{
    const file=e.target.files?.[0];if(!file)return;
    artworkOverride=file;artworkRemoved=false;showArt(file);e.target.value="";
  });
  $("mp3-art-clear").addEventListener("click",()=>{artworkOverride=null;artworkRemoved=true;showArt(null);});

  function stripOldTags(buffer) {
    const bytes=new Uint8Array(buffer);let start=0,end=bytes.length;
    if(bytes.length>=10&&String.fromCharCode(...bytes.slice(0,3))==="ID3")start=Math.min(bytes.length,10+readSyncsafe(bytes,6));
    if(end-start>=128&&String.fromCharCode(...bytes.slice(end-128,end-125))==="TAG")end-=128;
    return bytes.slice(start,end);
  }
  async function convertToMp3(file) {
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)throw new Error("このブラウザは音声変換に対応していないよ。");
    const context=new AudioCtx();
    let decoded;
    try{decoded=await context.decodeAudioData(await file.arrayBuffer());}
    finally{await context.close();}
    const {default:createEncoder}=await import("https://cdn.jsdelivr.net/npm/@audio/encode-mp3@2.0.1/+esm");
    const encoder=await createEncoder({sampleRate:decoded.sampleRate,channels:decoded.numberOfChannels,bitrate:192});
    const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
    const chunks=[];let total=0;
    try{
      const chunkSize=16384;
      for(let start=0;start<decoded.length;start+=chunkSize){
        const end=Math.min(decoded.length,start+chunkSize);
        const pcm=channels.map(channel=>channel.subarray(start,end));
        const part=await encoder.encode(pcm);
        if(part?.length){chunks.push(part);total+=part.length;}
        setProgress(20+Math.round(end/decoded.length*65),file.name+" をMP3に変換中… "+Math.round(end/decoded.length*100)+"%");
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      const tail=await encoder.flush();if(tail?.length){chunks.push(tail);total+=tail.length;}
      const audio=new Uint8Array(total);let offset=0;
      for(const chunk of chunks){audio.set(chunk,offset);offset+=chunk.length;}
      const header=typeof encoder.head==="function"?encoder.head():null;
      if(header?.length&&header.length<=audio.length)audio.set(header,0);
      return audio;
    }finally{if(typeof encoder.free==="function")try{encoder.free();}catch(_){}}
  }
  async function buildOutput(row,index,total) {
    setProgress(Math.round(index/total*15),"タグを準備中… "+row.file.name);
    const tag=await makeId3(row.meta,row.art);
    let audio;
    if(isMp3(row.file)){
      audio=stripOldTags(await row.file.arrayBuffer());
    }else{
      audio=await convertToMp3(row.file);
    }
    const result=new Uint8Array(tag.length+audio.length);
    result.set(tag);result.set(audio,tag.length);
    return new Blob([result],{type:"audio/mpeg"});
  }
  function outputName(row) {
    const name=row.file.name;
    if(isMp3(row.file))return name;
    const stem=name.replace(/\.[^.]+$/,""),suffix="-from-"+extOf(name);
    const dir=(row.path||name).includes("/")?(row.path||name).slice(0,(row.path||name).lastIndexOf("/")+1):"";
    let candidate=stem+suffix+".mp3",number=2;
    while(rows.some(other=>other!==row&&other.path===dir+candidate))candidate=stem+suffix+"-"+number++ + ".mp3";
    return candidate;
  }
  async function downloadBlob(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function saveDirect(outputs) {
    for(let i=0;i<outputs.length;i++){
      const {row,blob}=outputs[i];
      let handle=row.handle;
      if(!isMp3(row.file)){
        const parts=(row.path||row.file.name).split("/");const filename=outputName(row);parts.pop();
        let dir=directoryHandle;
        for(const part of parts)dir=await dir.getDirectoryHandle(part,{create:true});
        handle=await dir.getFileHandle(filename,{create:true});
      }
      if(!handle)throw new Error("一部のファイルに書き込み先がないため、ZIP保存に切り替えてね。");
      const writable=await handle.createWritable();
      await writable.write(blob);await writable.close();
      setProgress(90+Math.round((i+1)/outputs.length*10),"保存中… "+(i+1)+"/"+outputs.length);
    }
  }
  async function saveZip(outputs) {
    const {default:JSZip}=await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm");
    const zip=new JSZip();
    for(const {row,blob} of outputs){
      const path=(row.path||row.file.name).replace(/\\/g,"/");
      const parts=path.split("/");parts[parts.length-1]=outputName(row);
      zip.file(parts.join("/"),blob);
    }
    setProgress(94,"ZIPファイルをまとめ中…");
    const blob=await zip.generateAsync({type:"blob",compression:"STORE"},meta=>setProgress(94+Math.round(meta.percent/6),"ZIP作成中… "+Math.round(meta.percent)+"%"));
    await downloadBlob(blob,"mp3-tag-edited.zip");
  }
  $("mp3-export").addEventListener("click",async()=>{
    if(!rows.length)return;
    $("mp3-export").disabled=true;directWrite=directWrite&&!!directoryHandle;
    const outputs=[];
    try{
      for(let i=0;i<rows.length;i++){
        const blob=await buildOutput(rows[i],i,rows.length);
        outputs.push({row:rows[i],blob});
      }
      if(directWrite){
        try{
          await saveDirect(outputs);
          setProgress(100,"保存完了！ MP3はタグを更新し、その他の音声はMP3に変換して追加したよ。");
        }catch(error){
          console.error(error);
          setStatus("直接保存の途中で問題が起きたため、ZIPで保存するね。 "+error.message);
          await saveZip(outputs);
          setProgress(100,"ZIPで保存したよ。");
        }
      }else{
        await saveZip(outputs);
        setProgress(100,"ZIPで保存したよ。フォルダ内の階層は維持してあるよ。");
      }
    }catch(error){
      console.error(error);setStatus("保存に失敗したよ: "+(error?.message||String(error)));
    }finally{
      $("mp3-export").disabled=false;
      setTimeout(()=>{$("mp3-progress").hidden=true;$("mp3-progress").value=0;},1800);
    }
  });
  window.addEventListener("beforeunload",()=>{if(artUrl)URL.revokeObjectURL(artUrl);});
})();
