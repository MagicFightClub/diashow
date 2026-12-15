// Dia-Show – Web-App für iPhone/iPad (15.12.2026)
// Alle Fotos bleiben auf dem Gerät (IndexedDB). Es wird nichts hochgeladen, es gibt keinen Server-Zugriff außer dem Laden der App selbst.
'use strict';
const $=q=>document.querySelector(q),app=$('#app'),show=$('#show'),dlg=$('#dialog'),waehler=$('#waehler');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pause=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- Datenbank ----------
const DB=new Promise((ok,nein)=>{const r=indexedDB.open('diashow',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('alben',{keyPath:'id',autoIncrement:true});d.createObjectStore('bilder',{keyPath:'id',autoIncrement:true}).createIndex('album','album')};r.onsuccess=()=>ok(r.result);r.onerror=()=>nein(r.error)});
async function tx(store,modus,fn){const d=await DB;return new Promise((ok,nein)=>{const t=d.transaction(store,modus),s=t.objectStore(store);let erg;const r=fn(s);if(r)r.onsuccess=()=>{erg=r.result};t.oncomplete=()=>ok(erg);t.onerror=t.onabort=()=>nein(t.error)})}
const alleAlben=()=>tx('alben','readonly',s=>s.getAll());
const album=id=>tx('alben','readonly',s=>s.get(id));
const speichereAlbum=a=>tx('alben','readwrite',s=>s.put(a));
const bilderVon=async id=>((await tx('bilder','readonly',s=>s.index('album').getAll(id)))||[]).sort((a,b)=>a.pos-b.pos);
const speichereBild=b=>tx('bilder','readwrite',s=>s.put(b));
const loescheBild=id=>tx('bilder','readwrite',s=>s.delete(id));
async function loescheAlbum(id){for(const b of await bilderVon(id))await loescheBild(b.id);await tx('alben','readwrite',s=>s.delete(id))}

// ---------- Einstellungen (nur auf diesem Gerät) ----------
const STD={dauer:6,ueb:.8,zufall:true,ausrichtung:true,fuellen:false,zoom:false,rot:0,hell:100};
const alleBilder=()=>tx('bilder','readonly',s=>s.getAll());
const alleFavs=async()=>((await alleBilder())||[]).filter(b=>b.fav).sort((a,b)=>(a.favZeit||0)-(b.favZeit||0));
let E={...STD};try{Object.assign(E,JSON.parse(localStorage.getItem('dia-einst')||'{}'))}catch(e){}
function merkeE(){try{localStorage.setItem('dia-einst',JSON.stringify(E))}catch(e){}wendeAn()}
function wendeAn(){const s=E.rot/100;$('#toenung').style.opacity=Math.pow(s,.8).toFixed(3);$('#dimmer').style.opacity=((100-E.hell)/100).toFixed(3);
 const r=document.documentElement.style;r.setProperty('--ueb',Math.max(0,+E.ueb)+'s');r.setProperty('--dauer',(+E.dauer+ +E.ueb)+'s');
 show.classList.toggle('fuellen',!!E.fuellen);show.classList.toggle('zoom',!!E.zoom)}

// ---------- Hilfen ----------
let urls=[];const url=b=>{const u=URL.createObjectURL(b);urls.push(u);return u};const urlsWeg=()=>{urls.forEach(u=>URL.revokeObjectURL(u));urls=[]};
async function ladeBild(blob){const u=URL.createObjectURL(blob),i=new Image();i.src=u;try{await i.decode()}catch(e){await new Promise(r=>{i.onload=i.onerror=r})}return{bild:i,weg:()=>URL.revokeObjectURL(u)}}
async function miniBild(blob,max=360){const{bild,weg}=await ladeBild(blob);const f=Math.min(1,max/Math.max(bild.naturalWidth,bild.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bild.naturalWidth*f));c.height=Math.max(1,Math.round(bild.naturalHeight*f));c.getContext('2d').drawImage(bild,0,0,c.width,c.height);weg();return new Promise(r=>c.toBlob(r,'image/jpeg',.8))}
// Maße (für die Ausrichtung) und GIF-Laufzeit
async function masse(blob){const{bild,weg}=await ladeBild(blob);const r={breite:bild.naturalWidth,hoehe:bild.naturalHeight};weg();return r}
async function gifDauer(blob){try{if(!/gif/i.test(blob.type||''))return 0;const b=new Uint8Array(await blob.arrayBuffer());if(b[0]!==0x47||b[1]!==0x49)return 0;let i=13,t=0;if(b[10]&0x80)i+=3*(2<<(b[10]&7));
 while(i<b.length){const c=b[i];if(c===0x21){if(b[i+1]===0xF9)t+=(b[i+4]|(b[i+5]<<8))||10;i+=2;while(i<b.length&&b[i])i+=b[i]+1;i++}else if(c===0x2C){const f=b[i+9];i+=10;if(f&0x80)i+=3*(2<<(f&7));i++;while(i<b.length&&b[i])i+=b[i]+1;i++}else break}return t*10}catch(e){return 0}}
