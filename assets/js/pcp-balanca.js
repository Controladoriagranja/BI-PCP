"use strict";
window.PcpBalanca=(()=>{
 const esc=v=>ApiScreen.escape(String(v??'—')),day=v=>String(v).slice(0,10).split('-').reverse().join('/');
 const name=u=>u==='10'?'Ave Nova':'Real Alimentos';
 const money=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),num=(v,d=2)=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
 const pct=v=>v==null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
 const table=(head,rows,compact=false,total=null)=>'<table'+(compact?' style="table-layout:fixed;min-width:1200px;width:100%"':'')+'><thead><tr>'+head.map(v=>'<th'+(compact?' style="white-space:normal;overflow-wrap:anywhere;padding:12px 4px"':'')+'>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody>'+(total?'<tfoot><tr class="cg-stops-total" style="font-weight:700">'+total.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr></tfoot>':'')+'</table>';
 function create(api){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-stops-dialog balanca-dialog';dialog.setAttribute('aria-label','Conferência dos bloqueios de balança');
  dialog.innerHTML='<header class="cg-stops-header"><div><h2>Bloqueio balança</h2><p>Referência: Dt Saída · OC carregadas com bloqueio vinculado · Meta: até 20%</p></div><div class="balanca-header-actions"><button type="button" class="if-button balanca-formula" title="Como os cálculos são feitos" aria-label="Como os cálculos são feitos" aria-haspopup="dialog">ƒx</button><button type="button" class="button balanca-close">Fechar</button></div></header><div class="cg-stops-body"><div class="cg-stops-view-filter"><label>Unidade<select id="balancaUnidade"><option value="">Todas</option><option value="10">Ave Nova</option><option value="111">Real Alimentos</option></select></label></div><p class="balanca-status" role="status"></p><div class="balanca-summary pcp-table-scroll"></div><p class="balanca-hint">Clique em um modal para filtrar as ocorrências abaixo. TOTAL mostra todas. Clique no romaneio para consultar o CFOP.</p><h3>Ocorrências de bloqueio</h3><p class="balanca-occurrence-scope balanca-hint" role="status"></p><p>Uma carga pode ter várias ocorrências e entra uma vez por dia no percentual, pela Dt Saída. A Data Bloqueio original é preservada para conferência.</p><div class="balanca-detail pcp-table-scroll"></div></div>';
  document.body.append(dialog);let context={},controller,generation=0,details=[],activeModal=null;
  const find=s=>dialog.querySelector(s),select=find('select');PcpMulti.enhance(find('.cg-stops-view-filter'));
  find('.balanca-formula').onclick=()=>IndicatorFormulas.open('Bloqueio balança');
  find('.balanca-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;controller?.abort();});
  const invoices=document.createElement('dialog');invoices.className='cg-dialog cg-stops-dialog balanca-dialog balanca-cfop-dialog';invoices.setAttribute('aria-label','Faturamento CFOP dos bloqueios');
  invoices.innerHTML='<header class="cg-stops-header"><div><h2>Faturamento CFOP</h2><p class="balanca-cfop-scope"></p></div><button type="button" class="button balanca-cfop-close">Fechar</button></header><div class="cg-stops-body"><p class="balanca-cfop-status" role="status"></p><div class="balanca-cfop-table pcp-table-scroll"></div><nav class="balanca-cfop-pages" aria-label="Páginas do faturamento"><button type="button" class="button balanca-cfop-prev">Anterior</button><span></span><button type="button" class="button balanca-cfop-next">Próxima</button></nav></div>';
  document.body.append(invoices);const invoiceFind=s=>invoices.querySelector(s);let invoiceContext={},invoicePage=1,invoiceGeneration=0,invoiceController;
  invoiceFind('.balanca-cfop-close').onclick=()=>invoices.close();
  invoices.addEventListener('close',()=>{invoiceGeneration++;invoiceController?.abort();});
  dialog.addEventListener('close',()=>{if(invoices.open)invoices.close();});
  async function loadInvoices(){
   const id=++invoiceGeneration;invoiceController?.abort();invoiceController=new AbortController();
   invoiceFind('.balanca-cfop-table').replaceChildren();invoiceFind('.balanca-cfop-pages').hidden=true;invoiceFind('.balanca-cfop-status').textContent='Buscando notas e produtos no CFOP…';
   try{
    const result=await api('/api/pcp/comparativo/bloqueio-balanca/cfop',{...invoiceContext,pagina:invoicePage},{silent:true,signal:invoiceController.signal});
    if(id!==invoiceGeneration)return;if(!result.ok)throw Error('Consulta não concluída');
    invoiceFind('.balanca-cfop-status').textContent=result.total_linhas?result.romaneios+' romaneio(s) · '+result.total_linhas+' item(ns) · Faturamento: '+money(result.total_faturado)+' · Peso faturado: '+num(result.peso_faturado_kg)+' kg':'Nenhum faturamento localizado para os romaneios bloqueados desta seleção.';
    invoiceFind('.balanca-cfop-table').innerHTML=table(['Data da nota','Unidade','Romaneio','Série','Nota fiscal','Cliente','Razão social','Produto','Descrição do produto','CFOP','Descrição CFOP','Peso (kg)','Valor faturado'],result.linhas.map(r=>[day(r.data),name(r.unidade),r.romaneio,r.serie,r.nota,r.cliente,r.razao_social,r.produto,r.descricao_produto,r.cfop,r.descricao_cfop,num(r.peso),money(r.valor_total_faturado)]));
    const pages=Math.max(1,Math.ceil(result.total_linhas/result.tamanho));invoiceFind('.balanca-cfop-pages').hidden=pages===1;invoiceFind('nav span').textContent='Página '+invoicePage+' de '+pages;invoiceFind('.balanca-cfop-prev').disabled=invoicePage<=1;invoiceFind('.balanca-cfop-next').disabled=invoicePage>=pages;
   }catch(error){if(id===invoiceGeneration&&error.name!=='AbortError')invoiceFind('.balanca-cfop-status').textContent='Não foi possível consultar o CFOP. '+error.message;}
  }
  invoiceFind('.balanca-cfop-prev').onclick=()=>{invoicePage--;loadInvoices();};invoiceFind('.balanca-cfop-next').onclick=()=>{invoicePage++;loadInvoices();};
  function openInvoices(filters,label){invoiceContext={...context,unidade:select.value||'10,111',...filters};invoicePage=1;invoiceFind('.balanca-cfop-scope').textContent=label+' · Romaneios bloqueados válidos';if(!invoices.open)invoices.showModal();loadInvoices();}
  function rowLink(row,column,label,action){
   const cell=row.cells[column],button=document.createElement('button');button.type='button';button.className='balanca-link';button.textContent=cell.textContent;button.title=label;cell.replaceChildren(button);row.classList.add('balanca-clickable');row.onclick=action;return button;
  }
  function invoiceLink(row,column,filters,label){rowLink(row,column,'Ver faturamento CFOP: '+label,()=>openInvoices(filters,label));}
  function selectModal(filter){
   activeModal=filter;
   find('.balanca-summary').querySelectorAll('tbody tr,tfoot tr').forEach(row=>{const selected=filter?row.dataset.unit===filter.unidade&&row.dataset.modal===filter.modal:row.parentElement.tagName==='TFOOT';row.classList.toggle('balanca-selected',selected);row.querySelector('.balanca-link')?.setAttribute('aria-pressed',String(selected));});
   renderDetails();
  }
  function renderDetails(){
   const rows=activeModal?details.filter(r=>r.unidade===activeModal.unidade&&r.modal_veiculo===activeModal.modal):details;
   const label=activeModal?name(activeModal.unidade)+' · '+activeModal.modal:'Todos os modais';
   find('.balanca-occurrence-scope').textContent=label+' · '+rows.length+' ocorrência(s)'+(rows.length?'':' · Nenhuma ocorrência de bloqueio nesta seleção.');
    find('.balanca-detail').innerHTML=table(['Dt Saída','Data bloqueio','Unidade','Romaneio','Ordem de carga','Pesagem','Placa','Modal do veículo','Hora bloqueio','Destino','Data destino','Diferença kg','Diferença %','Início expedição','Fim expedição','Tempo expedição','Usuário expedição','Responsável','Observação'],rows.map(r=>[day(r.data_referencia||r.datas_saida?.[0]),day(r.data_bloqueio),name(r.unidade),r.romaneio,r.ordem_carga,r.pesagem,r.placa,r.modal_veiculo,r.hora_bloqueio,r.destino,r.data_destino,r.diferenca_kg,r.diferenca_percentual,[r.expedicao?.data_inicio,r.expedicao?.hora_inicio].filter(Boolean).join(' ')||'—',[r.expedicao?.data_final,r.expedicao?.hora_final].filter(Boolean).join(' ')||'—',r.expedicao?.tempo_expedicao,r.expedicao?.usuario_expedicao,r.responsavel,r.observacao]));
   find('.balanca-detail').querySelectorAll('tbody tr').forEach((row,i)=>{const r=rows[i];invoiceLink(row,3,{unidade:r.unidade,romaneio:r.romaneio},name(r.unidade)+' · Romaneio '+r.romaneio);});
   find('.balanca-detail').scrollTop=0;
  }
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  async function load(){
   const id=++generation;controller?.abort();controller=new AbortController();find('.balanca-status').textContent='Conferindo bloqueios e cargas…';
   try{
    const result=await api('/api/pcp/comparativo/bloqueio-balanca',{...context,unidade:select.value||'10,111'},{silent:true,signal:controller.signal});
    if(id!==generation)return;if(!result.ok)throw Error('Consulta não concluída');
    find('.balanca-status').textContent=day(result.inicio)+' a '+day(result.fim)+' · '+result.detalhes.length+' ocorrência(s) · '+(result.resumo.every(r=>r.completa)?'Fontes conferidas':'Cobertura incompleta: percentual indisponível');
    const summaryRow=r=>[r.unidade==='TOTAL'?'TOTAL':name(r.unidade),r.modal_veiculo,r.cargas_validas,r.bloqueadas,pct(r.percentual),num(r.peso_faturado_kg),num(r.valor_medio_kg,4),num(r.peso_bloqueado_kg),money(r.prejuizo_estimado)];
    find('.balanca-summary').innerHTML=table(['Unidade','Modal do veículo','OC Carregadas','OC Bloqueadas','Bloqueio (%)','Peso faturado (kg)','Valor médio (R$/kg)','Peso bloqueado (kg)','Prejuízo estimado'],result.resumo_modais.map(summaryRow),true,summaryRow(result.total_modais));
    find('.balanca-summary').querySelectorAll('tbody tr').forEach((row,i)=>{const r=result.resumo_modais[i];row.dataset.unit=r.unidade;row.dataset.modal=r.modal_veiculo;rowLink(row,1,'Filtrar ocorrências: '+name(r.unidade)+' · '+r.modal_veiculo,()=>selectModal({unidade:r.unidade,modal:r.modal_veiculo}));});
    rowLink(find('.balanca-summary tfoot tr'),0,'Mostrar ocorrências de todos os modais',()=>selectModal(null));
    const completed=result.resumo.reduce((n,r)=>n+(r.cargas_com_expedicao_complementada||0),0),conflicts=result.resumo.reduce((n,r)=>n+(r.cargas_com_conflito_expedicao||0),0);
    if(completed)find('.balanca-status').textContent+=' · Expedição atualizada em '+completed+' carga(s)';
    if(conflicts)find('.balanca-status').textContent+=' · '+conflicts+' carga(s) com divergência de expedição para conferir';
    const missing=result.resumo.reduce((n,r)=>n+(r.romaneios_sem_faturamento?.length||0),0);
    if(missing)find('.balanca-status').textContent+=' · Valor indisponível: '+missing+' romaneio(s) sem faturamento e peso válidos';
    details=result.detalhes;selectModal(null);
   }catch(error){if(id===generation&&error.name!=='AbortError')find('.balanca-status').textContent='Não foi possível conferir os bloqueios. '+error.message;}
  }
  select.onchange=load;
  function open({inicio,fim,dias,unidade='10,111'}){context={inicio,fim,dias};select.value=unidade==='10,111'?'':unidade;find('.balanca-summary').replaceChildren();find('.balanca-detail').replaceChildren();if(!dialog.open)dialog.showModal();load();}
  return {open};
 }
 return {create};
})();

window.PcpCarregamento=(()=>{
 const esc=v=>ApiScreen.escape(String(v??'—'));
 const civil=v=>String(v??'').slice(0,10),br=v=>{const s=String(v??''),m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);return m?m[3]+'/'+m[2]+'/'+m[1]:s||'—';};
 const stamp=v=>{const s=String(v??''),time=s.match(/[T ](\d{2}:\d{2})(?::\d{2})?/);return /^\d{4}-\d{2}-\d{2}/.test(s)?br(s)+(time?' '+time[1]:''):s.replace(/(\d{2}:\d{2}):\d{2}/g,'$1')||'—';};
 const periodLabel=v=>/^\d{4}-\d{2}$/.test(String(v))?String(v).slice(5)+'/'+String(v).slice(0,4):br(v);
 const hora=v=>{if(v==null)return '—';const n=Math.round(v/60);return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');};
 const num=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2}),iso=d=>d.toISOString().slice(0,10),asDate=s=>new Date(s+'T00:00:00Z');
 const monday=s=>{const d=asDate(s);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return iso(d);};
 function weekKey(value){const d=asDate(civil(value));if(Number.isNaN(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));const y=d.getUTCFullYear();return 'SEM'+String(Math.ceil((((d-new Date(Date.UTC(y,0,1)))/86400000)+1)/7)).padStart(2,'0')+'/'+String(y).slice(-2);}
 function weekLabel(start){return weekKey(start).split('/')[0];}
 const groups={Atacado:['CAF','BTK','TRK'],Varejo:['TOC','TRE','VUC','HR'],Geral:['CAF','BTK','TRK','TOC','TRE','VUC','HR']};
 const weighted=(loads,ms)=>{const rows=loads.filter(r=>Number(r.kg)>0&&Number.isFinite(Number(r.segundos))&&ms.includes(r.modal)),kg=rows.reduce((n,r)=>n+Number(r.kg),0);return kg?rows.reduce((n,r)=>n+Number(r.kg)*Number(r.segundos),0)/kg:null;};
 function create(api){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-stops-dialog balanca-dialog tempo-dialog';dialog.setAttribute('aria-label','Tempo de carregamento');
  dialog.innerHTML='<header class="cg-stops-header"><h2>Tempo de carregamento</h2><button type="button" class="button tempo-close">Fechar</button></header><div class="cg-stops-body"><div class="pcp-toolbar tempo-filters">'+[['Ano','Year'],['Mês','Month'],['Semana','Week'],['Dia','Day'],['Unidade','Unit'],['Modal','Modal'],['Categoria','Category']].map(([label,id])=>'<label>'+label+'<select id="tempo'+id+'"></select></label>').join('')+'<button type="button" class="button tempo-clear">Limpar filtros</button></div><div class="tempo-result" aria-live="polite"></div></div>';
  const dock=document.createElement('div');dock.className='tempo-scroll-dock';dock.setAttribute('aria-label','Rolagem horizontal dos períodos');dock.tabIndex=0;dock.innerHTML='<div></div>';dialog.append(dock);
  function syncDock(){const table=dialog.querySelector('.tempo-summary');dock.hidden=!table||table.scrollWidth<=table.clientWidth;if(table){dock.firstElementChild.style.width=(dock.clientWidth+Math.max(0,table.scrollWidth-table.clientWidth))+'px';dock.scrollLeft=table.scrollLeft;}}
  dock.addEventListener('scroll',()=>{const table=dialog.querySelector('.tempo-summary');if(table&&Math.abs(table.scrollLeft-dock.scrollLeft)>1)table.scrollLeft=dock.scrollLeft;});
  dialog.addEventListener('scroll',e=>{if(e.target.matches?.('.tempo-summary'))syncDock();},true);window.addEventListener('resize',syncDock);
  document.body.append(dialog);const body=dialog.querySelector('.tempo-result'),fields=Object.fromEntries(['Year','Month','Week','Day','Unit','Modal','Category'].map(k=>[k,dialog.querySelector('#tempo'+k)]));
  let viewMode='semana';const categoryOf=m=>groups.Atacado.includes(m)?'Atacado':'Varejo';let source=null,current={},available=[],generation=0,controller,modalSelection=null;
  PcpMulti.enhance(dialog.querySelector('.tempo-filters'));
  const values=s=>PcpMulti.values(s.value),all=s=>[...s.options].map(o=>o.value).filter(Boolean);
  // Nesta subtela, desmarcar tudo é realmente uma seleção vazia, não "todas".
  for(const select of Object.values(fields)){
   const c=select.pcpMulti.controller,original=c.summary.bind(c);
   c.summary=state=>!state.selected.size?'Nenhum':state.selected.size===state.options.length?'Todos':original(state);
  }
  function options(select,items,reset=false){
   const before=values(select),old=all(select),wasAll=!old.length||old.every(v=>before.includes(v));
   select.innerHTML=items.map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');
   select.value=(reset||wasAll?items.map(x=>x[0]):before.filter(v=>items.some(x=>x[0]===v))).join(',');
  }
  function baseDays(){const years=new Set(values(fields.Year)),months=new Set(values(fields.Month));return available.filter(d=>years.has(d.slice(0,4))&&months.has(d.slice(0,7)));}
  function refresh(origin,reset=false){
   if(origin==='Year'){
    const years=new Set(values(fields.Year)),months=[...years].sort().flatMap(y=>Array.from({length:12},(_,i)=>y+'-'+String(i+1).padStart(2,'0')));
    options(fields.Month,months.map(m=>[m,new Date(m+'-01T00:00:00Z').toLocaleDateString('pt-BR',{month:'long',...(years.size>1?{year:'numeric'}:{}),timeZone:'UTC'}).replace(/^./,c=>c.toUpperCase())]),reset);
   }
   if(origin==='Year'||origin==='Month')options(fields.Week,[...new Set(baseDays().map(monday))].map(w=>[w,weekLabel(w)]),reset);
   if(['Year','Month','Week'].includes(origin)){
    const weeks=new Set(values(fields.Week));options(fields.Day,baseDays().filter(d=>weeks.has(monday(d))).map(d=>[d,br(d)]),reset);
   }
  }
  function setup(inherit=true){
   options(fields.Year,[...new Set(available.map(d=>d.slice(0,4)))].map(y=>[y,y]),true);refresh('Year',true);
   options(fields.Unit,(source.unidades||[]).map(u=>[String(u.unidade),u.unidade==='10'?'Ave Nova':'Real Alimentos']),true);
   options(fields.Modal,groups.Geral.map(m=>[m,m]),true);options(fields.Category,['Atacado','Varejo'].map(m=>[m,m]),true);
   if(inherit){
    const selected=String(current.dias||'').split(',').filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
    if(selected.length){fields.Year.value=[...new Set(selected.map(d=>d.slice(0,4)))].filter(y=>all(fields.Year).includes(y)).join(',');refresh('Year',true);fields.Month.value=[...new Set(selected.map(d=>d.slice(0,7)))].filter(m=>all(fields.Month).includes(m)).join(',');refresh('Month',true);fields.Day.value=selected.filter(d=>all(fields.Day).includes(d)).join(',');}
    if(current.unidade)fields.Unit.value=String(current.unidade).split(',').filter(u=>all(fields.Unit).includes(u)).join(',');
   }
  }
  function matches(date,period){return /^\d{4}-\d{2}-\d{2}/.test(period)?date===civil(period):/^\d{4}-\d{2}$/.test(period)?date.startsWith(period):weekKey(date)===period;}
  const table=(heads,rows)=>'<div class="pcp-table-scroll" tabindex="0" role="region" aria-label="Carregamentos utilizados"><table class="cg-table"><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function render(){
   dock.hidden=true;if(!source)return;
   const days=new Set(values(fields.Day)),months=new Set(values(fields.Month)),weeks=new Set(values(fields.Week)),years=new Set(values(fields.Year)),units=new Set(values(fields.Unit)),modals=values(fields.Modal).filter(m=>values(fields.Category).includes(categoryOf(m)));
   const selected=available.filter(d=>days.has(d)&&months.has(d.slice(0,7))&&weeks.has(monday(d))&&years.has(d.slice(0,4)));
   if(!selected.length||!units.size||!modals.length){body.innerHTML='<p class="tempo-reference">Nenhum dado nesta seleção. Marque pelo menos uma opção em cada filtro ou use Limpar filtros.</p>';return;}
   const dates=new Set(selected),unitRows=source.unidades.filter(u=>units.has(String(u.unidade))).map(u=>({...u,cargas:u.cargas.filter(r=>dates.has(civil(r.data))&&modals.includes(r.modal))}));
   const periods=[...new Set(selected.map(d=>viewMode==='dia'?d:viewMode==='mes'?d.slice(0,7):weekKey(d)))].sort();
   const allLoads=unitRows.flatMap(u=>u.cargas),showTotal=unitRows.length>1&&all(fields.Unit).every(unit=>units.has(unit)),summaryUnits=[...unitRows,...(showTotal?[{nome:'Total Geral',cargas:allLoads}]:[])];
   const headers=['Modal','Categoria',...periods.map(periodLabel),'Média ponderada'];
   const header='<tr class="tempo-block-columns">'+headers.map((h,i)=>'<th class="'+(i===headers.length-1?'tempo-weighted':i>1?'tempo-period-cell':'tempo-row-label')+'">'+esc(h)+'</th>').join('')+'</tr>';
   const summary=summaryUnits.map(u=>{
    const name=u.nome||(u.unidade==='10'?'Ave Nova':'Real Alimentos');
    const row=(label,ms,cls='')=>'<tr class="'+cls+'"><td>'+(ms.length===1&&groups.Geral.includes(label)?'<button type="button" class="tempo-modal-link" data-tempo-modal="'+esc(label)+'" title="Filtrar carregamentos de '+esc(label)+'">'+esc(label)+'</button>':esc(label))+'</td><td>'+esc(ms.length===1?categoryOf(ms[0]):'—')+'</td>'+periods.map(p=>'<td class="tempo-period-cell">'+hora(weighted(u.cargas.filter(r=>matches(civil(r.data),p)),ms))+'</td>').join('')+'<td class="tempo-weighted">'+hora(weighted(u.cargas,ms))+'</td></tr>';
    const modalRows=g=>groups[g].filter(m=>modals.includes(m)).map(m=>row(m,[m])).join(''),average=g=>row('Média '+g,groups[g].filter(m=>modals.includes(m)),g==='Geral'?'tempo-unit-general':'tempo-average');
    return '<tr class="tempo-block-title"><th colspan="'+headers.length+'">'+'<span class="tempo-unit-label">'+esc(name)+'</span></th></tr>'+header+modalRows('Atacado')+modalRows('Varejo')+average('Atacado')+average('Varejo')+'<tr class="tempo-channel-gap"><td colspan="'+headers.length+'"></td></tr>'+average('Geral');
   }).join('');
   body.innerHTML='<p class="tempo-reference">'+br(selected[0])+' a '+br(selected.at(-1))+' · '+selected.length+' dia(s) selecionado(s) · até '+br(source.fim)+' (D−1) · Horas e minutos · Médias ponderadas pelo peso líquido</p><div class="tempo-summary" tabindex="0" role="region" aria-label="Resumo dos tempos. Role horizontalmente para consultar os períodos."><table class="cg-table" style="width:'+(270+periods.length*104+136)+'px"><colgroup><col style="width:150px"><col style="width:120px">'+periods.map(()=>'<col style="width:104px">').join('')+'<col style="width:136px"></colgroup><tbody>'+summary+'</tbody></table></div><div class="tempo-used">'+unitRows.map(u=>{
    const totalKg=u.cargas.reduce((n,r)=>n+Number(r.kg||0),0),totalTime=u.cargas.reduce((n,r)=>n+Number(r.segundos||0),0),name=u.unidade==='10'?'Ave Nova':'Real Alimentos';
    return '<details open><summary>Carregamentos utilizados · '+name+' · '+u.cargas.length+'</summary><p>Total: '+num(totalKg)+' kg · Tempo total: '+hora(totalTime)+' · Média ponderada: '+hora(weighted(u.cargas,modals))+'</p>'+table(['Data','Modal','Categoria','Romaneio','Pesagem','Placa','Peso líquido (kg)','Início','Fim','Tempo'],u.cargas.map(r=>[br(r.data),r.modal,categoryOf(r.modal),r.romaneio,r.pesagem,r.placa,num(r.kg),stamp(r.inicio),stamp(r.fim),hora(r.segundos)]))+'</details>';
   }).join('')+'</div>';
   requestAnimationFrame(()=>{const scroll=body.querySelector('.tempo-summary');if(scroll){scroll.scrollLeft=scroll.scrollWidth;syncDock();}});
  }
  async function load(){
   const id=++generation;controller?.abort();controller=new AbortController();source=null;dock.hidden=true;body.textContent='Carregando tempos de carregamento…';
   try{
    const result=await api('/api/pcp/comparativo/tempo-carregamento',{...current,dias:undefined,inicio:String(current.fim).slice(0,4)+'-01-01',historico:false,unidade:'10,111',modal:undefined,versao:'ponderado-20261216-6'},{silent:true,signal:controller.signal});if(id!==generation)return;
    if(!result.ok||!Array.isArray(result.unidades))throw Error('Resposta de tempos incompleta.');source=result;
    const days=result.unidades.flatMap(u=>u.cargas.map(r=>civil(r.data))).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
    const datePeriods=result.unidades.flatMap(u=>(u.semanas||[]).map(p=>p.periodo)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
    available=[...new Set([...days,...datePeriods])].filter(d=>!result.fim||d<=civil(result.fim)).sort();setup();render();
   }catch(e){if(id===generation&&e.name!=='AbortError')body.textContent='Não foi possível consultar: '+e.message;}
  }
  function closeMenus(except){dialog.querySelectorAll('.pcp-select-multi.open').forEach(host=>{if(host!==except){host.classList.remove('open');host.querySelector('button')?.setAttribute('aria-expanded','false');}});}
  function positionMenus(){const bounds=dialog.getBoundingClientRect();dialog.querySelectorAll('.pcp-select-multi.open').forEach(host=>{const panel=host.querySelector('.checkbox-multiselect-panel'),r=host.querySelector('button').getBoundingClientRect(),width=Math.min(320,Math.max(260,r.width),bounds.width-24),top=Math.min(r.bottom+6,bounds.bottom-150);Object.assign(panel.style,{position:'fixed',minWidth:'0',width:width+'px',left:Math.max(bounds.left+12,Math.min(r.left,bounds.right-width-12))+'px',top:top+'px',maxHeight:Math.max(100,Math.min(320,bounds.bottom-top-12))+'px'});});}
  dialog.querySelector('.tempo-filters').addEventListener('click',e=>{const host=e.target.closest('.pcp-select-multi');if(host){closeMenus(host);queueMicrotask(positionMenus);}},true);
  dialog.querySelector('.cg-stops-body').addEventListener('scroll',positionMenus);window.addEventListener('resize',positionMenus);
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialog.querySelector('.pcp-select-multi.open')){e.preventDefault();e.stopPropagation();closeMenus();}});
  for(const [key,field] of Object.entries(fields))field.onchange=()=>{if(key==='Modal')modalSelection=null;refresh(key);render();};
  body.addEventListener('click',e=>{const button=e.target.closest('[data-tempo-modal]');if(!button)return;const m=button.dataset.tempoModal;if(modalSelection?.modal===m){fields.Modal.value=modalSelection.before;modalSelection=null;}else{modalSelection={modal:m,before:fields.Modal.value};fields.Modal.value=m;}render();closeMenus();});
  const switcher=document.createElement('fieldset');switcher.className='pcp-period-flags tempo-period-flags';switcher.innerHTML='<legend>Visualização dos tempos</legend>'+['dia','semana','mes'].map((v,i)=>'<label><input type="radio" name="tempoView" value="'+v+'" data-tempo-mode="'+v+'"><span>'+['Diário','Semanal','Mensal'][i]+'</span></label>').join('');dialog.querySelector('.tempo-filters').append(switcher);function syncMode(){switcher.querySelectorAll('input').forEach(x=>x.checked=x.value===viewMode);}switcher.onchange=e=>{if(e.target.dataset.tempoMode){viewMode=e.target.dataset.tempoMode;syncMode();render();}};syncMode();
  dialog.querySelector('.tempo-clear').onclick=()=>{if(source){modalSelection=null;setup(false);render();closeMenus();}};
  dialog.querySelector('.tempo-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;controller?.abort();closeMenus();});
  async function open(filters){modalSelection=null;current=filters;viewMode=filters.visao||'semana';syncMode();if(!dialog.open)dialog.showModal();await load();}
  return {open};
 }
 return {create};
})();
