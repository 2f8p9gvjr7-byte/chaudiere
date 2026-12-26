"use strict";
const APP_VERSION = "1.0.10";
const PUMP_MIN = 7, PUMP_MAX = 14; // plage de réglage courante des pompes de brûleur domestique (bar)
const PCI = 11.86;              // kWh/kg, PCI fioul domestique (~42,7 MJ/kg)
const DENSITY = 0.84;           // kg/L
const L_PER_USGAL = 3.785;      // litres par gallon US
const REF_PRESSURE = 7;         // bar, référence de la taille gph (100 psi)
const STANDARDS = [0.30,0.35,0.40,0.45,0.50,0.55,0.60,0.65,0.75,0.85,1.00,1.10,1.25,1.50,1.75,2.00];
const STORE_KEY = "reglette-bruleur-history-v1";
const BACKUP_KEY = "reglette-bruleur-history-backup-v1";

const $ = id => document.getElementById(id);
const fmt = (n, d=2) => Number(n).toLocaleString("fr-FR",{minimumFractionDigits:d,maximumFractionDigits:d});

// correctionPct : écart connu sur le débit (0 par défaut ; négatif pour une ligne préchauffée, par ex.)
const corrFactor = pct => 1 + (Number.isFinite(pct) ? pct : 0) / 100;
function flowFromNozzle(gph, pressureBar, correctionPct=0){
  const litres = gph * L_PER_USGAL * Math.sqrt(pressureBar / REF_PRESSURE) * corrFactor(correctionPct);
  const kg = litres * DENSITY;
  return { litres, kg, burnerKw: kg * PCI };
}
function nozzleForPower(usefulKw, efficiencyPct, pressureBar, correctionPct=0){
  const kg = usefulKw / (efficiencyPct/100) / PCI;
  const litres = kg / DENSITY;
  const gph = litres / (L_PER_USGAL * Math.sqrt(pressureBar / REF_PRESSURE) * corrFactor(correctionPct));
  return { kg, litres, gph, burnerKw: kg * PCI };
}

function bindPair(rangeId, numId, onChange){
  const r=$(rangeId), n=$(numId);
  r.addEventListener("input",()=>{ n.value=r.value; onChange(); });
  n.addEventListener("input",()=>{ const v=parseFloat(n.value); if(Number.isFinite(v)){ r.value=Math.min(parseFloat(r.max),Math.max(parseFloat(r.min),v)); } onChange(); });
}
const val = id => parseFloat($(id).value);
const okCorr = c => Number.isFinite(c) && c > -100 && c <= 100;
function readChoose(){
  const p=val("power-num"), e=val("eff1-num"), pr=val("press1-num"), c=val("corr1-num");
  const ok=[p,e,pr].every(Number.isFinite) && p>0 && e>0 && e<=100 && pr>0 && okCorr(c);
  return ok ? {p,e,pr,c} : null;
}
function readCheck(){
  const g=val("gph-num"), pr=val("press2-num"), e=val("eff2-num"), c=val("corr2-num");
  const ok=[g,pr,e].every(Number.isFinite) && g>0 && pr>0 && e>0 && e<=100 && okCorr(c);
  return ok ? {g,pr,e,c} : null;
}
function blank(ids){ ids.forEach(id=>{ $(id).textContent="—"; }); }

function updateChoose(){
  const v=readChoose();
  if(!v){ blank(["choose-gph","choose-kg","choose-l","choose-burner","choose-std","choose-std-note"]); $("standards").innerHTML='<p class="hint">Complétez les valeurs ci-dessus (puissance, rendement entre 1 et 100 %, pression, correction).</p>'; return; }
  const {p,e,pr,c}=v;
  const r=nozzleForPower(p,e,pr,c);
  $("choose-gph").textContent=fmt(r.gph,2);
  // gicleur standard conseillé : parmi ceux dont la pression nécessaire reste dans la plage d'une pompe,
  // celui qui demande la pression la plus proche de celle choisie
  const opts=STANDARDS.map(g=>({g,need:pr*Math.pow(r.gph/g,2)}));
  const inRange=opts.filter(o=>o.need>=PUMP_MIN&&o.need<=PUMP_MAX);
  const best=(inRange.length?inRange:opts).reduce((a,o)=>Math.abs(o.need-pr)<Math.abs(a.need-pr)?o:a);
  $("choose-std").textContent=`${fmt(best.g,2)} gph`;
  $("choose-std-note").textContent=inRange.length
    ? `réglé à ${fmt(best.need,1)} bar pour ${fmt(p,1)} kW utiles`
    : `aucune taille standard n'atteint ${fmt(p,1)} kW entre ${PUMP_MIN} et ${PUMP_MAX} bar`;
  $("choose-kg").textContent=fmt(r.kg,2);
  $("choose-l").textContent=fmt(r.litres,2);
  $("choose-burner").textContent=fmt(r.burnerKw,1);
  const near=[...STANDARDS].sort((a,b)=>Math.abs(a-r.gph)-Math.abs(b-r.gph)).slice(0,5).sort((a,b)=>a-b);
  $("standards").innerHTML=near.map(g=>{
    const f=flowFromNozzle(g,pr,c), useful=f.burnerKw*e/100;
    const closest=Math.abs(g-r.gph)===Math.min(...near.map(x=>Math.abs(x-r.gph)));
    // pression qui donnerait exactement la puissance demandée avec ce gicleur (débit ∝ gph × √pression)
    const need=pr*Math.pow(r.gph/g,2);
    const ok=need>=PUMP_MIN && need<=PUMP_MAX;
    const press=`<span class="press${ok?"":" out"}">Pour ${fmt(p,1)} kW pile : <b>${fmt(need,1)} bar</b>${ok?"":" · hors plage habituelle d'une pompe"}</span>`;
    return `<button type="button" class="standard${closest?" near":""}" data-gph="${g}" data-need="${need}"><span><b>${fmt(g,2)} gph</b>${closest?" · le plus proche":""}</span><span>${fmt(f.kg,2)} kg/h</span><span class="useful"><b>${fmt(useful,1)} kW</b> utiles à ${fmt(pr,1)} bar</span>${press}</button>`;
  }).join("");
  document.querySelectorAll(".standard").forEach(b=>b.addEventListener("click",()=>{
    $("gph-num").value=b.dataset.gph; $("gph-range").value=b.dataset.gph;
    const n=parseFloat(b.dataset.need), usePr=(n>=PUMP_MIN&&n<=PUMP_MAX)?Math.round(n*10)/10:pr;
    $("press2-num").value=usePr; $("press2-range").value=usePr;
    $("eff2-num").value=e; $("eff2-range").value=e;
    $("corr2-num").value=c; $("corr2-range").value=Math.min(10,Math.max(-20,c));
    saveSettings(); showMode("check"); updateCheck();
  }));
}
function updateCheck(){
  const v=readCheck();
  if(!v){ blank(["check-useful","check-kg","check-l","check-burner"]); return; }
  const {g,pr,e,c}=v;
  const f=flowFromNozzle(g,pr,c);
  $("check-useful").textContent=fmt(f.burnerKw*e/100,1);
  $("check-kg").textContent=fmt(f.kg,2);
  $("check-l").textContent=fmt(f.litres,2);
  $("check-burner").textContent=fmt(f.burnerKw,1);
  if(typeof updateConso==="function") updateConso();
}
function showMode(mode){
  ["choose","check","conso","dju"].forEach(m=>{
    $("panel-"+m).hidden=(m!==mode);
    $("tab-"+m).classList.toggle("active",m===mode);
  });
  if(mode==="conso") updateConso();
  if(mode==="dju") updateDju();
}
$("tab-choose").addEventListener("click",()=>showMode("choose"));
$("tab-check").addEventListener("click",()=>showMode("check"));
$("tab-conso").addEventListener("click",()=>showMode("conso"));
$("tab-dju").addEventListener("click",()=>showMode("dju"));
bindPair("power-range","power-num",updateChoose);
/* Les réglages saisis sont gardés sur l'appareil, pour les retrouver à la prochaine ouverture */
const SETTINGS_KEY="reglette-bruleur-reglages-v1";
const SETTING_PAIRS=[["power-range","power-num"],["eff1-range","eff1-num"],["press1-range","press1-num"],["corr1-range","corr1-num"],
  ["gph-range","gph-num"],["press2-range","press2-num"],["eff2-range","eff2-num"],["corr2-range","corr2-num"]];
