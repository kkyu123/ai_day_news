import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { directionLabel } from "../../lib/edition.ts";
import { textWidth } from "./timeline.mjs";
import { run } from "./process.mjs";

export const width=1080, height=1920;
const ink="#112f29", dim="#46635a", jade="#17664f", up="#0b7256", down="#ad3d3e", lineColor="#cadfd3";
const signal = {up:["#d8f1e4",up],down:["#fae6e0",down],mixed:["#f9edc9","#705114"]};
const format = new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const currency = {USD:"美元",CNY:"元",HKD:"港元",JPY:"日元",EUR:"欧元",GBP:"英镑",TWD:"台币",KRW:"韩元"};
const esc=s=>String(s).replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const box=(x,y,w,h,color,r=24,stroke="none")=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'" stroke="'+stroke+'" stroke-width="2"/>';
const line=(x,y,X,Y)=>'<path d="M'+x+' '+y+'L'+X+' '+Y+'" fill="none" stroke="'+lineColor+'" stroke-width="2"/>';
const text=(x,y,s,n,{color=ink,anchor="start",space=838,weight=700}={})=>{
  const size=Math.min(n,Math.floor(space/Math.max(1,textWidth(s))));
  return '<text x="'+x+'" y="'+y+'" font-family="Microsoft YaHei" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+
    '" text-anchor="'+anchor+'" xml:space="preserve">'+esc(s)+'</text>';
};
const pct = v=>(v<0?"−":v>0?"+":"")+Math.abs(v).toFixed(2)+"%";
const pctColor = v=>v<0?down:v>0?up:dim;
const deltaTextColor = v=>/^[-−<]/u.test(v)?down:v.startsWith("+")?up:ink;
const day = iso=>iso.slice(5).replace("-","/");
const quoteDays = rows=>new Set(rows.map(q=>q.tradeDate));

function page(body) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+
    '<defs><linearGradient id="bg" x2="100%" y2="100%"><stop offset="0%" stop-color="#fbfff9"/><stop offset="100%" stop-color="#e2f3eb"/></linearGradient></defs>'+
    '<rect width="'+width+'" height="'+height+'" fill="url(#bg)"/>'+
    '<circle cx="1010" cy="424" r="272" fill="none" stroke="#69a58e" stroke-opacity=".16" stroke-width="2"/>'+
    '<circle cx="1010" cy="424" r="232" fill="none" stroke="#69a58e" stroke-opacity=".13" stroke-width="2"/>'+
    body+'</svg>';
}

