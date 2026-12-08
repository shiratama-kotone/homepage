(() => {
  const root = document.getElementById('device-info');
  const updated = document.getElementById('device-updated');
  const copyButton = document.getElementById('device-copy');
  let rows = [];

  const value = (v) => v === undefined || v === null || v === '' ? '取得できない / 非対応' : String(v);
  const yesNo = v => v === undefined ? '取得できない / 非対応' : v ? 'はい' : 'いいえ';
  const bytes = n => {
    if (!Number.isFinite(n)) return '取得できない / 非対応';
    const units = ['B','KB','MB','GB','TB'];
    let i=0, x=n;
    while(x>=1024 && i<units.length-1){x/=1024;i++;}
    return `${x.toFixed(i===0?0:2)} ${units[i]}`;
  };
  const add = (section, label, val, extra='') => {
    if (!rows.some(x=>x.section===section)) rows.push({section,items:[]});
    rows.find(x=>x.section===section).items.push({label,value:value(val),extra});
  };
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || navigator.platform || '不明';
  const browserName = (() => {
    if (/Edg\//.test(ua)) return 'Microsoft Edge';
    if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
    if (/OPR\//.test(ua)) return 'Opera';
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/CriOS\//.test(ua)) return 'Chrome (iOS)';
    if (/Chrome\//.test(ua)) return 'Chrome / Chromium系';
    if (/Safari\//.test(ua)) return 'Safari';
    return '判定できない';
  })();

  async function getPublicIp(url) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(()=>controller.abort(),5000);
      const response = await fetch(url,{cache:'no-store',signal:controller.signal});
      clearTimeout(timer);
      if(!response.ok) throw new Error('HTTP '+response.status);
      const data = await response.json();
      return data.ip || '取得できない';
    } catch(e) { return '取得できない（通信・IPv'+(url.includes('api6')?'6':'4')+'非対応など）'; }
  }

  async function refresh() {
    rows=[];
    updated.textContent='情報を取得中...';
    const screen = window.screen || {};
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const batteryPromise = navigator.getBattery ? navigator.getBattery().catch(()=>null) : Promise.resolve(null);
    const ip4Promise = getPublicIp('https://api4.ipify.org?format=json');
    const ip6Promise = getPublicIp('https://api6.ipify.org?format=json');

    add('基本情報','OS・プラットフォーム',platform);
    add('基本情報','ブラウザ',browserName);
    add('基本情報','ユーザーエージェント',ua);
    add('基本情報','言語',navigator.language);
    add('基本情報','優先言語',navigator.languages?.join(', '));
    add('基本情報','タイムゾーン',Intl.DateTimeFormat().resolvedOptions().timeZone);
    add('基本情報','現在のローカル時刻',new Date().toLocaleString());
    add('基本情報','Cookie有効',yesNo(navigator.cookieEnabled));
    add('基本情報','Do Not Track',navigator.doNotTrack ?? '設定なし');
    add('基本情報','PDF表示対応',yesNo(navigator.pdfViewerEnabled));

    add('端末・処理性能','論理CPUコア数',navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} コア` : undefined);
    add('端末・処理性能','端末メモリ（推定）',navigator.deviceMemory ? `${navigator.deviceMemory} GB` : undefined);
    add('端末・処理性能','タッチ入力ポイント',navigator.maxTouchPoints);
    add('端末・処理性能','オンライン状態',navigator.onLine ? 'オンライン' : 'オフライン');
    add('端末・処理性能','JavaScript有効','はい');
    add('画面','画面サイズ',`${screen.width ?? '?'} × ${screen.height ?? '?'} px`);
    add('画面','利用可能な画面サイズ',`${screen.availWidth ?? '?'} × ${screen.availHeight ?? '?'} px`);
    add('画面','表示領域サイズ',`${window.innerWidth} × ${window.innerHeight} px`);
    add('画面','デバイスピクセル比',window.devicePixelRatio);
    add('画面','色深度',screen.colorDepth ? `${screen.colorDepth} bit` : undefined);
    add('画面','ピクセル深度',screen.pixelDepth ? `${screen.pixelDepth} bit` : undefined);
    add('画面','画面の向き',screen.orientation?.type || '取得できない / 非対応');
    add('画面','ダークモード',matchMedia('(prefers-color-scheme: dark)').matches ? '有効' : '無効');
    add('画面','動きを減らす設定',matchMedia('(prefers-reduced-motion: reduce)').matches ? '有効' : '無効');

    add('ネットワーク','接続状態',navigator.onLine ? 'オンライン' : 'オフライン');
    add('ネットワーク','接続種別',conn?.type);
    add('ネットワーク','回線品質',conn?.effectiveType);
    add('ネットワーク','推定ダウンロード速度',conn?.downlink ? `${conn.downlink} Mbps` : undefined);
    add('ネットワーク','推定RTT',conn?.rtt ? `${conn.rtt} ms` : undefined);
    add('ネットワーク','データセーバー',conn ? yesNo(conn.saveData) : undefined);
    add('ネットワーク','IPv4 グローバルIP','取得中...');
    add('ネットワーク','IPv6 グローバルIP','取得中...');
    add('ネットワーク','ローカルIPアドレス','ブラウザの制限により取得不可');

    const battery = await batteryPromise;
    add('バッテリー','バッテリーAPI',battery ? '対応' : '非対応 / 取得不可');
    add('バッテリー','充電残量',battery ? `${Math.round(battery.level*100)} %` : undefined,battery ? `<div class="device-battery"><span style="width:${Math.round(battery.level*100)}%"></span></div>` : '');
    add('バッテリー','充電中',battery ? yesNo(battery.charging) : undefined);
    add('バッテリー','充電完了までの推定時間',battery && Number.isFinite(battery.chargingTime) ? `${Math.round(battery.chargingTime/60)} 分` : undefined);
    add('バッテリー','放電完了までの推定時間',battery && Number.isFinite(battery.dischargingTime) ? `${Math.round(battery.dischargingTime/60)} 分` : undefined);

    const storage = await (navigator.storage?.estimate ? navigator.storage.estimate().catch(()=>({})) : Promise.resolve({}));
    add('ストレージ','推定使用量',bytes(storage.usage));
    add('ストレージ','推定容量',bytes(storage.quota));
    add('ストレージ','永続ストレージ',navigator.storage?.persisted ? yesNo(await navigator.storage.persisted().catch(()=>undefined)) : undefined);

    add('ブラウザ機能','WebAssembly',typeof WebAssembly !== 'undefined' ? '対応' : '非対応');
    add('ブラウザ機能','Service Worker','serviceWorker' in navigator ? '対応' : '非対応');
    add('ブラウザ機能','WebGL',(() => {try {const c=document.createElement('canvas');return c.getContext('webgl2')?'WebGL 2':c.getContext('webgl')?'WebGL 1':'非対応';}catch(e){return '取得できない';}})());
    add('ブラウザ機能','WebGPU',navigator.gpu ? '対応' : '非対応');
    add('ブラウザ機能','Bluetooth API','bluetooth' in navigator ? '対応' : '非対応');
    add('ブラウザ機能','USB API','usb' in navigator ? '対応' : '非対応');
    add('ブラウザ機能','NFC API','nfc' in navigator ? '対応' : '非対応');
    add('ブラウザ機能','位置情報API','geolocation' in navigator ? '対応（許可状態は未確認）' : '非対応');
    add('ブラウザ機能','カメラ・マイクAPI','mediaDevices' in navigator ? '対応（許可要求はしていない）' : '非対応');
    if (navigator.permissions?.query) {
      for (const [label,name] of [['位置情報の許可状態','geolocation'],['カメラの許可状態','camera'],['マイクの許可状態','microphone'],['通知の許可状態','notifications']]) {
        try { const permission=await navigator.permissions.query({name}); add('権限状態（許可要求なし）',label,({granted:'許可',denied:'拒否',prompt:'未決定'})[permission.state]||permission.state); }
        catch(e) { add('権限状態（許可要求なし）',label,'このブラウザでは確認できない'); }
      }
    }
    try {
      const canvas=document.createElement('canvas');
      const gl=canvas.getContext('webgl')||canvas.getContext('experimental-webgl');
      if(gl) {
        const ext=gl.getExtension('WEBGL_debug_renderer_info');
        add('グラフィック情報','GPUベンダー',ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR));
        add('グラフィック情報','GPUレンダラー',ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));
      } else { add('グラフィック情報','GPU情報','取得できない / WebGL非対応'); }
    } catch(e) { add('グラフィック情報','GPU情報','プライバシー設定などにより取得できない'); }

    if (navigator.userAgentData?.getHighEntropyValues) {
      try {
        const hints=await navigator.userAgentData.getHighEntropyValues(['architecture','bitness','model','platformVersion','fullVersionList']);
        add('詳細な端末情報','CPUアーキテクチャ',hints.architecture);
        add('詳細な端末情報','CPUビット数',hints.bitness);
        add('詳細な端末情報','端末モデル',hints.model);
        add('詳細な端末情報','OSバージョン',hints.platformVersion);
        add('詳細な端末情報','ブラウザ詳細バージョン',hints.fullVersionList?.map(x=>`${x.brand} ${x.version}`).join(', '));
      } catch(e) { add('詳細な端末情報','User-Agent Client Hints','取得できない / 非対応'); }
    } else {
      add('詳細な端末情報','User-Agent Client Hints','非対応');
    }

    const [ip4,ip6]=await Promise.all([ip4Promise,ip6Promise]);
    const network=rows.find(x=>x.section==='ネットワーク');
    network.items.find(x=>x.label==='IPv4 グローバルIP').value=ip4;
    network.items.find(x=>x.label==='IPv6 グローバルIP').value=ip6;
    render();
    updated.textContent=`最終取得: ${new Date().toLocaleString()}（一部の情報はブラウザの制限で取得できない場合があります）`;
  }

  function render() {
    root.replaceChildren();
    rows.forEach(section=>{
      const wrap=document.createElement('section'); wrap.className='device-section';
      const heading=document.createElement('h2'); heading.textContent=section.section; wrap.appendChild(heading);
      const card=document.createElement('div'); card.className='device-card';
      section.items.forEach(item=>{
        const row=document.createElement('div'); row.className='device-row';
        const label=document.createElement('span'); label.className='device-label'; label.textContent=item.label;
        const val=document.createElement('div'); val.className='device-value'; val.textContent=item.value;
        row.append(label,val);
        if(item.extra){const extra=document.createElement('div');extra.innerHTML=item.extra;val.appendChild(extra);}
        card.appendChild(row);
      });
      wrap.appendChild(card); root.appendChild(wrap);
    });
  }

  copyButton.addEventListener('click',async()=>{
    const text=rows.map(section=>`【${section.section}】\n`+section.items.map(item=>`${item.label}: ${item.value}`).join('\n')).join('\n\n');
    try { await navigator.clipboard.writeText(text); updated.textContent='端末情報をコピーしたよ。'; }
    catch(e) { updated.textContent='コピーできなかったよ。ブラウザの権限を確認してね。'; }
  });
  document.getElementById('device-refresh').addEventListener('click',refresh);
  window.addEventListener('online',()=>{add('ネットワーク','接続状態','オンライン');render();});
  window.addEventListener('offline',()=>{add('ネットワーク','接続状態','オフライン');render();});
  refresh();
})();