(function restoreSettings(){
  let saved; try{ saved=JSON.parse(localStorage.getItem(SETTINGS_KEY))||{}; }catch(e){ saved={}; }
  SETTING_PAIRS.forEach(([r,n])=>{ const v=saved[n]; if(Number.isFinite(v)){ $(n).value=v; $(r).value=Math.min(parseFloat($(r).max),Math.max(parseFloat($(r).min),v)); } });
})();
function saveSettings(){
  const out={}; SETTING_PAIRS.forEach(([,n])=>{ const v=parseFloat($(n).value); if(Number.isFinite(v)) out[n]=v; });
  localStorage.setItem(SETTINGS_KEY,JSON.stringify(out));
}
SETTING_PAIRS.forEach(([r,n])=>{ $(r).addEventListener("input",saveSettings); $(n).addEventListener("input",saveSettings); });
bindPair("eff1-range","eff1-num",updateChoose);
bindPair("press1-range","press1-num",updateChoose);
bindPair("corr1-range","corr1-num",updateChoose);
bindPair("gph-range","gph-num",updateCheck);
bindPair("press2-range","press2-num",updateCheck);
bindPair("eff2-range","eff2-num",updateCheck);
bindPair("corr2-range","corr2-num",updateCheck);
$("gph-chips").innerHTML=STANDARDS.slice(2,11).map(g=>`<button type="button" data-g="${g}">${fmt(g,2)}</button>`).join("");
document.querySelectorAll("#gph-chips button").forEach(b=>b.addEventListener("click",()=>{
  $("gph-num").value=b.dataset.g; $("gph-range").value=b.dataset.g; saveSettings(); updateCheck();
}));