function header(date,lane) {
  return box(76,112,46,46,ink,13)+
    '<path d="M85 143 95 131l8 6 11-13" fill="none" stroke="#b9f1d4" stroke-width="3"/>'+
    text(138,146,"AI 股市晨报",31,{space:500})+text(910,146,date.replaceAll("-","."),27,{anchor:"end",color:dim,space:216})+
    line(76,178,913,178)+box(76,215,Math.min(596,62+textWidth(lane)*29),62,"#e4efe7",30)+text(102,257,lane,29,{color:dim,space:541});
}
const cap = ()=>box(76,1350,838,146,"#193a33",27);
function openCard(date,s) {
  const [,mo,d] = date.split("-").map(Number);
  return header(date,"每日简报")+text(74,478,mo+" 月 "+d+" 日",55,{color:jade})+
    text(69,648,"AI 股市晨报",113)+line(76,725,913,725)+
    text(76,829,s.storyCount+" 条 AI 要闻",66)+cap();
}
function marketCard(date,s) {
  const rows=s.indices, days=quoteDays(rows), uniform=days.size===1;
  const h=rows.length===4?151:rows.length===3?179:194;
  let body=header(date,s.lane)+text(72,417,s.headline,96)+
    text(76,490,uniform?day(rows[0].tradeDate)+" · 常规交易收盘":"常规交易收盘 · 各指数日期见下方",34,{color:dim});
  for(const [i,q] of rows.entries()) {
    const y=549+i*(h+16), focused=q.symbol===s.focus;
    body+=box(76,y,838,h,focused?"#e1f1e8":"#fffefa",23,focused?"#b0d4c2":lineColor)+
      text(103,y+53,q.name+(uniform?"":" · "+day(q.tradeDate)),38,{space:540})+
      text(103,y+113,format.format(q.close)+" 点",43,{color:dim,space:460})+
      text(883,y+109,pct(q.changePct),60,{anchor:"end",color:pctColor(q.changePct),space:290});
  }
  return body+cap();
}
function storyQuotes(s) {
  const rows=s.quotes, y=1135, column=(838-14*(rows.length-1))/Math.max(1,rows.length);
  if(!rows.length) return text(76,y+41,"本期暂无相关标的收盘报价",27,{color:dim});
  const uniform=quoteDays(rows).size===1;
  const before=q=>s.afterClose?.market===q.market && q.tradeDate<=s.afterClose.tradeDate;
  const allBefore=rows.every(before);
  let body=text(76,y-14,(uniform?day(rows[0].tradeDate)+" ":"")+"常规收盘 · "+(allBefore?"消息发布前":"股价 / 日涨跌"),26,{color:dim});
  if(s.otherQuoteCount) body+=text(914,y-14,"另 "+s.otherQuoteCount+" 只见网站",25,{anchor:"end",space:236,color:dim});
  for(const [i,q] of rows.entries()){
    const x=76+i*(column+14);
    const price=(q.currency==="JPY"&&Number.isInteger(q.close)?q.close.toLocaleString("en-US"):format.format(q.close))+" "+(currency[q.currency]??q.currency);
    const tag=q.symbol+(q.market==="OTHER"?" · 其他":q.market==="HK"?" · 港股":q.market==="CN"?" · A 股":"");
    body+=box(x,y,column,126,"#fffefa",24,lineColor)+
      text(x+20,y+42,tag+(uniform?"":" · "+day(q.tradeDate))+(!allBefore&&before(q)?" · 消息前":""),28,{color:dim,space:column-40})+
      text(x+20,y+96,price,rows.length===1?50:38,{space:column*.54-22})+
      text(x+column-18,y+96,pct(q.changePct),rows.length===1?54:39,{anchor:"end",color:pctColor(q.changePct),space:column*.40-18});
  }
  return body;
}
function storyCard(date,s,i,count) {
  const [bg,fg]=signal[s.direction];
  let body=header(date,s.lane)+box(732,215,182,62,bg,30)+text(823,256,"消息 · "+directionLabel[s.direction],26,{anchor:"middle",color:fg,space:156})+
    text(76,365,s.label,39,{color:jade})+text(71,467,s.headline,77);
  if(s.metrics.length===2) {
    const gap=26, column=(838-gap)/2;
    for(const [j,[label,value]] of s.metrics.entries()){
      const x=76+j*(column+gap);
      body+=box(x,554,column,313,"#fffefa",26,lineColor)+text(x+26,650,label,32,{color:dim,space:column-52})+
        text(x+26,778,value,88,{color:deltaTextColor(value),space:(column-52)*.80});
    }
  } else {
    const [[label,value]]=s.metrics;
    body+=box(76,554,838,313,"#fffefa",28,lineColor)+text(103,745,value,139,{color:deltaTextColor(value),space:784})+
      text(108,829,label,38,{color:dim,space:780});
  }
  if(s.note) body+=text(76,965,s.note,39,{color:jade});
  const pitch=838/count;
  return body+storyQuotes(s)+text(76,1312,s.sources[0].label,23,{color:dim,weight:400})+cap()+
    Array.from({length:count},(_,j)=>box(76+j*pitch,1544,pitch*.76,i===j?7:4,i===j?jade:"#b9d5c8",3)).join("");
}

export async function buildCards(project,cwd) {
  await mkdir(join(cwd,"cards"),{recursive:true});
  const count=project.scenes.filter(s=>s.kind==="story").length;
  let storyNo=0;
  const cards=[];
  for(const [i,s] of project.scenes.entries()){
    const base="cards/"+String(i+1).padStart(2,"0");
    const b=s.kind==="open"?openCard(project.date,s):s.kind==="market"?marketCard(project.date,s):storyCard(project.date,s,storyNo++,count);
    await writeFile(join(cwd,base+".svg"),page(b),"utf8");
    await run("magick",["-background","white",base+".svg","-alpha","off","-strip","PNG24:"+base+".png"],{cwd});
    cards.push(base+".png");
  }
  return cards;
}