// läuft das GIF von sich aus endlos? (NETSCAPE2.0-Block mit Schleifenzahl 0) – sonst startet die Show es selbst immer wieder neu
async function gifEndlos(blob){try{const b=new Uint8Array(await blob.arrayBuffer()),s='NETSCAPE2.0';for(let i=0;i<b.length-16;i++){let ok=true;for(let k=0;k<11;k++)if(b[i+k]!==s.charCodeAt(k)){ok=false;break}if(ok)return(b[i+13]|(b[i+14]<<8))===0}return false}catch(e){return false}}
async function ergaenze(b){if(b.breite&&b.gifMs!==undefined&&(!b.gifMs||b.gifEndlos!==undefined))return b;Object.assign(b,await masse(b.blob));b.gifMs=await gifDauer(b.blob);b.gifEndlos=b.gifMs?await gifEndlos(b.blob):true;try{await speichereBild(b)}catch(e){}return b}
function lang(el,beiLang,beiTipp){let t=null,x=0,y=0,lg=false;el.addEventListener('pointerdown',e=>{lg=false;x=e.clientX;y=e.clientY;clearTimeout(t);t=setTimeout(()=>{lg=true;beiLang(e)},550)});el.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>12)clearTimeout(t)});el.addEventListener('pointerup',e=>{clearTimeout(t);if(!lg&&beiTipp&&Math.hypot(e.clientX-x,e.clientY-y)<12)beiTipp(e)});el.addEventListener('pointercancel',()=>clearTimeout(t));el.addEventListener('contextmenu',e=>e.preventDefault())}

// ---------- Dialoge ----------
let beimSchliessen=null;
function oeffne(html,zu){dlg.innerHTML='<div class="blatt">'+html+'</div>';dlg.hidden=false;beimSchliessen=zu||null;return dlg.firstChild}
function schliesse(){if(dlg.hidden)return;dlg.hidden=true;dlg.innerHTML='';const f=beimSchliessen;beimSchliessen=null;if(f)f()}
dlg.addEventListener('click',e=>{if(e.target===dlg)schliesse()});
function frage(titel,text,ja,jaText='Entfernen'){const b=oeffne(`<h2>${esc(titel)}</h2><p class="info">${esc(text)}</p><div class="zeile"><button class="knopf" data-n>Abbrechen</button><button class="knopf haupt" data-j>${esc(jaText)}</button></div>`);b.querySelector('[data-n]').onclick=schliesse;b.querySelector('[data-j]').onclick=()=>{schliesse();ja()}}
function eingabe(titel,wert,ok){const b=oeffne(`<h2>${esc(titel)}</h2><div class="feld"><input type="text" value="${esc(wert)}" maxlength="60"></div><div class="zeile"><button class="knopf" data-n>Abbrechen</button><button class="knopf haupt" data-j>OK</button></div>`),i=b.querySelector('input');setTimeout(()=>i.focus(),50);const fertig=()=>{const v=i.value.trim();if(!v)return;schliesse();ok(v)};b.querySelector('[data-n]').onclick=schliesse;b.querySelector('[data-j]').onclick=fertig;i.onkeydown=e=>{if(e.key==='Enter')fertig()}}