/* ---------- Historique local ---------- */
function loadHistory(){
  const raw=localStorage.getItem(STORE_KEY);
  if(!raw) return [];
  try{ const data=JSON.parse(raw); return Array.isArray(data)?data.filter(validEntry):[]; }
  catch(e){ localStorage.setItem(BACKUP_KEY,raw); return []; }
}
function validEntry(x){
  return x && typeof x==="object" && typeof x.id==="string" && typeof x.date==="string"
    && (x.mode==="choose"||x.mode==="check")
    && x.inputs && typeof x.inputs==="object" && x.results && typeof x.results==="object"
    && Object.values(x.inputs).every(v=>Number.isFinite(v))
    && Object.values(x.results).every(v=>Number.isFinite(v))
    && REQUIRED[x.mode].inputs.every(k=>Number.isFinite(x.inputs[k]))
    && REQUIRED[x.mode].results.every(k=>Number.isFinite(x.results[k]));
}
const REQUIRED={
  choose:{inputs:["usefulKw","efficiencyPct","pressureBar"],results:["gph","kgPerHour"]},
  check:{inputs:["gph","pressureBar","efficiencyPct"],results:["usefulKw","kgPerHour"]}
};
function saveHistory(list){ localStorage.setItem(STORE_KEY,JSON.stringify(list)); }
let history=loadHistory();
let toastTimer=null;
function toast(message, actionLabel, action){
  const t=$("toast"); t.innerHTML="";
  const span=document.createElement("span"); span.textContent=message; t.appendChild(span);
  if(actionLabel){ const b=document.createElement("button"); b.type="button"; b.textContent=actionLabel;
    b.addEventListener("click",()=>{ action(); t.classList.remove("show"); }); t.appendChild(b); }
  t.classList.add("show"); clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove("show"),7000);
}
function corrText(x){ const c=x.inputs.correctionPct; return Number.isFinite(c)&&c!==0 ? `, correction ${c>0?"+":""}${fmt(c,0)} %` : ""; }
function describe(x){
  if(x.mode==="choose") return `Choisir : ${fmt(x.inputs.usefulKw,1)} kW utiles, rendement ${fmt(x.inputs.efficiencyPct,0)} %, ${fmt(x.inputs.pressureBar,1)} bar${corrText(x)} → gicleur ${fmt(x.results.gph,2)} gph (${fmt(x.results.kgPerHour,2)} kg/h)`;
  return `Vérifier : gicleur ${fmt(x.inputs.gph,2)} gph, ${fmt(x.inputs.pressureBar,1)} bar, rendement ${fmt(x.inputs.efficiencyPct,0)} %${corrText(x)} → ${fmt(x.results.usefulKw,1)} kW utiles (${fmt(x.results.kgPerHour,2)} kg/h)`;
}
function renderHistory(){
  const box=$("history");
  if(!history.length){ box.innerHTML='<p class="hint">Aucun calcul enregistré pour le moment.</p>'; return; }
  box.innerHTML="";
  [...history].reverse().forEach(x=>{
    const div=document.createElement("div"); div.className="history-item";
    const left=document.createElement("div");
    left.innerHTML=`<span></span><small></small>`;
    left.querySelector("span").textContent=describe(x);
    left.querySelector("small").textContent=new Date(x.date).toLocaleString("fr-FR");
    const del=document.createElement("button"); del.type="button"; del.textContent="Supprimer";
    del.addEventListener("click",()=>{
      const index=history.findIndex(h=>h.id===x.id); if(index<0) return;
      const [removed]=history.splice(index,1); saveHistory(history); renderHistory();
      toast("Calcul supprimé.","Annuler",()=>{ history.splice(index,0,removed); saveHistory(history); renderHistory(); });
    });
    div.append(left,del); box.appendChild(div);
  });
}
function addEntry(mode,inputs,results){
  history.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),date:new Date().toISOString(),mode,inputs,results});
  saveHistory(history); renderHistory(); toast("Calcul enregistré sur cet appareil.");
}
$("save-choose").addEventListener("click",()=>{
  const v=readChoose();
  if(!v){ toast("Calcul non enregistré : une valeur est vide ou hors limites."); return; }
  const {p,e,pr,c}=v, r=nozzleForPower(p,e,pr,c);
  addEntry("choose",{usefulKw:p,efficiencyPct:e,pressureBar:pr,correctionPct:c},
    {gph:r.gph,kgPerHour:r.kg,litresPerHour:r.litres,burnerKw:r.burnerKw});
});
$("save-check").addEventListener("click",()=>{
  const v=readCheck();
  if(!v){ toast("Calcul non enregistré : une valeur est vide ou hors limites."); return; }
  const {g,pr,e,c}=v, f=flowFromNozzle(g,pr,c);
  addEntry("check",{gph:g,pressureBar:pr,efficiencyPct:e,correctionPct:c},
    {kgPerHour:f.kg,litresPerHour:f.litres,burnerKw:f.burnerKw,usefulKw:f.burnerKw*e/100});
});
$("clear").addEventListener("click",()=>{
  if(!history.length){ toast("L'historique est déjà vide."); return; }
  if(!confirm(`Effacer définitivement les ${history.length} calcul(s) enregistré(s) sur cet appareil ? Les réglages en cours ne seront pas touchés.`)) return;
  const old=history; history=[]; saveHistory(history); renderHistory();
  toast("Historique effacé.","Annuler",()=>{ history=old; saveHistory(history); renderHistory(); });
});
$("export").addEventListener("click",()=>{
  // calculs enregistrés + cycles de consommation + prix du fioul (le calibrage du micro reste propre à chaque téléphone)
  const payload={app:"reglette-bruleur",version:APP_VERSION,exportedAt:new Date().toISOString(),
    entries:history, cycles:(typeof cycles!=="undefined"?cycles:[]), price:parseFloat($("price").value)};
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
  const d=new Date(), stamp=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  a.download=`reglette-bruleur-${stamp}.json`; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  toast(`Export : ${history.length} calcul(s) et ${cycles.length} cycle(s).`);
});
const cycleKey=c=>`${c.date||""}|${Math.round(c.run)}|${Math.round(c.rest)}`;
$("import-file").addEventListener("change",async ev=>{
  const file=ev.target.files[0]; ev.target.value=""; if(!file) return;
  let data; try{ data=JSON.parse(await file.text()); }catch(e){ toast("Fichier illisible : ce n'est pas du JSON valide."); return; }
  const entries=Array.isArray(data)?data:(Array.isArray(data?.entries)?data.entries:[]);
  const inCycles=Array.isArray(data?.cycles)?data.cycles:[];
  if(!entries.every(validEntry) || !inCycles.every(validCycle) || (!Array.isArray(data)&&data?.app!=="reglette-bruleur"&&!data?.entries)){
    toast("Fichier refusé : ce n'est pas un export de la Réglette brûleur."); return; }
  const known=new Set(history.map(h=>h.id)), freshE=entries.filter(x=>!known.has(x.id));
  const knownC=new Set(cycles.map(cycleKey)), freshC=inCycles.filter(c=>!knownC.has(cycleKey(c)));
  const box=$("import-preview"); box.hidden=false;
  const oldVersion=!Array.isArray(data)&&!("cycles" in data);
  box.innerHTML=`<p><strong>Aperçu de l'import</strong><br>${entries.length} calcul(s) dans le fichier, dont ${freshE.length} nouveau(x).<br>${inCycles.length} cycle(s) de consommation, dont ${freshC.length} nouveau(x).<br>Rien n'a encore été modifié.</p>`+
    (oldVersion?`<p class="hint">Ce fichier vient d'une ancienne version de l'appli, qui n'exportait pas les cycles. Mettez l'autre téléphone à jour (rechargez la page), puis exportez à nouveau.</p>`:"");
  const n=freshE.length+freshC.length;
  const merge=document.createElement("button"); merge.type="button"; merge.textContent=`Fusionner (${n} nouveau(x))`; merge.disabled=!n;
  merge.addEventListener("click",()=>{
    localStorage.setItem(BACKUP_KEY,JSON.stringify(history));
    history=[...history,...freshE].sort((a,b)=>a.date.localeCompare(b.date)); saveHistory(history); renderHistory();
    cycles=[...cycles,...freshC].sort((a,b)=>(a.date||"").localeCompare(b.date||"")); saveCycles(); updateConso();
    box.hidden=true; toast(`${freshE.length} calcul(s) et ${freshC.length} cycle(s) importé(s).`);
  });
  const cancel=document.createElement("button"); cancel.type="button"; cancel.textContent="Annuler";
  cancel.addEventListener("click",()=>{ box.hidden=true; });
  box.append(merge,cancel);
});


