"use strict";
const APP_VERSION = "1.0.1";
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
  if(!v){ blank(["choose-gph","choose-kg","choose-l","choose-burner"]); $("standards").innerHTML='<p class="hint">Complétez les valeurs ci-dessus (puissance, rendement entre 1 et 100 %, pression, correction).</p>'; return; }
  const {p,e,pr,c}=v;
  const r=nozzleForPower(p,e,pr,c);
  $("choose-gph").textContent=fmt(r.gph,2);
  $("choose-kg").textContent=fmt(r.kg,2);
  $("choose-l").textContent=fmt(r.litres,2);
  $("choose-burner").textContent=fmt(r.burnerKw,1);
  const near=[...STANDARDS].sort((a,b)=>Math.abs(a-r.gph)-Math.abs(b-r.gph)).slice(0,5).sort((a,b)=>a-b);
  $("standards").innerHTML=near.map(g=>{
    const f=flowFromNozzle(g,pr,c), useful=f.burnerKw*e/100;
    const closest=Math.abs(g-r.gph)===Math.min(...near.map(x=>Math.abs(x-r.gph)));
    return `<button type="button" class="standard${closest?" near":""}" data-gph="${g}"><span><b>${fmt(g,2)} gph</b>${closest?" · le plus proche":""}</span><span>${fmt(f.kg,2)} kg/h</span><span class="useful"><b>${fmt(useful,1)} kW</b> utiles</span></button>`;
  }).join("");
  document.querySelectorAll(".standard").forEach(b=>b.addEventListener("click",()=>{
    $("gph-num").value=b.dataset.gph; $("gph-range").value=b.dataset.gph;
    $("press2-num").value=pr; $("press2-range").value=pr;
    $("eff2-num").value=e; $("eff2-range").value=e;
    $("corr2-num").value=c; $("corr2-range").value=Math.min(10,Math.max(-20,c));
    showMode("check"); updateCheck();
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
}
function showMode(mode){
  const choose=mode==="choose";
  $("panel-choose").hidden=!choose; $("panel-check").hidden=choose;
  $("tab-choose").classList.toggle("active",choose);
  $("tab-check").classList.toggle("active",!choose);
}
$("tab-choose").addEventListener("click",()=>showMode("choose"));
$("tab-check").addEventListener("click",()=>showMode("check"));
bindPair("power-range","power-num",updateChoose);
bindPair("eff1-range","eff1-num",updateChoose);
bindPair("press1-range","press1-num",updateChoose);
bindPair("corr1-range","corr1-num",updateChoose);
bindPair("gph-range","gph-num",updateCheck);
bindPair("press2-range","press2-num",updateCheck);
bindPair("eff2-range","eff2-num",updateCheck);
bindPair("corr2-range","corr2-num",updateCheck);
$("gph-chips").innerHTML=STANDARDS.slice(2,11).map(g=>`<button type="button" data-g="${g}">${fmt(g,2)}</button>`).join("");
document.querySelectorAll("#gph-chips button").forEach(b=>b.addEventListener("click",()=>{
  $("gph-num").value=b.dataset.g; $("gph-range").value=b.dataset.g; updateCheck();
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
  const payload={app:"reglette-bruleur",version:APP_VERSION,exportedAt:new Date().toISOString(),entries:history};
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
  a.download="reglette-bruleur-historique.json"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
});
$("import-file").addEventListener("change",async ev=>{
  const file=ev.target.files[0]; ev.target.value=""; if(!file) return;
  let data; try{ data=JSON.parse(await file.text()); }catch(e){ toast("Fichier illisible : ce n'est pas du JSON valide."); return; }
  const entries=Array.isArray(data)?data:data.entries;
  if(!Array.isArray(entries) || !entries.every(validEntry)){ toast("Fichier refusé : format d'historique non reconnu."); return; }
  const known=new Set(history.map(h=>h.id));
  const fresh=entries.filter(x=>!known.has(x.id));
  const box=$("import-preview"); box.hidden=false;
  box.innerHTML=`<p><strong>Aperçu de l'import</strong><br>${entries.length} calcul(s) dans le fichier, ${fresh.length} nouveau(x), ${entries.length-fresh.length} déjà présent(s). Rien n'a encore été modifié.</p>`;
  const merge=document.createElement("button"); merge.type="button"; merge.textContent=`Fusionner (${fresh.length} nouveau(x))`;
  merge.disabled=!fresh.length;
  merge.addEventListener("click",()=>{
    localStorage.setItem(BACKUP_KEY,JSON.stringify(history));
    history=[...history,...fresh].sort((a,b)=>a.date.localeCompare(b.date));
    saveHistory(history); renderHistory(); box.hidden=true;
    toast(`${fresh.length} calcul(s) importé(s).`);
  });
  const cancel=document.createElement("button"); cancel.type="button"; cancel.textContent="Annuler";
  cancel.addEventListener("click",()=>{ box.hidden=true; });
  box.append(merge,cancel);
});

$("version").textContent="v"+APP_VERSION;
updateChoose(); updateCheck(); renderHistory();
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
if(navigator.storage && navigator.storage.persist){ navigator.storage.persist().catch(()=>{}); }