// ---------- Ansichten ----------
let ansicht={art:'start'};
async function zeichne(){urlsWeg();if(ansicht.art==='album')return zeichneAlbum(ansicht.id);
 const alben=(await alleAlben()).sort((a,b)=>a.pos-b.pos);let h='<h1>Dia-Show<span class="rechts"><button class="rund" data-einst aria-label="Einstellungen">⚙</button></span></h1><div class="alben">';
 const favs=await alleFavs();if(favs.length)h+=`<button class="album" data-fav><div class="bild" style="background-image:url(${url(favs[favs.length-1].mini||favs[favs.length-1].blob)})"></div><div class="txt"><b>★ Favoriten</b><span>${favs.length} ${favs.length===1?'Foto':'Fotos'}</span></div></button>`;
 const inhalt=[];for(const a of alben){const b=await bilderVon(a.id);inhalt.push(b);h+=`<button class="album" data-id="${a.id}"><div class="bild" style="${b[0]?`background-image:url(${url(b[0].mini||b[0].blob)})`:''}"></div><div class="txt"><b>${esc(a.name)}</b><span>${b.length} ${b.length===1?'Foto':'Fotos'}</span></div></button>`}
 h+='<button class="album neu" data-neu aria-label="Neues Album">＋</button></div>';if(!alben.length)h+='<p class="leer">Lege ein Album an und wähle Fotos aus deiner Fotos-App oder aus „Dateien“.<br>Alle Fotos bleiben auf diesem Gerät.</p>';
 app.innerHTML=h;app.querySelector('[data-einst]').onclick=()=>einstellungen();
 app.querySelector('[data-neu]').onclick=()=>eingabe('Neues Album','',async name=>{const id=await speichereAlbum({name,pos:Date.now()});ansicht={art:'album',id};await zeichne();waehle()});
 const fv=app.querySelector('[data-fav]');if(fv)fv.onclick=()=>{ansicht={art:'album',id:'fav'};zeichne()};
 app.querySelectorAll('.album[data-id]').forEach(el=>{const id=+el.dataset.id;lang(el,()=>albumMenu(id),()=>{ansicht={art:'album',id};zeichne()})})}
async function zeichneAlbum(id){const fav=id==='fav',a=fav?{name:'★ Favoriten'}:await album(id);if(!a){ansicht={art:'start'};return zeichne()}const b=fav?await alleFavs():await bilderVon(id);
 if(fav&&!b.length){ansicht={art:'start'};return zeichne()}
 let h=`<h1><button class="zurueck" data-z aria-label="Zurück">‹</button>${esc(a.name)}<span class="rechts"><button class="rund" data-einst aria-label="Einstellungen">⚙</button>${fav?'':'<button class="rund" data-menu aria-label="Album-Menü">⋯</button>'}</span></h1>
 <div class="aktionen"><button class="knopf haupt" data-start ${b.length?'':'disabled'}>▶ Abspielen</button>${fav?'':'<button class="knopf" data-plus>＋ Fotos hinzufügen</button>'}</div>`;
 h+=b.length?'<div class="raster">'+b.map((x,i)=>`<button data-i="${i}" style="background-image:url(${url(x.mini||x.blob)})" aria-label="${esc(x.name||'Foto')}">${x.fav&&!fav?'<span class="stern">★</span>':''}${/gif/i.test(x.typ||'')?'<span class="gif">GIF</span>':''}</button>`).join('')+'</div>':'<p class="leer">Noch keine Fotos. Tippe auf „Fotos hinzufügen“.</p>';
 h+='<p class="hinweis">Tippen = ab diesem Foto abspielen · lange drücken = Favorit, Sichern, Bearbeiten, Entfernen</p>';
 app.innerHTML=h;app.querySelector('[data-z]').onclick=()=>{ansicht={art:'start'};zeichne()};app.querySelector('[data-einst]').onclick=()=>einstellungen();if(!fav)app.querySelector('[data-menu]').onclick=()=>albumMenu(id);
 if(!fav)app.querySelector('[data-plus]').onclick=waehle;const st=app.querySelector('[data-start]');if(b.length)st.onclick=()=>starte(id,-1);
 app.querySelectorAll('.raster button').forEach(el=>{const i=+el.dataset.i;lang(el,()=>bildMenu(b[i]),()=>starte(id,i))})}
function albumMenu(id){album(id).then(a=>{const b=oeffne(`<h2>${esc(a.name)}</h2><div class="menu"><button data-u><span class="sym">✎</span>Umbenennen</button><button class="gefahr" data-l><span class="sym">🗑</span>Album entfernen</button></div>`);
 b.querySelector('[data-u]').onclick=()=>eingabe('Album umbenennen',a.name,async n=>{a.name=n;await speichereAlbum(a);zeichne()});
 b.querySelector('[data-l]').onclick=()=>frage('Album entfernen?','Das Album und seine Fotos werden nur aus dieser App entfernt. Deine Fotos-App bleibt unverändert.',async()=>{await loescheAlbum(id);ansicht={art:'start'};zeichne()})})}