/* ---------- Consommation (cycles marche / arrêt) ---------- */
const CYCLES_KEY="reglette-bruleur-cycles-v1", CHRONO_KEY="reglette-bruleur-chrono-v1", PRICE_KEY="reglette-bruleur-prix-v1", USED_KEY="reglette-bruleur-cycles-used-v1";
const validCycle=c=>c&&Number.isFinite(c.run)&&Number.isFinite(c.rest)&&c.run>=0&&c.rest>=0&&(c.run+c.rest)>0;
function loadJSON(key,fallback){ try{ const v=JSON.parse(localStorage.getItem(key)); return v??fallback; }catch(e){ return fallback; } }
let cycles=(loadJSON(CYCLES_KEY,[])||[]).filter(validCycle);
let chrono=loadJSON(CHRONO_KEY,null); // {phase:"run"|"rest", start:ms, runSec?}
const saveCycles=()=>localStorage.setItem(CYCLES_KEY,JSON.stringify(cycles));
const saveChrono=()=>chrono?localStorage.setItem(CHRONO_KEY,JSON.stringify(chrono)):localStorage.removeItem(CHRONO_KEY);
const mmss=sec=>{ sec=Math.max(0,Math.round(sec)); const m=Math.floor(sec/60), s2=sec%60; return `${m}:${String(s2).padStart(2,"0")}`; };
function hm(sec){ const h=Math.floor(sec/3600), m=Math.round((sec%3600)/60); return h?`${h} h ${String(m).padStart(2,"0")}`:`${m} min`; }

const savedPrice=parseFloat(localStorage.getItem(PRICE_KEY)); if(Number.isFinite(savedPrice)) $("price").value=savedPrice;
const savedUsed=localStorage.getItem(USED_KEY); if(savedUsed!==null) $("cycles-used").value=savedUsed;
$("price").addEventListener("input",()=>{ const v=parseFloat($("price").value); if(Number.isFinite(v)) localStorage.setItem(PRICE_KEY,v); updateConso(); });
$("cycles-used").addEventListener("change",()=>{ localStorage.setItem(USED_KEY,$("cycles-used").value); updateConso(); });
$("conso-edit").addEventListener("click",()=>showMode("check"));

function usedRange(){ const n=parseInt($("cycles-used").value,10)||0; return n&&n<cycles.length ? cycles.length-n : 0; }
function renderCycles(){
  const box=$("cycles");
  if(!cycles.length){ box.innerHTML='<p class="hint">Aucun cycle pour le moment.</p>'; return; }
  const from=usedRange(); box.innerHTML="";
  cycles.forEach((c,i)=>{
    const row=document.createElement("div"); row.className="cycle"+(i<from?" off":"");
    const pct=100*c.run/(c.run+c.rest);
    row.innerHTML=`<b>${i+1}</b><span>🔥 ${mmss(c.run)}</span><span>💤 ${mmss(c.rest)}</span><span class="pct">${fmt(pct,1)} %</span>`;
    const del=document.createElement("button"); del.type="button"; del.textContent="✕"; del.setAttribute("aria-label",`Supprimer le cycle ${i+1}`);
    del.addEventListener("click",()=>{ const [removed]=cycles.splice(i,1); saveCycles(); updateConso();
      toast(`Cycle ${i+1} supprimé.`,"Annuler",()=>{ cycles.splice(i,0,removed); saveCycles(); updateConso(); }); });
    row.appendChild(del); box.appendChild(row);
  });
}
function updateConso(){
  renderCycles();
  const v=readCheck();
  const ids=["conso-lh","conso-duty","conso-day","conso-month","conso-kw","conso-ckwh","conso-span"];
  let f=null;
  if(v){ f=flowFromNozzle(v.g,v.pr,v.c);
    $("conso-setting").textContent=`Gicleur ${fmt(v.g,2)} gph à ${fmt(v.pr,1)} bar${v.c?`, correction ${fmt(v.c,0)} %`:""} → ${fmt(f.litres,2)} L/h quand il tourne`;
  } else $("conso-setting").textContent="Réglage du mode 2 incomplet : complétez-le d'abord.";
  const used=cycles.slice(usedRange());
  const run=used.reduce((a,c)=>a+c.run,0), tot=used.reduce((a,c)=>a+c.run+c.rest,0);
  const price=parseFloat($("price").value);
  if(!f||!tot){ blank(ids); $("conso-day-eur").textContent="—"; $("conso-month-eur").textContent="—"; return; }
  const duty=run/tot, lh=f.litres*duty, day=lh*24, month=day*30;
  $("conso-lh").textContent=fmt(lh,2);
  $("conso-duty").textContent=fmt(duty*100,1);
  $("conso-day").textContent=`${fmt(day,1)} L`;
  $("conso-month").textContent=`${fmt(month,0)} L`;
  const okP=Number.isFinite(price)&&price>=0;
  $("conso-day-eur").textContent=okP?`soit ${fmt(day*price,2)} €`:"prix ?";
  $("conso-month-eur").textContent=okP?`soit ${fmt(month*price,0)} €`:"prix ?";
  $("conso-kw").textContent=fmt(f.burnerKw*v.e/100*duty,1);
  const kwhPerL=DENSITY*PCI*v.e/100;
  $("conso-ckwh").textContent=okP?fmt(price/kwhPerL,3):"—";
  $("conso-span").textContent=hm(tot);
}
function readMs(minId,secId){ const m=parseFloat($(minId).value)||0, s2=parseFloat($(secId).value)||0; return (m<0||s2<0)?NaN:m*60+s2; }
$("cycle-add").addEventListener("click",()=>{
  const run=readMs("run-min","run-sec"), rest=readMs("rest-min","rest-sec");
  if(!validCycle({run,rest})||run<=0){ toast("Saisissez au moins un temps de marche (minutes et/ou secondes)."); return; }
  cycles.push({run,rest,date:new Date().toISOString()}); saveCycles(); updateConso();
  ["run-min","run-sec","rest-min","rest-sec"].forEach(id=>$(id).value="");
  toast(`Cycle ${cycles.length} ajouté : marche ${mmss(run)}, arrêt ${mmss(rest)}.`);
});
$("cycles-clear").addEventListener("click",()=>{
  if(!cycles.length){ toast("Il n'y a aucun cycle à effacer."); return; }
  const old=cycles; cycles=[]; saveCycles(); updateConso();
  toast("Cycles effacés.","Annuler",()=>{ cycles=old; saveCycles(); updateConso(); });
});

