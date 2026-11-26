/* Complemento Redes-IP. No modifica analyze(), pingStats() ni createSamples(). */
window.iniciarHerramientasRed = function (api) {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const estado = r => r.issues.some(i => i.level === 'e') ? 'bad' : r.issues.length ? 'warn' : 'ok';
  const etiqueta = r => ({bad:'Conflicto',warn:'Revisar',ok:'Correcto'}[estado(r)]);
  const iconos = {pc:'▣',impresora:'▤',laptop:'▱',celular:'▯',tablet:'▭',tv:'▰'};
  const panel = $('#h-met').closest('.panel');
  const section = document.createElement('div');
  section.className = 'red-extra';
  section.innerHTML = `<h3>Topología de la red</h3><p class="hint">Selecciona un dispositivo para consultar sus parámetros.</p><div id="topologia-red"></div><div id="detalle-red" class="red-detalle" aria-live="polite"></div><h3>Asistente de configuración</h3><p class="hint">Recomendaciones sobre el escenario virtual seleccionado.</p><div id="asistente-red"></div><div class="toolbar"><button type="button" class="btn" id="red-aplicar">Aplicar correcciones</button></div><p id="red-aviso" class="hint" role="status"></p>`;
  panel.append(section);
  const bar = document.createElement('div'); bar.className = 'toolbar red-export';
  bar.innerHTML = '<button type="button" class="btn" id="red-pdf">Exportar PDF</button><button type="button" class="btn ghost" id="red-xlsx">Exportar Excel</button>';
  $('#h-cmp').closest('.panel').append(bar);
  let selected = null, lastKey = null, notice = '';
  const snapshot = () => ({key:api.active(),cfg:api.current().cfg,m:api.metrics(api.active())});
  function plan(s) {
    const c=s.cfg, rows=s.m.rows, used=new Set([`${c.base}.${c.gw}`]);
    // Conserva reservas y estáticas sanas. Reasigna manuales problemáticas fuera del pool.
    rows.filter(r=>r.d.mode!=='dhcp' && estado(r)==='ok').forEach(r=>used.add(r.ip));
    const changes=[], unresolved=[];
    for(const r of rows){
      if(r.d.mode==='dhcp' || estado(r)==='ok') continue;
      let ip=null;
      for(let i=1;i<=254;i++) { const v=`${c.base}.${i}`; if((i<c.start||i>c.end)&&!used.has(v)){ip=v;break;} }
      if(ip){used.add(ip);changes.push({id:r.d.id,name:r.d.name,from:r.ip,to:ip,mode:r.d.mode});}
      else unresolved.push(r.d.name+': no hay IP libre fuera del pool DHCP. Ajusta el rango manualmente.');
    }
    // Calcula capacidad después de las correcciones sin tocar el escenario.
    const projected={cfg:{...c},devices:api.current().devices.map(d=>{const p=changes.find(x=>x.id===d.id);return p?{...d,ip:p.to}:{...d};})};
    const remaining=api.analyze(projected).filter(r=>r.issues.length);
    return {changes,unresolved,remaining,secure:c.sec==='Abierta'};
  }
  function detail(s){
    const r=s.m.rows.find(x=>x.d.id===selected); const el=$('#detalle-red');
    if(!r){el.textContent='Selecciona un equipo de la topología.';return;}
    el.innerHTML=`<strong>${esc(r.d.name)}</strong><div>${esc(r.ip||'Sin IP')} · ${esc(api.mode[r.d.mode])} · ${esc(etiqueta(r))}</div><div class="mono">${esc(r.d.mac)}</div>${r.issues.map(i=>`<div>${esc(i.text)}</div>`).join('')}`;
  }
  function update(){
    const s=snapshot(); if(lastKey!==s.key){selected=null;notice='';lastKey=s.key;}
    $('#topologia-red').innerHTML=`<div class="red-router"><strong>Router</strong><span class="mono">${esc(s.cfg.base)}.${esc(s.cfg.gw)}</span><small>${esc(s.cfg.sec)} · /24</small></div><div class="red-nodos">${s.m.rows.map(r=>`<button type="button" class="red-nodo ${estado(r)}" data-red-id="${r.d.id}" aria-pressed="${selected===r.d.id}"><span class="red-icon" aria-hidden="true">${iconos[r.d.type]||'▣'}</span><strong>${esc(r.d.name)}</strong><small class="mono">${esc(r.ip||'Sin IP')}</small><small>${api.types[r.d.type].wifi?'Wi-Fi':'Cable'} · ${etiqueta(r)}</small></button>`).join('')}</div>`;
    detail(s); const p=plan(s);
    const items=[...p.changes.map(x=>`${x.name}: ${x.from||'Sin IP'} → ${x.to}`),...p.unresolved,...p.remaining.filter(r=>r.d.mode==='dhcp').map(r=>`${r.d.name}: ${r.issues.map(i=>i.text).join(', ')}. Revisa el pool DHCP.`),...(p.secure?['Cambiar la seguridad virtual de Abierta a WPA2.']:[])];
    $('#asistente-red').innerHTML=items.length?`<ul class="red-lista">${items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="red-sano">No se detectaron problemas de configuración.</p>';
    $('#red-aplicar').disabled=!p.changes.length&&!p.secure;
    $('#red-aviso').textContent=notice;
  }
  $('#topologia-red').addEventListener('click', e=>{const b=e.target.closest('[data-red-id]');if(!b)return;selected=Number(b.dataset.redId);$('#topologia-red').querySelectorAll('[data-red-id]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));detail(snapshot());});
  $('#red-aplicar').addEventListener('click',()=>{
    const p=plan(snapshot()); if(!p.changes.length&&!p.secure)return;
    if(!confirm('¿Aplicar las recomendaciones al escenario seleccionado? Puedes restaurar el ejemplo original en cualquier momento.'))return;
    const c=api.current();p.changes.forEach(x=>{const d=c.devices.find(d=>d.id===x.id);if(d)d.ip=x.to;});if(p.secure)c.cfg.sec='WPA2';
    notice=`Se aplicaron ${p.changes.length} correcciones de IP${p.secure?' y el cambio a WPA2':''}.`;api.render();
  });
  // Se actualiza con el render original, sin cambiar sus reglas.
  // Actualización directa al finalizar cada render del simulador.
  function report(){
    const sheets=[];
    for(const key of ['antes','despues']){
      const m=api.metrics(key),c=api.scenarios[key].cfg;
      const rows=[['Red doméstica - '+key],['Red',c.base+'.0/24'],['Máscara','255.255.255.0'],['Puerta de enlace',c.base+'.'+c.gw],['DHCP',c.base+'.'+c.start+' - '+c.base+'.'+c.end],['Seguridad',c.sec],['Dispositivos',m.total],['Conflictos',m.conflicts],['Advertencias',m.warns],['Equipos sin problemas (%)',m.okPct],['Latencia simulada (ms)',m.lat===null?'Sin respuesta':Number(m.lat.toFixed(1))],['Pérdida simulada (%)',Number(m.loss.toFixed(1))],[],['Dispositivo','Tipo','Modo','IP','MAC','Estado','Observaciones','Latencia simulada (ms)','Pérdida simulada (%)']];
      m.rows.forEach((r,i)=>rows.push([r.d.name,api.types[r.d.type].label,api.mode[r.d.mode],r.ip||'Sin IP',r.d.mac,etiqueta(r),r.issues.map(x=>x.text).join('; '),m.st[i].lat??'Sin respuesta',m.st[i].lost*100/m.st[i].sent]));
      sheets.push({name:key==='antes'?'Antes':'Después',rows});
    }
    sheets.push({name:'Comparación',rows:[['Métrica','Antes','Después','Cambio'],...api.comparison().map(([n,a,b,d])=>[n,a,b,d.t]),[],['Los valores de conectividad son simulados.']]});
    return sheets;
  }
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  // XLSX auténtico: paquete Open XML, ZIP sin compresión, sin dependencias externas.
  const enc=new TextEncoder();
  function crc(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;}
  function zip(files){const out=[],central=[];let offset=0,cs=0;for(const [name,content] of Object.entries(files)){const fn=enc.encode(name),data=enc.encode(content),sum=crc(data),h=new Uint8Array(30+fn.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,sum,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,fn.length,true);h.set(fn,30);const ch=new Uint8Array(46+fn.length),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,sum,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,fn.length,true);cv.setUint32(42,offset,true);ch.set(fn,46);out.push(h,data);central.push(ch);offset+=h.length+data.length;cs+=ch.length;}const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,central.length,true);ev.setUint16(10,central.length,true);ev.setUint32(12,cs,true);ev.setUint32(16,offset,true);return new Blob([...out,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});}
  function xlsx(sheets){const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg='http://schemas.openxmlformats.org/package/2006/relationships';const files={};files['[Content_Types].xml']=`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;files['_rels/.rels']=`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;files['xl/workbook.xml']=`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map((s,i)=>`<sheet name="${esc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;files['xl/_rels/workbook.xml.rels']=`<Relationships xmlns="${pkg}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`;sheets.forEach((s,i)=>{files[`xl/worksheets/sheet${i+1}.xml`]=`<worksheet xmlns="${ns}"><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="9" width="24" customWidth="1"/></cols><sheetData>${s.rows.map((r,j)=>`<row r="${j+1}">${r.map((v,k)=>{const ref=String.fromCharCode(65+k)+(j+1);return typeof v==='number'?`<c r="${ref}"><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,''))}</t></is></c>`;}).join('')}</row>`).join('')}</sheetData></worksheet>`;});return zip(files);}
  $('#red-xlsx').addEventListener('click',()=>download(xlsx(report()),'DomestiRed-reporte.xlsx'));
  $('#red-pdf').addEventListener('click',()=>{const w=window.open('','_blank');if(!w){alert('Permite las ventanas emergentes para generar el PDF.');return;}const body=report().map(s=>`<section><h2>${esc(s.name)}</h2><table>${s.rows.filter(r=>r.length).map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></section>`).join('');w.document.write(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Reporte DomestiRed</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Arial;color:#17212a}h1{color:#0e6f68}table{border-collapse:collapse;width:100%;table-layout:auto}td{border:1px solid #ccc;padding:5px;overflow-wrap:anywhere}tr{break-inside:avoid}section{break-before:page}section:first-of-type{break-before:auto}@media print{button{display:none}}</style><h1>DomestiRed — Reporte</h1><p>Resultados de conectividad simulados.</p><button onclick="window.print()">Guardar como PDF / imprimir</button>${body}</html>`);w.document.close();w.focus();w.print();});
  update();
  return update;
};