// ---------- Fotos hinzufügen ----------
function waehle(){waehler.value='';waehler.click()}
// Auswahl prüfen: alle Fotos sind angehakt, einzelne lassen sich abwählen
function pruefeAuswahl(fs){return new Promise(fertig=>{if(fs.length<2)return fertig(fs);const an=fs.map(()=>true),urls=fs.map(f=>URL.createObjectURL(f));let erg=null;
 const m=oeffne(`<h2>Auswahl prüfen<button data-x>Abbrechen</button></h2><div class="auswahlknoepfe"><button class="knopf" data-alle>Alle</button><button class="knopf" data-keine>Keine</button></div>
  <div class="raster auswahl">${fs.map((f,i)=>`<button data-i="${i}" class="an"><img decoding="async" src="${urls[i]}" alt=""><span class="haken">✓</span></button>`).join('')}</div>
  <button class="knopf haupt voll" data-ok></button>`,()=>{urls.forEach(u=>URL.revokeObjectURL(u));fertig(erg||[])});
 const ok=m.querySelector('[data-ok]'),knoepfe=[...m.querySelectorAll('.auswahl button')];
 const zeige=()=>{knoepfe.forEach((k,i)=>k.classList.toggle('an',an[i]));const n=an.filter(Boolean).length;ok.textContent=n?`${n} ${n===1?'Foto':'Fotos'} hinzufügen`:'Nichts ausgewählt';ok.disabled=!n};
 knoepfe.forEach((k,i)=>k.onclick=()=>{an[i]=!an[i];zeige()});
 m.querySelector('[data-alle]').onclick=()=>{an.fill(true);zeige()};m.querySelector('[data-keine]').onclick=()=>{an.fill(false);zeige()};
 m.querySelector('[data-x]').onclick=()=>schliesse();ok.onclick=()=>{erg=fs.filter((f,i)=>an[i]);schliesse()};zeige()})}
waehler.onchange=async()=>{let fs=[...waehler.files].filter(f=>f.type.startsWith('image/')||/\.(jpe?g|png|heic|heif|webp|gif)$/i.test(f.name));if(!fs.length||ansicht.art!=='album')return;
 fs=await pruefeAuswahl(fs);if(!fs.length)return;
 try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
 const p=document.createElement('div');p.className='fortschritt';document.body.append(p);let n=0,fehler=0,doppelt=0;const basis=Date.now();
 // Doppel im selben Album vermeiden: erst Größe vergleichen, nur bei gleicher Größe den Inhalt (Prüfsumme)
 const vorhanden=new Map();for(const b of await bilderVon(ansicht.id)){const l=vorhanden.get(b.groesse)||[];l.push(b);vorhanden.set(b.groesse,l)}
 for(const f of fs){p.innerHTML=`Fotos werden übernommen … ${n} von ${fs.length}<i style="width:${n/fs.length*100}%"></i>`;
  try{const gleich=vorhanden.get(f.size);let h=null;
   if(gleich){h=await pruefsumme(f);let schon=false;for(const b of gleich){if(!b.hash){try{b.hash=await pruefsumme(b.blob);if(b.id)await speichereBild(b)}catch(e){}}if(b.hash===h){schon=true;break}}if(schon){doppelt++;n++;continue}}
   const mini=await miniBild(f),m=await masse(f),neu={album:ansicht.id,name:f.name,typ:f.type||'image/jpeg',datum:f.lastModified||Date.now(),groesse:f.size,pos:basis+n,blob:f,mini,breite:m.breite,hoehe:m.hoehe,gifMs:await gifDauer(f),gifEndlos:await gifEndlos(f)};
   if(h)neu.hash=h;await speichereBild(neu);const l=vorhanden.get(f.size)||[];l.push(neu);vorhanden.set(f.size,l)}catch(e){fehler++}n++}
 const neuN=fs.length-fehler-doppelt;p.innerHTML=`${neuN} ${neuN===1?'Foto':'Fotos'} übernommen${doppelt?`, ${doppelt} schon im Album – übersprungen`:''}${fehler?`, ${fehler} ließen sich nicht lesen`:''}.<i style="width:100%"></i>`;setTimeout(()=>p.remove(),doppelt||fehler?4000:2500);zeichne()};
async function pruefsumme(blob){const d=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}

