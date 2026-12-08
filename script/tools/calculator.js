(() => {
  const expressionEl = document.getElementById("calc-expression");
  const resultEl = document.getElementById("calc-result");
  const keys = document.getElementById("calc-keys");
  const historyList = document.getElementById("calc-history-list");
  let expression = "";
  let answer = 0;
  let memory = 0;
  let history = [];
  let justCalculated = false;

  const prettyExpression = value => value.replace(/\^([0-9]+)/g, (_, digits) =>
    [...digits].map(digit => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]).join("")
  );
  const display = value => {
    expressionEl.textContent = expression ? prettyExpression(expression) : " ";
    resultEl.textContent = value;
  };
  const angleMode = () => document.querySelector('input[name="angle"]:checked').value;
  const toRad = x => angleMode() === "DEG" ? x * Math.PI / 180 : x;
  const fromRad = x => angleMode() === "DEG" ? x * 180 / Math.PI : x;

  function tokenize(input) {
    const s = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/π/g, "pi").replace(/×10\^/g, "*10^");
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      if (/\s/.test(s[i])) { i++; continue; }
      const number = s.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i);
      if (number) { tokens.push({type:"number", value:Number(number[0])}); i += number[0].length; continue; }
      const word = s.slice(i).match(/^[a-zA-Z]+/);
      if (word) { tokens.push({type:"word", value:word[0].toLowerCase()}); i += word[0].length; continue; }
      if ("+-*/^(),!%".includes(s[i])) { tokens.push({type:s[i], value:s[i]}); i++; continue; }
      throw new Error("使えない文字: " + s[i]);
    }
    return tokens;
  }

  function evaluate(input) {
    const t = tokenize(input);
    let p = 0;
    const peek = () => t[p];
    const take = () => t[p++];
    const expect = type => { if (!peek() || peek().type !== type) throw new Error("式を確認してね"); return take(); };
    const factorial = n => {
      if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error("階乗は0〜170の整数だけ");
      let v = 1; for (let k=2;k<=n;k++) v*=k; return v;
    };
    const functions = {
      sin:x=>Math.sin(toRad(x)), cos:x=>Math.cos(toRad(x)), tan:x=>Math.tan(toRad(x)),
      asin:x=>fromRad(Math.asin(x)), acos:x=>fromRad(Math.acos(x)), atan:x=>fromRad(Math.atan(x)),
      sqrt:x=>Math.sqrt(x), cbrt:x=>Math.cbrt(x), log:x=>Math.log10(x), log2:x=>Math.log2(x), ln:x=>Math.log(x), abs:x=>Math.abs(x),
      floor:x=>Math.floor(x), ceil:x=>Math.ceil(x), round:x=>Math.round(x), exp:x=>Math.exp(x), tenpow:x=>10**x,
      min:(...x)=>Math.min(...x), max:(...x)=>Math.max(...x), root:(x,n)=>n===0?NaN:(x<0&&Number.isInteger(n)&&Math.abs(n)%2===1?-Math.pow(-x,1/n):Math.pow(x,1/n))
    };
    function primary() {
      const token = peek();
      if (!token) throw new Error("数式を入力してね");
      if (token.type === "+") { take(); return unary(); }
      if (token.type === "-") { take(); return -unary(); }
      if (token.type === "number") { take(); return token.value; }
      if (token.type === "(") { take(); const v=addSub(); expect(")"); return v; }
      if (token.type === "word") {
        take();
        if (token.value === "pi") return Math.PI;
        if (token.value === "e") return Math.E;
        if (token.value === "ans") return answer;
        if (!(token.value in functions)) throw new Error("不明な関数: "+token.value);
        let args;
        if (peek() && peek().type === "(") {
          take(); args=[addSub()];
          while (peek() && peek().type === ",") { take(); args.push(addSub()); }
          expect(")");
        } else args=[unary()];
        const inverse = document.getElementById("calc-inverse").checked;
        const name = inverse && ["sin","cos","tan"].includes(token.value) ? "a"+token.value : token.value;
        if (!(name in functions)) throw new Error("関数を確認してね");
        if (["min","max"].includes(name) && args.length < 2) throw new Error(name+"は2個以上の値を指定してね");
        if (["root","log"].includes(name) && args.length > 2) throw new Error("引数は1個か2個にしてね");
        if (!["min","max","root","log"].includes(name) && args.length !== 1) throw new Error("この関数は引数を1個だけ指定してね");
        if (name === "log" && args.length === 2) return Math.log(args[0])/Math.log(args[1]);
        return functions[name](...args);
      }
      throw new Error("式の入力を確認してね");
    }
    function postfix() {
      let v=primary();
      while (peek() && (peek().type==="!" || peek().type==="%")) {
        const op=take().type;
        v=op==="!"?factorial(v):v/100;
      }
      return v;
    }
    function power() { let v=postfix(); if (peek() && peek().type==="^") { take(); v=Math.pow(v,unary()); } return v; }
    function unary() { return power(); }
    function startsPrimary(token) { return token && ["number","word","("].includes(token.type); }
    function mulDiv() {
      let v=unary();
      while (peek() && (peek().type==="*" || peek().type==="/" || startsPrimary(peek()))) {
        const explicit=peek().type==="*" || peek().type==="/";
        const op=explicit?take().type:"*", r=unary();
        if(op==="/" && r===0) throw new Error("0では割れないよ");
        v=op==="*"?v*r:v/r;
      }
      return v;
    }
    function addSub() {
      let v=mulDiv();
      while(peek() && (peek().type==="+" || peek().type==="-")) {
        const op=take().type, r=mulDiv(); v=op==="+"?v+r:v-r;
      }
      return v;
    }
    if (!t.length) throw new Error("数式を入力してね");
    const value=addSub();
    if(p!==t.length) throw new Error("式の最後を確認してね");
    if(!Number.isFinite(value)) throw new Error("計算できない値だよ");
    return value;
  }

  const format = n => Number(n.toPrecision(12)).toString();
  function calculate() {
    try {
      const value=evaluate(expression);
      answer=value;
      const result=format(value);
      display(result);
      history.unshift({expression, result});
      history=history.slice(0,30);
      renderHistory();
      justCalculated=true;
      return value;
    } catch(error) {
      display(error.message);
      return null;
    }
  }
  function renderHistory() {
    try { localStorage.setItem("transparent-calculator-history",JSON.stringify(history)); } catch(e) {}
    historyList.innerHTML="";
    if(!history.length){historyList.innerHTML="<p>まだ履歴はないよ。</p>";return;}
    history.forEach(item=>{
      const row=document.createElement("div"); row.className="calc-history-item"; row.tabIndex=0;
      const small=document.createElement("small"); small.textContent=prettyExpression(item.expression);
      const strong=document.createElement("strong"); strong.textContent="= "+item.result;
      row.append(small,strong);
      const restore=()=>{expression=item.expression;display(item.result);justCalculated=true;};
      row.addEventListener("click",restore);
      row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();restore();}});
      historyList.appendChild(row);
    });
  }
  function insert(value) {
    if(justCalculated && /^[0-9.(πe]|^Ans$/.test(value)) expression="";
    expression+=value; justCalculated=false; display("0");
  }
  keys.addEventListener("click",event=>{
    const button=event.target.closest("button"); if(!button)return;
    if(button.dataset.insert!==undefined) insert(button.dataset.insert);
    else if(button.dataset.func) insert(button.dataset.func+"(");
    else if(button.dataset.action==="clear"){expression="";justCalculated=false;display("0");}
    else if(button.dataset.action==="backspace"){expression=expression.slice(0,-1);justCalculated=false;display("0");}
    else if(button.dataset.action==="equals") calculate();
  });
  const memoryStatus = message => { resultEl.textContent=message; };
  document.getElementById("calc-memory-clear").addEventListener("click",()=>{memory=0;memoryStatus("メモリーを消去したよ");});
  document.getElementById("calc-memory-recall").addEventListener("click",()=>insert(format(memory)));
  document.getElementById("calc-memory-add").addEventListener("click",()=>{try{memory+=evaluate(expression);memoryStatus("メモリーに加算したよ");}catch(error){memoryStatus(error.message);}});
  document.getElementById("calc-memory-sub").addEventListener("click",()=>{try{memory-=evaluate(expression);memoryStatus("メモリーから減算したよ");}catch(error){memoryStatus(error.message);}});
  document.getElementById("calc-copy").addEventListener("click",async()=>{
    try{await navigator.clipboard.writeText(resultEl.textContent);}catch(e){display("コピーできなかったよ");}
  });
  document.getElementById("calc-history-clear").addEventListener("click",()=>{history=[];renderHistory();});
  const scientificToggle=document.getElementById("calc-scientific-toggle");
  const scientificPanel=document.getElementById("calc-scientific");
  scientificToggle.addEventListener("click",()=>{
    const open=scientificPanel.dataset.open!=="true";
    scientificPanel.dataset.open=String(open);
    scientificToggle.setAttribute("aria-expanded",String(open));
    scientificToggle.textContent=open?"関数電卓を隠す　−":"関数電卓を表示　＋";
  });
  document.addEventListener("keydown",event=>{
    if(event.ctrlKey||event.metaKey||event.altKey)return;
    if(/^[0-9.]$/.test(event.key))insert(event.key);
    else if(["+","-","*","/","(",")","^","%", "!", ","].includes(event.key))insert(event.key);
    else if(event.key==="Enter"||event.key==="="){event.preventDefault();calculate();}
    else if(event.key==="Backspace"){expression=expression.slice(0,-1);display("0");}
    else if(event.key==="Escape"){expression="";display("0");}
  });
  try {
    const saved=JSON.parse(localStorage.getItem("transparent-calculator-history")||"[]");
    if(Array.isArray(saved)) history=saved.filter(item=>item && typeof item.expression==="string" && typeof item.result==="string").slice(0,30);
  } catch(e) { history=[]; }
  renderHistory();
  display("0");
})();