/* Chrono : les temps sont calculés à partir de l'heure réelle, ils restent justes même si l'écran se met en veille */
let wakeLock=null, tick=null;
async function keepAwake(on){
  try{ if(on&&"wakeLock" in navigator&&!wakeLock){ wakeLock=await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release",()=>{ wakeLock=null; }); }
       if(!on&&wakeLock){ await wakeLock.release(); wakeLock=null; } }catch(e){}
}
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible"&&(chrono||listening)) keepAwake(true); });
function renderChrono(){
  const b=$("chrono-btn");
  $("chrono-cancel").hidden=!chrono;
  b.classList.toggle("run",chrono?.phase==="run"); b.classList.toggle("rest",chrono?.phase==="rest");
  if(!chrono){ b.textContent="▶️ Le brûleur démarre"; return; }
  const el=(Date.now()-chrono.start)/1000;
  b.textContent= chrono.phase==="run" ? `🔥 En marche depuis ${mmss(el)} · touchez quand il s'arrête` : `💤 À l'arrêt depuis ${mmss(el)} · touchez quand il redémarre`;
}
function startTick(){ clearInterval(tick); if(chrono||listening){ tick=setInterval(renderChrono,500); keepAwake(true); } else keepAwake(false); renderChrono(); }
/* Démarrage / arrêt du brûleur, à l'heure t (ms). prevent = secondes de préventilation à déduire (écoute automatique) */
function markRun(t, prevent=0){
  if(chrono?.phase==="rest" && Number.isFinite(chrono.runSec)){
    const rest=(t-chrono.start)/1000, run=chrono.runSec;
    const r2=Math.max(0,run-prevent), z2=rest+Math.min(run,prevent);
    cycles.push({run:r2,rest:z2,date:new Date(t).toISOString()}); saveCycles(); updateConso();
    toast(`Cycle ${cycles.length} enregistré : marche ${mmss(r2)}, arrêt ${mmss(z2)}.`);
  }
  chrono={phase:"run",start:t}; saveChrono(); startTick();
}
function markStop(t){
  // sans démarrage connu (écoute lancée brûleur déjà allumé), on commence à compter à partir de cet arrêt
  chrono = chrono?.phase==="run" ? {phase:"rest",start:t,runSec:(t-chrono.start)/1000} : {phase:"rest",start:t};
  saveChrono(); startTick();
}
$("chrono-btn").addEventListener("click",()=>{
  const now=Date.now();
  if(!chrono||chrono.phase==="rest") markRun(now); else markStop(now);
});
$("chrono-cancel").addEventListener("click",()=>{ if(listening) stopListening(); chrono=null; saveChrono(); startTick(); toast("Chrono arrêté. Les cycles complets restent enregistrés."); });

/* ---------- Écoute automatique : le micro détecte le bruit du brûleur ---------- */
const AUTO_KEY="reglette-bruleur-ecoute-v1";
let auto=Object.assign({thr:-45,prevent:0,quiet:null,loud:null},loadJSON(AUTO_KEY,{}));
const saveAuto=()=>localStorage.setItem(AUTO_KEY,JSON.stringify(auto));
const HYST=3, CONFIRM_MS=4000;
let listening=false, audioCtx=null, stream=null, analyser=null, buf=null, sampler=null;
let level=null, heard=null, cand=null, calib=null;
const HIST_MAX=1800; let hist=[], lastHist=0; // une valeur par seconde, 30 minutes
function drawHist(){
  const c=$("hist"); if(!c||c.offsetParent===null) return;
  const dpr=window.devicePixelRatio||1, W=c.clientWidth, H=c.clientHeight;
  if(c.width!==W*dpr){ c.width=W*dpr; c.height=H*dpr; }
  const g=c.getContext("2d"); g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,W,H);
  const lo=-90, hi=0, y=v=>H-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*H;
  const n=hist.length; if(!n) return;
  const span=Math.max(60,(hist[n-1].t-hist[0].t)/1000), x=t=>W-((hist[n-1].t-t)/1000)/span*W;
  g.fillStyle="rgba(194,65,12,.15)";
  for(let i=0;i<n;i++) if(hist[i].on){ const x0=x(hist[i].t), x1=i+1<n?x(hist[i+1].t):W; g.fillRect(x0,0,Math.max(1,x1-x0),H); }
  g.strokeStyle="#292524"; g.setLineDash([4,3]); g.beginPath(); g.moveTo(0,y(auto.thr)); g.lineTo(W,y(auto.thr)); g.stroke(); g.setLineDash([]);
  g.strokeStyle="#c2410c"; g.lineWidth=2; g.beginPath();
  hist.forEach((h,i)=>{ const X=x(h.t), Y=y(h.v); i?g.lineTo(X,Y):g.moveTo(X,Y); }); g.stroke();
  $("hist-span").textContent=`Dernières ${Math.round(span/60)} min · trait pointillé = seuil · zones colorées = brûleur détecté`;
}
$("thr-num").value=auto.thr; $("thr-range").value=auto.thr; $("prevent-num").value=auto.prevent;
bindPair("thr-range","thr-num",()=>{ const v=parseFloat($("thr-num").value); if(Number.isFinite(v)){ auto.thr=v; saveAuto(); } renderMeter(); drawHist(); });
$("prevent-num").addEventListener("input",()=>{ const v=parseFloat($("prevent-num").value); if(Number.isFinite(v)&&v>=0){ auto.prevent=v; saveAuto(); } });