// ---------- Dia-Show ----------
let gifT=null,liste=[],idx=0,timer=null,pausiert=false,aktiv='A',ebUrl={A:null,B:null},nr=0,wl=null,leisteT=null,menuOffen=false;
async function wach(){try{if(navigator.wakeLock)wl=await navigator.wakeLock.request('screen')}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(!show.hidden&&document.visibilityState==='visible')wach()});
// voll = ganze Abspielfolge; liste = davon die Bilder, die zur aktuellen Ausrichtung des Geräts passen
let voll=[],querJetzt=null;
const istQuer=()=>innerWidth>=innerHeight;
function passend(l,muss){if(!E.ausrichtung)return l.slice();const q=istQuer(),p=l.filter(b=>b===muss||!b.breite||Math.abs(b.breite-b.hoehe)<b.breite*.05||(b.breite>b.hoehe)===q);return p.length?p:l.slice()}
async function starte(id,ab){const basis=id==='fav'?await alleFavs():await bilderVon(id);if(!basis.length)return;
 for(const b of basis)if(!b.breite||b.gifMs===undefined)await ergaenze(b);
 let l=basis.slice();const erst=ab>=0?basis[ab]:null;
 if(E.zufall){for(let i=l.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[l[i],l[j]]=[l[j],l[i]]}if(erst){l=l.filter(x=>x!==erst);l.unshift(erst)}}
 else if(ab>0)l=l.slice(ab).concat(l.slice(0,ab));
 voll=l;querJetzt=istQuer();liste=passend(voll,erst);idx=0;
 pausiert=false;$('#pausiert').hidden=true;$('#leiste [data-a=pause]').textContent='❚❚';wendeAn();show.hidden=false;
 // Vollbild: iPad kennt nur die webkit-Variante; das iPhone erlaubt Web-Apps keinen echten Vollbildmodus
 try{const d=document.documentElement;if(!document.fullscreenElement&&!document.webkitFullscreenElement){if(d.requestFullscreen)d.requestFullscreen().catch(()=>{});else if(d.webkitRequestFullscreen)d.webkitRequestFullscreen()}}catch(e){}
 wach();zeige(idx)}
// Schwarze Ränder verkleinern: reichen bis 25 % Vergrößerung zum Füllen, wird gefüllt, sonst 12 % vergrößert.
// Steht das Bild oben/unten über, wird vor allem unten abgeschnitten (Köpfe bleiben drin).
function einpassen(eb){const img=eb.querySelector('img'),w=img.naturalWidth,h=img.naturalHeight,W=show.clientWidth,H=show.clientHeight;
 let z=1,oy=50;if(!E.fuellen&&w&&h&&W&&H){const fit=Math.min(W/w,H/h),need=Math.max(W/w,H/h)/fit;
  if(need>1.001){z=need<=1.25?need:1.12;if(w/h<W/H)oy=0}}
 eb.style.setProperty('--z',z.toFixed(4));eb.style.setProperty('--oy',oy+'%')}
