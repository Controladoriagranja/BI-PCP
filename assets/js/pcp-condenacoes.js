"use strict";
window.PcpCondenacoes=(()=>{
 async function resilient(api,endpoint,params,options={}){
  for(let attempt=0;;attempt++){
   try{return await api(endpoint,params,options);}
   catch(error){
    if(error.name==='AbortError'||options.signal?.aborted||attempt>=1||![0,502,503,504].includes(error.status))throw error;
    await new Promise((resolve,reject)=>{
     const signal=options.signal,abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(new DOMException('Consulta cancelada','AbortError'));};
     const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},600);
     signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    });
   }
  }
 }

 const esc=ApiScreen.escape,n=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}),pct=v=>v==null?'—':n(v*100)+'%',day=v=>String(v||'').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3/$2/$1');
 const supplierKey=row=>JSON.stringify([row.granja??null,row.fornecedor??null]);
 const supplierPair=key=>{const pair=JSON.parse(key);return {granja:pair[0],fornecedor:pair[1]};};
 const supplierLabel=row=>(row.granja||'Granja não informada')+' - '+(row.fornecedor||'Fornecedor não informado');
 // Mesma transição de Unidade / Turno da Produtividade; nomes preservados.
 function normalizeView(value){
  const selected=new Set(PcpMulti.values(value).flatMap(item=>item==='geral'||item==='both'?['10','111']:[item]));
  if(selected.has('10')||(selected.has('1')&&selected.has('2'))){selected.add('10');selected.delete('1');selected.delete('2');}
  if(selected.has('111')&&!selected.has('10')){selected.delete('1');selected.delete('2');}
  return ['10','1','2','111'].filter(item=>selected.has(item)).join(',')||'10';
 }
 function bindUnitTurnView(select){
  const multi=select.pcpMulti,state=multi.controller.getState(multi.field),descriptor=Object.getOwnPropertyDescriptor(select,'value');
  const summary=multi.controller.summary;
  multi.controller.summary=function(current){return current===state&&normalizeView([...current.selected].join(','))==='10,111'?'Ave Nova + Real':summary.call(this,current);};
  Object.defineProperty(select,'value',{configurable:true,get:descriptor.get,set:value=>descriptor.set.call(select,normalizeView(value))});
  state.host.addEventListener('change',event=>{
   const input=event.target;
   if(!input.matches('input[type="checkbox"]'))return;
   event.stopImmediatePropagation();
   // Como na Produtividade, o seletor genérico não cria misturas de geral/turnos.
   if(input.hasAttribute('data-all')){select.value=select.value;return;}
   const value=String(input.value);if(!['10','1','2','111'].includes(value))return;
   const selected=new Set(PcpMulti.values(normalizeView(select.value)));
   if(input.checked){
    selected.add(value);
    if(value==='10'){selected.delete('1');selected.delete('2');}
    else if(value==='1'||value==='2'){selected.delete('10');selected.delete('111');}
    else if(value==='111'){selected.delete('1');selected.delete('2');}
   }else selected.delete(value);
   select.value=normalizeView([...selected].join(','));select.dispatchEvent(new Event('change',{bubbles:true}));
  },true);
  select.value=select.value;
 }
 function create(api){
  const transport=api;api=(endpoint,params,options)=>resilient(transport,endpoint,params,options);
  const el=document.createElement('dialog');el.className='cg-dialog cg-stops-dialog cg-cond-dialog';el.setAttribute('aria-label','Acompanhamento de condenações');
  el.innerHTML='<header class="cg-stops-header"><div><h2>Acompanhamento de condenações</h2><p class="cg-cond-context"></p></div><div class="cg-cond-actions"><button class="button cg-cond-back" hidden>Voltar ao resumo</button><button class="button cg-cond-close">Fechar</button></div></header><div class="cg-stops-body"><div class="cg-cond-toolbar"><div class="cg-cond-view-filter"><label>Visão <select id="cgCondVisao" class="cg-stops-view"><option value="10">Ave Nova — Geral</option><option value="1">Ave Nova — 1º turno</option><option value="2">Ave Nova — 2º turno</option><option value="111">Real Alimentos</option></select></label></div><div class="cg-cond-filters"><label>Grupo<select id="cgCondGrupo"><option value="">Todos</option></select></label><label>Condenação<select id="cgCondCausa"><option value="">Todas</option></select></label><label>Técnico<select id="cgCondTecnico"><option value="">Todos</option></select></label><label>Granja - Fornecedor<select id="cgCondFornecedor"><option value="">Todos</option></select></label></div></div><p class="cg-cond-status" role="status"></p><section class="cg-cond-summary"></section><section class="cg-cond-detail" hidden><h3></h3><div class="pcp-table-scroll cg-cond-rows"></div></section></div>';
  document.body.append(el);const view=el.querySelector('#cgCondVisao'),status=el.querySelector('.cg-cond-status'),summary=el.querySelector('.cg-cond-summary'),detail=el.querySelector('.cg-cond-detail');let context={},controller,generation=0,selected=null,activeGroup=null,page=1,cache=null,cacheKey='',moreBusy=false,detailTotal=0,detailLoaded=0,detailSort=null,detailDirection='desc',supplierDetail=null,openingKey='',history=[],mode='mensal',entryContext=null,entryView='geral';const weeklyCache=new Map();let detailRows=[];
  const technician=el.querySelector('#cgCondTecnico'),supplier=el.querySelector('#cgCondFornecedor'),back=el.querySelector('.cg-cond-back');const filters=el.querySelector('.cg-cond-filters'),groupFilter=el.querySelector('#cgCondGrupo'),causeFilter=el.querySelector('#cgCondCausa');PcpMulti.enhance(filters);PcpMulti.enhance(el.querySelector('.cg-cond-view-filter'));bindUnitTurnView(view);
  const supplierState=supplier.pcpMulti.controller.getState(supplier.pcpMulti.field);
  supplierState.search.addEventListener('input',()=>{
   const normalize=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
   const query=normalize(supplierState.search.value);
   supplierState.list.querySelectorAll('[data-filter-option]').forEach(row=>{row.hidden=!row.querySelector('[data-all]')&&!normalize(row.dataset.filterLabel).includes(query);});
  });
  const period=PcpCondPeriod.create(el,q=>{context=q;for(const previous of history){previous.page=1;previous.scroll=0;previous.sort=null;}page=1;cache=null;detailSort=null;if(supplierDetail)supplierDetail={...supplierDetail,page:1,scroll:0,sort:null};period.describe(context);load();});
  const picks=select=>PcpMulti.values(select.value).map(decodeURIComponent),accept=(select,value)=>!select.value||picks(select).includes(value);
  function options(select,labels){const keep=picks(select);select.innerHTML='<option value="">Todos</option>'+[...new Set([...labels,...keep])].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(v=>'<option value="'+esc(encodeURIComponent(v))+'">'+esc(v)+'</option>').join('');select.value=keep.map(encodeURIComponent).join(',');}
  function supplierOptions(rows){
   const keep=picks(supplier),items=new Map(rows.map(row=>[supplierKey(row),supplierLabel(row)]));
   for(const key of keep)if(!items.has(key))items.set(key,supplierLabel(supplierPair(key)));
   supplier.innerHTML='<option value="">Todos</option>'+[...items].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR',{numeric:true})).map(([key,label])=>'<option value="'+esc(encodeURIComponent(key))+'">'+esc(label)+'</option>').join('');
   supplier.value=keep.map(encodeURIComponent).join(',');
  }
  const navigationFields={group:groupFilter,cause:causeFilter,supplier};
  function remember(){history.push({byTechnician,activeGroup,selected,supplierDetail,filters:Object.fromEntries(Object.entries(navigationFields).map(([k,v])=>[k,v.value])),sort:detailSort,direction:detailDirection,page,scroll:detailHost.scrollTop});}
  function enterGroup(name){remember();groupFilter.value=encodeURIComponent(name);activeGroup=name;selected=null;supplierDetail=null;page=1;detailSort=null;load(true);}
  function enterCause(row){remember();groupFilter.value=encodeURIComponent(row.grupo);causeFilter.value=encodeURIComponent(row.causa);selected=row;supplierDetail=null;page=1;detailSort=null;load();}
  function enterSupplier(row){remember();const key=supplierKey(row);supplier.value=encodeURIComponent(key);supplierDetail={key,label:supplierLabel(row)};page=1;detailSort=null;load();}
  function resetNavigation(){history=[];supplierDetail=null;activeGroup=null;selected=null;page=1;detailSort=null;}
  async function goBack(){const previous=history.pop();if(!previous)return;for(const [k,v]of Object.entries(previous.filters))navigationFields[k].value=v;byTechnician=!!previous.byTechnician;if(byTechnician)technician.value='';activeGroup=previous.activeGroup;selected=previous.selected;supplierDetail=previous.supplierDetail;detailSort=previous.sort;detailDirection=previous.direction;page=1;const pending=load(true),id=generation;await pending;while(id===generation&&selected&&page<previous.page&&detailLoaded<detailTotal){const last=page;await more();if(page===last)break;}if(id===generation)detailHost.scrollTop=previous.scroll;}
  const label=(r,key)=>r.periodo_labels?.[key]||key.slice(5)+'/'+key.slice(0,4);
  const switches=document.createElement('div');switches.className='cg-cond-granularity';switches.setAttribute('role','group');switches.setAttribute('aria-label','Agrupamento das colunas');switches.innerHTML='<button type="button" data-cond-mode="mensal" aria-pressed="true">Mensal</button><button type="button" data-cond-mode="semanal" aria-pressed="false">Semanal</button>';el.querySelector('.cg-cond-toolbar').append(switches);
  const clear=document.createElement('button');clear.type='button';clear.className='button button-ghost-danger cg-cond-clear';clear.title='Limpar filtros e restaurar o contexto de abertura';clear.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a8 8 0 1 1 2.4 7M3 4v6h6"/></svg><span>Limpar filtros</span>';el.querySelector('.cg-cond-toolbar').append(clear);
  let byTechnician=false,splitType=false;
  const technicianButton=document.createElement('button');technicianButton.type='button';technicianButton.className='button';technicianButton.textContent='Acumulado por técnico';technicianButton.setAttribute('aria-pressed','false');el.querySelector('.cg-cond-actions').prepend(technicianButton);
  technicianButton.onclick=()=>{byTechnician=!byTechnician;technicianButton.setAttribute('aria-pressed',String(byTechnician));resetNavigation();load(true);};
  function renderTechnicians(r){
   const entries=r.resumo_tecnicos||[],heads=['Técnico',...r.meses.map(m=>label(r,m)),'Acumulado (%)','Peso (kg)'];
   const rows=entries.map(t=>[t.tecnico,...r.meses.map(m=>pct(t.meses[m]?.percentual)),pct(t.percentual),n(t.kg)]);
   rows.push(['TOTAL',...r.meses.map(m=>pct(r.totais_mensais[m]?.percentual)),pct(r.percentual),n(r.peso_condenado_kg)]);
   summary.innerHTML='<h3>Acumulado por técnico</h3><p class="cg-cond-note">Percentuais sobre o peso vivo do recorte, como no resumo por grupo. Clique no técnico para acompanhar seus grupos.</p><div class="pcp-table-scroll">'+table(heads,rows)+'</div>';
   entries.forEach((t,i)=>{const td=summary.querySelectorAll('tbody tr')[i].children[0],b=document.createElement('button');b.type='button';b.className='cg-stops-type';b.textContent=t.tecnico;b.onclick=()=>{resetNavigation();remember();technician.value=encodeURIComponent(t.tecnico);byTechnician=false;load();};td.replaceChildren(b);});
   summary.querySelector('tbody tr:last-child')?.classList.add('cg-stops-total');
  }
  const actionStack=document.createElement('div');actionStack.className='cg-cond-actions-stack';actionStack.append(clear,switches);el.querySelector('.cg-cond-toolbar').append(actionStack);
  clear.onclick=()=>{if(!entryContext)return;resetNavigation();detailDirection='desc';context={...entryContext};period.set(context);view.value=entryView;groupFilter.value='';causeFilter.value='';technician.value='';supplier.value='';cache=null;cacheKey='';weeklyCache.clear();el.querySelectorAll('.checkbox-multiselect.open').forEach(host=>{host.classList.remove('open');host.querySelector('button').setAttribute('aria-expanded','false');});period.describe(context);load();};
  switches.onclick=event=>{const button=event.target.closest('[data-cond-mode]');if(!button||button.dataset.condMode===mode)return;mode=button.dataset.condMode;switches.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));if(!selected)load(true);};
  const detailFilters=()=>({...(technician.value?{tecnicos:JSON.stringify(picks(technician))}:{}),
   ...(supplierDetail||supplier.value?{granja_fornecedores:JSON.stringify((supplierDetail?[supplierDetail.key]:picks(supplier)).map(key=>{const row=supplierPair(key);return [row.granja,row.fornecedor];}))}:{}),
   ...(groupFilter.value?{grupos:JSON.stringify(picks(groupFilter))}:{}),...(causeFilter.value?{condenacoes:JSON.stringify(picks(causeFilter))}:{})});
  // Identidade do fornecedor: par Granja + Fornecedor em todas as etapas.
  // O modo fornecedor_detalhado antigo ignora causa e tipo; nao utiliza-lo aqui.
  const drillFilters=()=>selected?{causa:selected.causa,...(selected.tipo?{tipo:selected.tipo}:{}),agrupado:!supplierDetail}:{};
  function filtered(full){options(groupFilter,full.opcoes_grupos||full.resumo.map(x=>x.grupo));options(causeFilter,full.opcoes_condenacoes||full.resumo.filter(x=>accept(groupFilter,x.grupo)).map(x=>x.causa));const source=full.resumo.filter(x=>accept(groupFilter,x.grupo)&&accept(causeFilter,x.causa)&&(!activeGroup||x.grupo===activeGroup));const causes=new Map();for(const x of source){const key=JSON.stringify([x.grupo,x.causa,...(splitType?[x.tipo]:[])]);let item=causes.get(key);if(!item){item={grupo:x.grupo,causa:x.causa,tipo:splitType?x.tipo:null,kg:0,meses:{}};causes.set(key,item);}item.kg+=Number(x.kg)||0;for(const m of full.meses){const kg=(item.meses[m]?.kg||0)+(Number(x.meses[m]?.kg)||0),den=full.totais_mensais[m]?.peso_vivo_kg;item.meses[m]={kg,percentual:den>0?kg/den:null};}}const rows=[...causes.values()].map(x=>({...x,percentual:full.peso_vivo_kg>0?x.kg/full.peso_vivo_kg:null}));const kg=rows.reduce((s,x)=>s+x.kg,0);return {...full,resumo_tipos:source,resumo:rows,peso_condenado_kg:kg,percentual:full.peso_vivo_kg>0?kg/full.peso_vivo_kg:null,totais_mensais:Object.fromEntries(full.meses.map(m=>{const total=rows.reduce((s,x)=>s+(x.meses[m]?.kg||0),0),den=full.totais_mensais[m]?.peso_vivo_kg;return [m,{...full.totais_mensais[m],kg:total,percentual:den>0?total/den:null}];}))};}
  const table=(heads,rows)=>'<table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  function renderTypeComposition(r){
   const kgByType={Total:0,Parcial:0},periodsByType={Total:{},Parcial:{}};
   for(const row of r.resumo_tipos||[])if(Object.hasOwn(kgByType,row.tipo)){
    kgByType[row.tipo]+=Number(row.kg)||0;
    for(const m of r.meses)periodsByType[row.tipo][m]=(periodsByType[row.tipo][m]||0)+(Number(row.meses?.[m]?.kg)||0);
   }
   const total=kgByType.Total+kgByType.Parcial;
   const periodPercent=(kg,m)=>pct(r.totais_mensais[m]?.peso_vivo_kg>0?kg/r.totais_mensais[m].peso_vivo_kg:null);
   const heads=['Tipo de condenação',...r.meses.map(m=>label(r,m)),'Acumulado (%)','Peso (kg)','Participação (%)'];
   const rows=['Total','Parcial'].map(tipo=>[tipo,...r.meses.map(m=>periodPercent(periodsByType[tipo][m]||0,m)),pct(r.peso_vivo_kg>0?kgByType[tipo]/r.peso_vivo_kg:null),n(kgByType[tipo]),pct(total>0?kgByType[tipo]/total:null)]);
   rows.push(['TOTAL',...r.meses.map(m=>periodPercent((periodsByType.Total[m]||0)+(periodsByType.Parcial[m]||0),m)),pct(r.peso_vivo_kg>0?total/r.peso_vivo_kg:null),n(total),pct(total>0?1:null)]);
   const section=document.createElement('section');section.className='cg-cond-composition';section.style.marginTop='28px';section.innerHTML='<h3>Composição das condenações — Total e Parcial</h3><p class="cg-cond-note">Cada período mostra a contribuição de Total e Parcial sobre seu peso vivo. O acumulado considera os pesos de todo o recorte; a participação mostra a distribuição do peso condenado entre os dois tipos.</p><div class="pcp-table-scroll">'+table(heads,rows)+'</div>';section.querySelector('tbody tr:last-child')?.classList.add('cg-stops-total');summary.append(section);
   const mainTable=summary.querySelector(':scope > .pcp-table-scroll > table'),compositionTable=section.querySelector('table');
   if(mainTable){
    const header=document.createElement('th');header.textContent='Participação (%)';mainTable.querySelector('thead tr').append(header);
    mainTable.querySelectorAll('tbody tr').forEach(tr=>{
     const weight=Number(tr.lastElementChild.textContent.replace(/\./g,'').replace(',','.'));
     const cell=document.createElement('td');cell.textContent=pct(total>0?weight/total:null);tr.append(cell);
    });
    for(const current of [mainTable,compositionTable]){
     const count=current.querySelectorAll('thead th').length,cols=document.createElement('colgroup');
     for(let i=0;i<count;i++){const col=document.createElement('col');col.style.width=i===0?'24%':(76/(count-1))+'%';cols.append(col);}
     current.prepend(cols);current.classList.add('cg-cond-aligned-table');
    }
   }

  }
  function renderGroups(r){const groups=new Map();for(const x of r.resumo){const key=JSON.stringify([x.grupo,...(splitType?[x.tipo]:[])]);let g=groups.get(key);if(!g){g={nome:x.grupo,tipo:x.tipo,kg:0,meses:{}};groups.set(key,g);}g.kg+=x.kg;for(const m of r.meses)g.meses[m]=(g.meses[m]||0)+(x.meses[m]?.kg||0);}const entries=[...groups.values()];const heads=['Grupo',...(splitType?['Tipo']:[]),...r.meses.map(m=>label(r,m)),'Acumulado (%)','Peso (kg)'];const rows=entries.map(g=>[g.nome,...(splitType?[g.tipo]:[]),...r.meses.map(m=>pct(r.totais_mensais[m]?.peso_vivo_kg>0?g.meses[m]/r.totais_mensais[m].peso_vivo_kg:null)),pct(r.peso_vivo_kg>0?g.kg/r.peso_vivo_kg:null),n(g.kg)]);rows.push(['TOTAL',...(splitType?['']:[]),...r.meses.map(m=>pct(r.totais_mensais[m]?.percentual)),pct(r.percentual),n(r.peso_condenado_kg)]);summary.innerHTML='<h3>Resumo por grupo</h3><p class="cg-cond-note">Clique no grupo para consultar suas condenações.</p><div class="pcp-table-scroll">'+table(heads,rows)+'</div>';entries.forEach((g,i)=>{const td=summary.querySelectorAll('tbody tr')[i].children[0],b=document.createElement('button');b.type='button';b.className='cg-stops-type';b.textContent=g.nome;b.onclick=()=>enterGroup(g.nome);td.replaceChildren(b);});summary.querySelector('tbody tr:last-child')?.classList.add('cg-stops-total');}
  const detailValues=d=>supplierDetail?[day(d.data),d.empresa,d.turno,supplierLabel(d),d.galpao,d.lote,d.tecnico,d.cidade,d.codigo,d.condenacao,d.tipo,n(d.ocorrencia),pct(d.percentual),n(d.peso_total),n(d.peso_pesagem)]:[d.empresa,supplierLabel(d),d.galpao,d.lote,pct(d.percentual),n(d.peso_total),n(d.peso_pesagem)];
  const detailHost=detail.querySelector('.cg-cond-rows');
  function configureSupplierClicks(){if(supplierDetail)return;detailHost.querySelectorAll('tbody tr').forEach((tr,index)=>{const td=tr.children[1],row=detailRows[index];if(!td||!row||td.querySelector('button'))return;const b=document.createElement('button');b.type='button';b.className='cg-stops-type';b.textContent=supplierLabel(row);b.onclick=()=>enterSupplier(row);td.replaceChildren(b);});}
  async function more(){if(moreBusy||!selected||detailLoaded>=detailTotal||!el.open)return;const id=generation,next=page+1;moreBusy=true;detailHost.setAttribute('aria-busy','true');try{const r=await api('/api/pcp/comparativo/condenacoes',{...context,visao:view.value||'geral',...drillFilters(),...detailFilters(),pagina:next,...(detailSort?{ordenar:detailSort,direcao:detailDirection}:{})},{silent:true,signal:controller.signal});if(id!==generation)return;if(!r.ok||!r.detalhes.length)throw Error();const body=detailHost.querySelector('tbody');body.insertAdjacentHTML('beforeend',r.detalhes.map(d=>'<tr>'+detailValues(d).map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join(''));detailRows.push(...r.detalhes);configureSupplierClicks();page=next;detailLoaded+=r.detalhes.length;status.hidden=true;}catch(e){if(id===generation&&e.name!=='AbortError'){status.hidden=false;status.textContent='Não foi possível carregar mais ocorrências. Role a tabela novamente para tentar.';}}finally{if(id===generation){moreBusy=false;detailHost.setAttribute('aria-busy','false');}}}
  const baseDetailKeys=['empresa','granja_fornecedor','galpao','lote','percentual','peso_total','peso_pesagem'];
  const supplierKeys=['data','empresa','turno','granja_fornecedor','galpao','lote','tecnico','cidade','codigo','condenacao','tipo','ocorrencia','percentual','peso_total','peso_pesagem'];
  detailHost.addEventListener('pcp:sort',e=>{detailSort=(supplierDetail?supplierKeys:baseDetailKeys)[e.detail.index];detailDirection=e.detail.direction;page=1;load();});
  function configureDetailSort(){const table=detailHost.querySelector('table');if(!table)return;table.dataset.serverSort='true';if(detailSort){table.dataset.sortColumn=(supplierDetail?supplierKeys:baseDetailKeys).indexOf(detailSort);table.dataset.sortDirection=detailDirection;}PcpTableSort.enhance(table);}
  detailHost.addEventListener('scroll',()=>{if(detailHost.scrollTop+detailHost.clientHeight>=detailHost.scrollHeight-100)more();});
  async function load(useCache=false){const id=++generation;moreBusy=false;detailTotal=0;detailLoaded=0;detailRows=[];controller?.abort();controller=new AbortController();status.hidden=false;status.textContent='Carregando condenações…';el.setAttribute('aria-busy','true');technicianButton.setAttribute('aria-pressed',String(byTechnician||history.some(x=>x.byTechnician)));back.hidden=!history.length;back.textContent=history.at(-1)?.byTechnician?'Voltar aos técnicos':supplierDetail?'Voltar aos fornecedores':selected?'Voltar às condenações':'Voltar aos grupos';summary.hidden=!!selected;detail.hidden=!selected;summary.replaceChildren();detail.querySelector('.cg-cond-rows').replaceChildren();
   try{const key=JSON.stringify([context,view.value,detailFilters()]);const base=useCache&&!selected&&cacheKey===key?cache:await api('/api/pcp/comparativo/condenacoes',{...context,...detailFilters(),visao:view.value||'geral',...(selected?{...drillFilters(),pagina:page,...(detailSort?{ordenar:detailSort,direcao:detailDirection}:{})}:{})},{silent:true,signal:controller.signal});if(id!==generation)return;if(!base.ok)throw Error();if(!selected){cache=base;cacheKey=key;if(!useCache)weeklyCache.delete(key);}let full=base;if(!selected&&!byTechnician&&mode==='semanal'){if(weeklyCache.has(key))full=weeklyCache.get(key);else{full=await PcpCondPeriod.weekly(api,{...context,...detailFilters(),visao:view.value||'geral'},base,{silent:true,signal:controller.signal});if(id!==generation)return;weeklyCache.set(key,full);}}if(!Array.isArray(full.opcoes_granja_fornecedores))throw new Error('Atualize o backend para filtrar Granja - Fornecedor.');options(technician,full.opcoes_tecnicos||[]);supplierOptions(full.opcoes_granja_fornecedores||[]);const r=filtered(full);
    status.textContent='';status.hidden=true;
    if(!selected&&!full.resumo.length){status.hidden=false;status.textContent='O indicador é calculado pelo Diário da Indústria, mas não há registros detalhados de condenações carregados para este dia/unidade/turno. Isso não significa condenação zero.';summary.innerHTML='<p>Detalhamento indisponível neste recorte. A carga detalhada precisa ser conferida.</p>';return;}
    if(selected){detail.querySelector('h3').textContent=(supplierDetail?supplierDetail.label+' · '+selected.causa:selected.causa)+(supplierDetail?' · Pesagens individuais':' · Consolidado por unidade, granja, fornecedor, galpão e lote');const cols=supplierDetail?['Data','Unidade','Turno','Granja - Fornecedor','Galpão','Lote','Técnico','Cidade','Código','Condenação original','Tipo','Ocorrências','Percentual (%)','Peso condenado (kg)','Peso abatido / pesagem (kg)']:['Unidade','Granja - Fornecedor','Galpão','Lote','Percentual (%)','Peso condenado (kg)','Peso abatido / pesagem (kg)'];detail.querySelector('.cg-cond-rows').innerHTML=r.detalhes.length?table(cols,r.detalhes.map(detailValues)):'<p>Sem ocorrências neste recorte.</p>';
     detailRows=r.detalhes;detailTotal=r.total_detalhes;detailLoaded=r.detalhes.length;detailHost.scrollTop=0;configureDetailSort();configureSupplierClicks();
    }else if(byTechnician){renderTechnicians(r);}else if(!activeGroup){renderGroups(r);}else{const heads=['Grupo','Condenação',...(splitType?['Tipo']:[]),...r.meses.map(m=>label(r,m)),'Acumulado (%)','Peso (kg)'];const rows=r.resumo.map(x=>[x.grupo,x.causa,...(splitType?[x.tipo]:[]),...r.meses.map(m=>pct(x.meses[m]?.percentual)),pct(x.percentual),n(x.kg)]);rows.push(['TOTAL','',...(splitType?['']:[]),...r.meses.map(m=>pct(r.totais_mensais[m]?.percentual)),pct(r.percentual),n(r.peso_condenado_kg)]);summary.innerHTML='<button type="button" class="button cg-cond-groups-back">Voltar aos grupos</button><h3>'+esc(activeGroup)+' — Condenações por '+(mode==='semanal'?'semana':'mês')+'</h3><p class="cg-cond-note">Percentuais sobre o peso vivo. Acumulado ponderado pelos pesos do período. Clique na causa para abrir as ocorrências.</p><div class="pcp-table-scroll">'+table(heads,rows)+'</div>';summary.querySelector('.cg-cond-groups-back').onclick=goBack;r.resumo.forEach((x,i)=>{const td=summary.querySelectorAll('tbody tr')[i].children[1],b=document.createElement('button');b.type='button';b.className='cg-stops-type';b.textContent=x.causa;b.onclick=()=>enterCause(x);td.replaceChildren(b);});summary.querySelector('tbody tr:last-child')?.classList.add('cg-stops-total');}
    if(!selected)renderTypeComposition(r);
   }catch(e){if(id===generation&&e.name!=='AbortError'){status.hidden=false;status.textContent=e.message==='Atualize o backend para filtrar Granja - Fornecedor.'?e.message:'Não foi possível consultar as condenações. Tente novamente.';summary.replaceChildren();detail.querySelector('.cg-cond-rows').replaceChildren();}}
   finally{if(id===generation)el.setAttribute('aria-busy','false');}
  }
  groupFilter.onchange=causeFilter.onchange=()=>{resetNavigation();load(true);};view.onchange=()=>{resetNavigation();cache=null;load();};back.onclick=goBack;technician.onchange=supplier.onchange=()=>{if(supplierDetail){supplierDetail=null;history.pop();}for(const previous of history)previous.filters.supplier=supplier.value;page=1;detailSort=null;load();};el.querySelector('.cg-cond-close').onclick=()=>el.close();el.addEventListener('close',()=>{++generation;controller?.abort();});
  return {open:q=>{const next={ano:q.ano,mes:q.mes,...(q.dias?{dias:q.dias}:{})},key=JSON.stringify([next,q.visao||'geral']);entryContext={...next};entryView=q.visao||'geral';if(key!==openingKey){openingKey=key;history=[];weeklyCache.clear();context=next;period.set(next);view.value=q.visao||'geral';supplierDetail=null;activeGroup=null;selected=null;detailSort=null;detailDirection='desc';groupFilter.value='';causeFilter.value='';technician.value='';supplier.value='';}page=1;cache=null;period.describe(context);if(!el.open)el.showModal();load();}};
 }
 return {create};
})();