function renderMeter(){
  const pct=v=>Math.max(0,Math.min(100,(v+90)/90*100));
  $("meter-bar").style.width=level==null?"0%":pct(level)+"%";
  $("meter-thr").style.left=pct(auto.thr)+"%";
  $("meter-bar").classList.toggle("on",heard==="on");
  const st= heard==null ? "j'écoute…" : heard==="on" ? "🔥 brûleur entendu" : "💤 silence";
  $("auto-status").textContent=`Niveau : ${level==null?"—":fmt(level,0)} dB · seuil : ${fmt(auto.thr,0)} dB · ${cand?"changement en cours de confirmation…":st}`;
  const cal=[]; if(auto.quiet!=null) cal.push(`arrêt ${fmt(auto.quiet,0)} dB`); if(auto.loud!=null) cal.push(`marche ${fmt(auto.loud,0)} dB`);
  $("auto-calib").textContent=cal.length?`Calibrage : ${cal.join(" · ")}`:"Pas encore calibré.";
}
function sample(){
  analyser.getFloatTimeDomainData(buf);
  let sum=0; for(let i=0;i<buf.length;i++) sum+=buf[i]*buf[i];
  const db=20*Math.log10(Math.sqrt(sum/buf.length)+1e-9);
  level = level==null ? db : level*0.7+db*0.3;
  const now=Date.now();
  if(calib){ calib.vals.push(level); if(now>=calib.until){ const avg=calib.vals.reduce((a,b)=>a+b,0)/calib.vals.length; auto[calib.kind]=avg;
      if(auto.quiet!=null&&auto.loud!=null&&auto.loud>auto.quiet+2) auto.thr=Math.round((auto.quiet+auto.loud)/2);
      else if(calib.kind==="quiet") auto.thr=Math.round(avg+8);
      $("thr-num").value=auto.thr; $("thr-range").value=auto.thr; saveAuto();
      toast(auto.quiet!=null&&auto.loud!=null&&auto.loud<=auto.quiet+2 ? "Peu de différence entre marche et arrêt : rapprochez le téléphone du brûleur." : `Calibrage enregistré. Seuil réglé à ${auto.thr} dB.`);
      calib=null; } }
  // want : "on" au-dessus du seuil, "off" en dessous, null dans la zone de tolérance (on ne conclut rien et on n'annule rien)
  const want = level>auto.thr+HYST/2 ? "on" : level<auto.thr-HYST/2 ? "off" : null;
  if(want){
    if(want===heard) cand=null;
    else if(!cand||cand.state!==want) cand={state:want,since:now};
    else if(now-cand.since>=CONFIRM_MS){
      const first=heard==null, t=cand.since; heard=want; cand=null;
      hist.forEach(h=>{ if(h.t>=t) h.on=(heard==="on"); }); // la courbe colore depuis le vrai début du changement
      if(first){ if(heard==="off") markStop(now); }
      else if(heard==="on") markRun(t,auto.prevent); else markStop(t);
    }
  }
  if(now-lastHist>=1000){ lastHist=now; hist.push({t:now,v:level,on:heard==="on"}); if(hist.length>HIST_MAX) hist.shift(); drawHist(); }
  renderMeter();
}
async function startListening(){
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  }catch(e){ toast("Micro inaccessible : autorisez le micro pour cette page (il faut aussi qu'elle soit ouverte en https)."); return; }
  audioCtx=new (window.AudioContext||window.webkitAudioContext)(); await audioCtx.resume();
  analyser=audioCtx.createAnalyser(); analyser.fftSize=2048; buf=new Float32Array(analyser.fftSize);
  audioCtx.createMediaStreamSource(stream).connect(analyser);
  listening=true; level=null; heard=null; cand=null; chrono=null; saveChrono(); hist=[]; lastHist=0;
  sampler=setInterval(sample,100);
  $("auto-box").hidden=false; $("auto-btn").textContent="⏹️ Arrêter l'écoute"; $("auto-btn").classList.add("run");
  startTick(); renderMeter();
}
function stopListening(){
  clearInterval(sampler); sampler=null; listening=false; calib=null;
  try{ stream?.getTracks().forEach(tr=>tr.stop()); audioCtx?.close(); }catch(e){}
  stream=null; audioCtx=null; heard=null; cand=null;
  $("auto-btn").textContent="🎤 Démarrer l'écoute"; $("auto-btn").classList.remove("run");
  chrono=null; saveChrono(); startTick(); renderMeter();
}
$("auto-btn").addEventListener("click",()=>{ listening ? (stopListening(), toast("Écoute arrêtée. Les cycles complets restent enregistrés.")) : startListening(); });
function calibrate(kind){ if(!listening){ toast("Démarrez d'abord l'écoute."); return; } calib={kind,until:Date.now()+3000,vals:[]}; toast(kind==="quiet"?"Mesure du silence pendant 3 secondes…":"Mesure du bruit du brûleur pendant 3 secondes…"); }
$("cal-quiet").addEventListener("click",()=>calibrate("quiet"));
$("cal-loud").addEventListener("click",()=>calibrate("loud"));
// une écoute ne survit pas à une fermeture de page : on ne garde pas un chrono « automatique » orphelin
startTick(); renderMeter();