addEventListener('resize',()=>{if(!show.hidden)['A','B'].forEach(k=>einpassen($('#eb'+k)))});
// Sanft heranzoomen: 5 s gleichmäßig (1,5× so schnell wie früher), danach immer langsamer, ab ~30 s fast Stillstand
const ZV=.0155,ZT=7;
function zoomWert(t){return 1+(t<=5?ZV*t:ZV*5+ZV*ZT*(1-Math.exp(-(t-5)/ZT)))}
function zoomeSanft(img){img.getAnimations().forEach(a=>a.cancel());
 if(!E.zoom||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const L=60,f=[];for(let t=0;t<=L;t+=t<10?.5:2)f.push({transform:`scale(${zoomWert(t).toFixed(5)})`,offset:t/L});
 img.animate(f,{duration:L*1000,fill:'forwards',easing:'linear'})}
async function zeige(i){if(!liste.length)return ende();const n=liste.length;i=((i%n)+n)%n;idx=i;const meine=++nr,neu=aktiv==='A'?'B':'A',eb=$('#eb'+neu),img=eb.querySelector('img');
 clearTimeout(timer);const u=URL.createObjectURL(liste[i].blob);img.src=u;try{await img.decode()}catch(e){}
 if(meine!==nr){URL.revokeObjectURL(u);return}
 zoomeSanft(img);einpassen(eb);
 eb.classList.add('an');$('#eb'+aktiv).classList.remove('an');const alt=aktiv;aktiv=neu;
 clearInterval(gifT);const g=liste[i];if(g.gifMs&&g.gifEndlos===false)gifT=setInterval(()=>{const u2=URL.createObjectURL(g.blob),vorher=ebUrl[neu];img.src=u2;ebUrl[neu]=u2;if(vorher)setTimeout(()=>URL.revokeObjectURL(vorher),1000)},g.gifMs);
 setTimeout(()=>{if(ebUrl[alt]&&aktiv!==alt){URL.revokeObjectURL(ebUrl[alt]);ebUrl[alt]=null}},(+E.ueb+.2)*1000);if(ebUrl[neu])URL.revokeObjectURL(ebUrl[neu]);ebUrl[neu]=u;plane()}
// GIFs laufen mindestens einmal ganz durch
function plane(){clearTimeout(timer);if(!pausiert&&!menuOffen&&!show.hidden)timer=setTimeout(()=>zeige(idx+1),Math.max(Math.max(.3,+E.dauer)*1000,(liste[idx]&&liste[idx].gifMs)||0))}
// Gerät gedreht: Folge auf passende Bilder umstellen
addEventListener('resize',()=>{if(show.hidden||!voll.length||istQuer()===querJetzt)return;querJetzt=istQuer();const akt=liste[idx];liste=passend(voll);
 const i=liste.indexOf(akt);if(i>=0){idx=i;return}let k=voll.indexOf(akt);for(let n=0;n<voll.length;n++){k=(k+1)%voll.length;const j=liste.indexOf(voll[k]);if(j>=0){zeige(j);return}}zeige(0)});
function setzePause(p){pausiert=p;$('#pausiert').hidden=!p;$('#leiste [data-a=pause]').textContent=p?'▶':'❚❚';plane()}
function ende(){clearTimeout(timer);clearInterval(gifT);nr++;show.hidden=true;show.classList.remove('leiste');['A','B'].forEach(k=>{$('#eb'+k).classList.remove('an');$('#eb'+k+' img').removeAttribute('src');if(ebUrl[k])URL.revokeObjectURL(ebUrl[k]);ebUrl[k]=null});
 try{if(wl)wl.release()}catch(e){}wl=null;try{if(document.fullscreenElement)document.exitFullscreen();else if(document.webkitFullscreenElement)document.webkitExitFullscreen()}catch(e){}zeichne()}
function zeigeLeiste(){show.classList.add('leiste');clearTimeout(leisteT);leisteT=setTimeout(()=>show.classList.remove('leiste'),4000)}
$('#leiste').addEventListener('pointerdown',e=>e.stopPropagation());
$('#leiste').addEventListener('click',e=>{const a=e.target.closest('button');if(!a)return;zeigeLeiste();const k=a.dataset.a;
 if(k==='zurueck')zeige(idx-1);else if(k==='weiter')zeige(idx+1);else if(k==='pause')setzePause(!pausiert);else if(k==='einst')einstellungen(true);else if(k==='ende')ende()});
(()=>{let x=0,y=0,t=null,lg=false,aktivP=false;
 show.addEventListener('pointerdown',e=>{if(e.target.closest('#leiste'))return;aktivP=true;lg=false;x=e.clientX;y=e.clientY;clearTimeout(t);t=setTimeout(()=>{lg=true;bildMenu(liste[idx],true)},550)});
 show.addEventListener('pointermove',e=>{if(aktivP&&Math.hypot(e.clientX-x,e.clientY-y)>12)clearTimeout(t)});
 show.addEventListener('pointerup',e=>{if(!aktivP)return;aktivP=false;clearTimeout(t);if(lg)return;const dx=e.clientX-x,dy=e.clientY-y;
  if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)){zeige(dx<0?idx+1:idx-1)}else if(Math.abs(dy)>90&&dy>0){ende()}else if(Math.hypot(dx,dy)<12){show.classList.contains('leiste')?show.classList.remove('leiste'):zeigeLeiste()}});
 show.addEventListener('pointercancel',()=>{aktivP=false;clearTimeout(t)});show.addEventListener('contextmenu',e=>e.preventDefault())})();
document.addEventListener('keydown',e=>{if(show.hidden||!dlg.hidden)return;if(e.key==='ArrowRight')zeige(idx+1);else if(e.key==='ArrowLeft')zeige(idx-1);else if(e.key===' '){e.preventDefault();setzePause(!pausiert)}else if(e.key==='Escape')ende()});

// ---------- Langer Druck: Bild-Menü ----------
function bildMenu(b,inShow){if(!b)return;if(inShow){menuOffen=true;clearTimeout(timer)}
 const zu=()=>{if(inShow){menuOffen=false;plane()}};
 const m=oeffne(`<h2>${esc(b.name||'Foto')}</h2><div class="menu">
  <button data-f><span class="sym">${b.fav?'★':'☆'}</span>${b.fav?'Aus Favoriten entfernen':'Zu Favoriten hinzufügen'}</button>
  <button data-s><span class="sym">⤓</span>In Fotos sichern</button>
  <button data-b><span class="sym">✎</span>Bearbeiten</button>
  <button data-i><span class="sym">ⓘ</span>Infos</button>
  <button class="gefahr" data-l><span class="sym">🗑</span>Aus der Dia-Show entfernen</button></div>`,zu);
 m.querySelector('[data-f]').onclick=async()=>{b.fav=!b.fav;b.favZeit=Date.now();await speichereBild(b);schliesse();if(!inShow)zeichne()};
 m.querySelector('[data-s]').onclick=()=>{teilen(b.blob,b.name,b.typ);schliesse()};
 m.querySelector('[data-b]').onclick=()=>{beimSchliessen=null;bearbeiten(b,inShow,zu)};
 m.querySelector('[data-i]').onclick=()=>{beimSchliessen=null;info(b,zu)};
 m.querySelector('[data-l]').onclick=()=>{beimSchliessen=null;frage('Foto entfernen?','Das Foto wird nur aus dieser Dia-Show entfernt. In deiner Fotos-App bleibt es erhalten.',async()=>{await loescheBild(b.id);
  if(inShow){const i=liste.findIndex(x=>x.id===b.id);if(i>=0)liste.splice(i,1);voll=voll.filter(x=>x.id!==b.id);menuOffen=false;if(!liste.length)return ende();zeige(i>=liste.length?0:i)}else zeichne()});
  beimSchliessen=zu}}