/* ---------- Prévision météo (degrés-jours unifiés, base 18 °C) ---------- */
const DJU_KEY="reglette-bruleur-dju-v1", DJU_BASE=18;
const djuOf=(tmin,tmax)=>Math.max(0,DJU_BASE-(tmin+tmax)/2);
let djuState=Object.assign({refL:12,refDays:1,refT:5.5,fixed:0,days:[]},loadJSON(DJU_KEY,{}));
const todayISO=()=>{ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
if(!Array.isArray(djuState.days)||!djuState.days.length){ djuState.days=Array.from({length:7},()=>({min:"",max:""})); djuState.start=todayISO(); }
if(!djuState.start) djuState.start=todayISO(); // les jours restent attachés à leur date
const saveDju=()=>localStorage.setItem(DJU_KEY,JSON.stringify(djuState));
[["ref-l","refL"],["ref-days","refDays"],["ref-t","refT"],["fixed","fixed"]].forEach(([id,k])=>{
  $(id).value=djuState[k];
  $(id).addEventListener("input",()=>{ const v=parseFloat($(id).value); if(Number.isFinite(v)){ djuState[k]=v; saveDju(); } updateDju(); });
});
function coefficient(){
  const {refL,refDays,refT,fixed}=djuState;
  const d=Math.max(0,DJU_BASE-refT)*refDays, heat=refL-fixed*refDays;
  if(!(refDays>0)||!(d>0)||!(heat>0)) return null;
  return heat/d;
}
function dayName(i){ const [y,m,dd]=djuState.start.split("-").map(Number); const d=new Date(y,m-1,dd+i); return d.toLocaleDateString("fr-FR",{weekday:"short",day:"numeric",month:"short"}); }
function renderFcRows(){
  const box=$("fc-rows"); box.innerHTML="";
  djuState.days.forEach((day,i)=>{
    const row=document.createElement("div"); row.className="fc";
    row.innerHTML=`<b>${dayName(i)}</b>
      <div class="fmin"><label>min °C</label><input type="number" step="0.5" inputmode="decimal" value="${day.min}" data-k="min"></div>
      <div class="fmax"><label>max °C</label><input type="number" step="0.5" inputmode="decimal" value="${day.max}" data-k="max"></div>
      <span class="fc-out" id="fc-out-${i}">—</span>`;
    const del=document.createElement("button"); del.type="button"; del.textContent="✕"; del.setAttribute("aria-label",`Supprimer ${dayName(i)}`);
    del.addEventListener("click",()=>{ djuState.days.splice(i,1); saveDju(); renderFcRows(); updateDju(); });
    row.appendChild(del);
    row.querySelectorAll("input").forEach(inp=>inp.addEventListener("input",()=>{ day[inp.dataset.k]=inp.value; saveDju(); updateDju(); }));
    box.appendChild(row);
  });
}
function updateDju(){
  const c=coefficient(), fixed=djuState.fixed||0;
  $("coef").textContent=c==null?"—":fmt(c,2);
  $("coef-note").textContent=c==null?"complétez la période de référence (il faut qu'il fasse moins de 18 °C)":`litres par DJU${fixed?` + ${fmt(fixed,1)} L/jour fixes`:""} · ${fmt(Math.max(0,DJU_BASE-djuState.refT),1)} DJU/jour pendant la référence`;
  // repères
  const temps=[12,8,5,2,0,-3,-5,-8], price=parseFloat($("price").value);
  $("dju-table").innerHTML = c==null ? '<p class="hint">Le tableau apparaît dès que le coefficient est calculé.</p>' :
    `<table class="dju-tab"><thead><tr><th>Moyenne dehors</th><th>DJU/jour</th><th>Fioul/jour</th><th>Coût/jour</th></tr></thead><tbody>${
    temps.map(t=>{ const d=Math.max(0,DJU_BASE-t), l=c*d+fixed; return `<tr${Math.abs(t-djuState.refT)<1.5?' class="now"':''}><td>${fmt(t,0)} °C</td><td>${fmt(d,0)}</td><td>${fmt(l,1)} L</td><td>${Number.isFinite(price)?fmt(l*price,2)+" €":"—"}</td></tr>`; }).join("")}</tbody></table>`;
  // prévision
  let tot=0, L=0, n=0;
  djuState.days.forEach((day,i)=>{
    const a=parseFloat(day.min), b=parseFloat(day.max), out=$(`fc-out-${i}`); if(!out) return;
    if(!Number.isFinite(a)||!Number.isFinite(b)){ out.textContent="—"; return; }
    const d=djuOf(Math.min(a,b),Math.max(a,b)); tot+=d; n++;
    const l=c==null?null:c*d+fixed; if(l!=null) L+=l;
    out.textContent=`${fmt(d,1)} DJU${l!=null?` → ${fmt(l,1)} L`:""}`;
  });
  $("fc-dju").textContent=n?fmt(tot,1):"—";
  $("fc-l").textContent=n&&c!=null?fmt(L,0):"—";
  $("fc-eur").textContent=n&&c!=null&&Number.isFinite(price)?`${fmt(L*price,0)} €`:"—";
  $("fc-avg").textContent=n&&c!=null?fmt(L/n,1):"—";
}
$("fc-add").addEventListener("click",()=>{ djuState.days.push({min:"",max:""}); saveDju(); renderFcRows(); updateDju(); });
$("fc-reset").addEventListener("click",()=>{ const old=djuState.days, oldStart=djuState.start; djuState.days=Array.from({length:7},()=>({min:"",max:""})); djuState.start=todayISO(); saveDju(); renderFcRows(); updateDju();
  toast("Prévision remise à zéro, à partir d'aujourd'hui.","Annuler",()=>{ djuState.days=old; djuState.start=oldStart; saveDju(); renderFcRows(); updateDju(); }); });
$("ref-from-conso").addEventListener("click",()=>{
  const lh=parseFloat(($("conso-lh").textContent||"").replace(",","."));
  if(!Number.isFinite(lh)){ toast("Pas encore de consommation mesurée dans l'onglet 3."); return; }
  djuState.refL=Math.round(lh*24*10)/10; djuState.refDays=1; $("ref-l").value=djuState.refL; $("ref-days").value=1; saveDju(); updateDju();
  toast(`Repris : ${fmt(djuState.refL,1)} L sur 24 h. Indiquez la température moyenne de ce moment-là.`);
});
$("price").addEventListener("input",()=>updateDju());
renderFcRows();
/* Prévision automatique : Open-Meteo (https://open-meteo.com), gratuit, sans clé */
if(djuState.place?.label) $("place").value=djuState.place.label;
if(djuState.wxDays) $("wx-days").value=String(djuState.wxDays);
$("wx-days").addEventListener("change",()=>{ djuState.wxDays=parseInt($("wx-days").value,10); saveDju(); });
$("wx-model").value=djuState.wxModel||"mf";
$("wx-model").addEventListener("change",()=>{ djuState.wxModel=$("wx-model").value; saveDju(); });
function wxSource(){
  const p=djuState.place, at=djuState.wxAt?new Date(djuState.wxAt):null;
  $("wx-src").textContent = p&&at
    ? `Prévision Open-Meteo pour ${p.label}${djuState.wxNote?` (${djuState.wxNote})`:""}, chargée le ${at.toLocaleDateString("fr-FR")} à ${at.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}. Rechargez-la chaque jour : les prévisions changent.`
    : "Prévisions fournies par Open-Meteo (service gratuit, sans compte). Il faut une connexion internet pour les charger ; seule la commune ou la position est envoyée.";
}
async function getJSON(url){
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),12000);
  try{ const r=await fetch(url,{signal:ctl.signal}); if(!r.ok) throw new Error("HTTP "+r.status); return await r.json(); }
  finally{ clearTimeout(timer); }
}
async function loadForecast(place){
  const n=parseInt($("wx-days").value,10)||7, model=$("wx-model").value;
  const base=`https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(4)}&longitude=${place.lon.toFixed(4)}&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
  const data=await getJSON(`${base}&forecast_days=${n}`);
  const t=data?.daily?.time, mx=[...(data?.daily?.temperature_2m_max||[])], mn=[...(data?.daily?.temperature_2m_min||[])];
  if(!Array.isArray(t)||!t.length) throw new Error("réponse vide");
  // Météo-France (AROME/ARPEGE) : 4 jours au plus ; il remplace le modèle automatique là où il a des valeurs
  let mfDays=0;
  if(model==="mf"){
    try{
      const mf=await getJSON(`${base}&forecast_days=${Math.min(4,n)}&models=meteofrance_seamless`);
      const mt=mf?.daily?.time||[];
      mt.forEach((d,j)=>{ const i=t.indexOf(d), a=mf.daily.temperature_2m_min?.[j], b=mf.daily.temperature_2m_max?.[j];
        if(i>=0&&Number.isFinite(a)&&Number.isFinite(b)){ mn[i]=a; mx[i]=b; mfDays++; } });
    }catch(e){ /* Météo-France indisponible : on garde le modèle automatique */ }
  }
  djuState.wxNote = model==="mf" ? (mfDays?`${mfDays} premiers jours Météo-France${t.length>mfDays?", suite modèle automatique":""}`:"Météo-France indisponible, modèle automatique") : "modèle automatique";
  const r1=v=>Number.isFinite(v)?Math.round(v*2)/2:"";
  const old={days:djuState.days,start:djuState.start};
  djuState.start=t[0]; djuState.days=t.map((_,i)=>({min:r1(mn[i]),max:r1(mx[i])}));
  djuState.place=place; djuState.wxAt=new Date().toISOString(); saveDju();
  renderFcRows(); updateDju(); wxSource();
  toast(`Prévision chargée : ${t.length} jours pour ${place.label}.`,"Annuler",()=>{ djuState.days=old.days; djuState.start=old.start; saveDju(); renderFcRows(); updateDju(); });
}
async function withBusy(btn,fn){
  const label=btn.textContent; btn.disabled=true; btn.textContent="⏳ Chargement…";
  try{ await fn(); }
  catch(e){ toast(navigator.onLine===false?"Pas de connexion internet : impossible de charger la météo.":"La météo n'a pas pu être chargée. Réessayez dans un moment, ou saisissez les températures à la main."); }
  finally{ btn.disabled=false; btn.textContent=label; }
}
$("wx-load").addEventListener("click",()=>withBusy($("wx-load"),async()=>{
  const q=$("place").value.trim();
  if(!q){ if(djuState.place) return loadForecast(djuState.place); toast("Indiquez une commune ou un code postal, ou utilisez « Ma position »."); return; }
  if(djuState.place && q===djuState.place.label) return loadForecast(djuState.place);
  const g=await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=fr&format=json`);
  const res=(g?.results||[]); const best=res.find(r=>r.country_code==="FR")||res[0];
  if(!best){ toast(`Commune introuvable : « ${q} ». Essayez avec le code postal.`); return; }
  const label=[best.name,best.admin2||best.admin1,best.country_code!=="FR"?best.country:null].filter(Boolean).join(", ");
  $("place").value=label;
  await loadForecast({label,lat:best.latitude,lon:best.longitude});
}));
$("wx-here").addEventListener("click",()=>{
  if(!navigator.geolocation){ toast("Ce navigateur ne donne pas la position. Saisissez la commune."); return; }
  const btn=$("wx-here");
  navigator.geolocation.getCurrentPosition(
    pos=>withBusy(btn,()=>{ const label="ma position"; $("place").value=label;
      return loadForecast({label,lat:pos.coords.latitude,lon:pos.coords.longitude}); }),
    ()=>toast("Position refusée ou indisponible. Saisissez la commune ou le code postal."),
    {enableHighAccuracy:false,timeout:15000,maximumAge:3600000});
});
wxSource();


$("version").textContent="v"+APP_VERSION;
updateChoose(); updateCheck(); updateConso(); updateDju(); renderHistory();
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
if(navigator.storage && navigator.storage.persist){ navigator.storage.persist().catch(()=>{}); }