async function teilen(blob,name,typ){const f=new File([blob],name||'foto.jpg',{type:typ||blob.type||'image/jpeg'});
 if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){}return}
 const a=document.createElement('a'),u=URL.createObjectURL(f);a.href=u;a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
async function info(b,zu){const{bild,weg}=await ladeBild(b.blob);const w=bild.naturalWidth,h=bild.naturalHeight;weg();
 const d=v=>v?new Date(v).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):'–';
 oeffne(`<h2>Infos<button data-z>Fertig</button></h2><div class="info">Name: ${esc(b.name||'–')}<br>Größe: ${(b.blob.size/1048576).toFixed(1)} MB<br>Maße: ${w} × ${h} Pixel<br>Datei-Datum: ${d(b.datum)}<br>Hinzugefügt: ${d(b.pos)}</div>`,zu).querySelector('[data-z]').onclick=schliesse}

// ---------- Bearbeiten (alles auf dem Gerät; Ergebnis kommt als Kopie direkt hinter das Original) ----------
async function bearbeiten(b,inShow,zu){const{bild,weg}=await ladeBild(b.blob);let rot=0;const W={hell:0,kon:0,sat:0,warm:0};
 const m=oeffne(`<h2>Bearbeiten<button data-x>Abbrechen</button></h2><canvas class="vorschau"></canvas>
  <div class="zeile"><button class="knopf" data-l>↺ Links drehen</button><button class="knopf" data-r>↻ Rechts drehen</button></div>
  ${[['hell','Helligkeit'],['kon','Kontrast'],['sat','Farbsättigung'],['warm','Wärme']].map(([k,t])=>`<div class="feld"><span>${t}</span><input type="range" min="-60" max="60" value="0" data-k="${k}"></div>`).join('')}
  <div class="zeile"><button class="knopf" data-0>Zurücksetzen</button><button class="knopf haupt" data-ok>Als Kopie speichern</button></div>`,()=>{weg();zu&&zu()});
 const cv=m.querySelector('canvas');let geplant=false;
 function male(ziel,max){const q=rot%180?[bild.naturalHeight,bild.naturalWidth]:[bild.naturalWidth,bild.naturalHeight];let f=Math.min(1,max/Math.max(...q));if(q[0]*q[1]*f*f>16e6)f=Math.sqrt(16e6/(q[0]*q[1]));
  ziel.width=Math.round(q[0]*f);ziel.height=Math.round(q[1]*f);const c=ziel.getContext('2d');c.save();c.translate(ziel.width/2,ziel.height/2);c.rotate(rot*Math.PI/180);
  const w=bild.naturalWidth*f,h=bild.naturalHeight*f;c.drawImage(bild,-w/2,-h/2,w,h);c.restore();
  if(W.hell||W.kon||W.sat||W.warm){const d=c.getImageData(0,0,ziel.width,ziel.height),p=d.data,B=1+W.hell/100,C=1+W.kon/100,S=1+W.sat/100,R=W.warm*.6;
   for(let i=0;i<p.length;i+=4){let r=p[i]*B,g=p[i+1]*B,bl=p[i+2]*B;r=(r-128)*C+128;g=(g-128)*C+128;bl=(bl-128)*C+128;const l=.299*r+.587*g+.114*bl;r=l+(r-l)*S+R;g=l+(g-l)*S;bl=l+(bl-l)*S-R;p[i]=r;p[i+1]=g;p[i+2]=bl}
   c.putImageData(d,0,0)}}
 const vorschau=()=>{if(geplant)return;geplant=true;requestAnimationFrame(()=>{geplant=false;male(cv,900)})};vorschau();
 m.querySelector('[data-l]').onclick=()=>{rot=(rot+270)%360;vorschau()};m.querySelector('[data-r]').onclick=()=>{rot=(rot+90)%360;vorschau()};
 m.querySelectorAll('input[type=range]').forEach(r=>r.oninput=()=>{W[r.dataset.k]=+r.value;vorschau()});
 m.querySelector('[data-0]').onclick=()=>{rot=0;for(const k in W)W[k]=0;m.querySelectorAll('input[type=range]').forEach(r=>r.value=0);vorschau()};
 m.querySelector('[data-x]').onclick=schliesse;
 m.querySelector('[data-ok]').onclick=async e=>{e.target.textContent='Wird gespeichert …';e.target.disabled=true;await pause(30);
  const c=document.createElement('canvas');male(c,1e9);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));
  const name=(b.name||'foto').replace(/\.[^.]+$/,'')+' (bearbeitet).jpg',neu={album:b.album,name,typ:'image/jpeg',datum:Date.now(),groesse:blob.size,pos:b.pos+.001,blob,mini:await miniBild(blob),breite:c.width,hoehe:c.height,gifMs:0};
  neu.id=await speichereBild(neu);if(inShow){const i=liste.findIndex(x=>x.id===b.id);liste.splice(i+1,0,neu);const k=voll.findIndex(x=>x.id===b.id);voll.splice(k+1,0,neu)}else zeichne();
  beimSchliessen=null;weg();const s=oeffne(`<h2>Gespeichert</h2><p class="info">Die bearbeitete Fassung liegt jetzt direkt hinter dem Original. Das Original bleibt unverändert.</p><div class="zeile"><button class="knopf" data-f>Fertig</button><button class="knopf haupt" data-s>In Fotos sichern</button></div>`,zu);
  s.querySelector('[data-f]').onclick=schliesse;s.querySelector('[data-s]').onclick=()=>{teilen(blob,name,'image/jpeg');schliesse()}}}

// ---------- Einstellungen ----------
async function einstellungen(inShow){if(inShow){menuOffen=true;clearTimeout(timer)}
 let platz='';try{const s=await navigator.storage.estimate();platz=`Belegt: ${(s.usage/1048576).toFixed(0)} MB`}catch(e){}
 const m=oeffne(`<h2>Einstellungen<button data-z>Fertig</button></h2>
  <div class="feld"><span>Dauer pro Bild<small>in Sekunden, frei wählbar</small></span><input type="number" inputmode="decimal" min="0.3" step="0.1" value="${E.dauer}" data-k="dauer"></div>
  <div class="feld"><span>Überblenden<small>in Sekunden (0 = harter Schnitt)</small></span><input type="number" inputmode="decimal" min="0" max="5" step="0.1" value="${E.ueb}" data-k="ueb"></div>
  <div class="feld"><span>Zufällige Reihenfolge</span><input type="checkbox" class="schalter" ${E.zufall?'checked':''} data-k="zufall"></div>
  <div class="feld"><span>Passend zur Ausrichtung<small>hochkant gehalten nur Hochformat-Bilder, quer nur Querformat</small></span><input type="checkbox" class="schalter" ${E.ausrichtung?'checked':''} data-k="ausrichtung"></div>
  <div class="feld"><span>Bildschirm füllen<small>schneidet Ränder ab statt schwarzer Balken</small></span><input type="checkbox" class="schalter" ${E.fuellen?'checked':''} data-k="fuellen"></div>
  <div class="feld"><span>Sanft heranzoomen</span><input type="checkbox" class="schalter" ${E.zoom?'checked':''} data-k="zoom"></div>
  <div class="feld"><span>Abendlicht<small>warmer Ton wie der Nachtmodus</small></span><input type="range" min="0" max="100" value="${E.rot}" data-k="rot"></div>
  <div class="feld"><span>Helligkeit</span><input type="range" min="20" max="100" value="${E.hell}" data-k="hell"></div>
  <p class="hinweis">Alle Fotos bleiben auf diesem Gerät – es wird nichts hochgeladen. ${platz}</p>`,()=>{if(inShow){menuOffen=false;plane()}});
 m.querySelector('[data-z]').onclick=schliesse;
 m.querySelectorAll('[data-k]').forEach(i=>{const k=i.dataset.k,f=()=>{if(i.type==='checkbox')E[k]=i.checked;else{const v=parseFloat(String(i.value).replace(',','.'));if(isNaN(v))return;E[k]=k==='dauer'?Math.max(.3,v):k==='ueb'?Math.min(5,Math.max(0,v)):v}merkeE();if(k==='ausrichtung'&&!show.hidden){querJetzt=null;dispatchEvent(new Event('resize'))}};i.addEventListener('input',f);i.addEventListener('change',f)})}

// ---------- Start ----------
wendeAn();zeichne();
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
