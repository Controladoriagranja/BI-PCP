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
 const hora=v=>{if(v==null)return '—';let n=Math.round(v/60);return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');};
 const num=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
 function create(api){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-stops-dialog balanca-dialog tempo-dialog';
  dialog.innerHTML='<header class="cg-stops-header"><h2>Tempo de carregamento</h2><button class="button">Fechar</button></header><div class="cg-stops-body"><div class="pcp-toolbar"><label>Unidade <select id="tempoUnidade" class="pcp-filter-select tempo-unit"><option value="">Todas</option><option value="10">Ave Nova</option><option value="111">Real Alimentos</option></select></label><label>Modal <select id="tempoModal" class="pcp-filter-select tempo-modal"><option value="">Todos</option>'+['CAF','BTK','TRK','TOC','TRE','VUC','HR'].map(m=>'<option>'+m+'</option>').join('')+'</select></label><label>Categoria <select id="tempoCategoria" class="pcp-filter-select tempo-category"><option value="">Todas</option><option>Atacado</option><option>Varejo</option></select></label><div class="tempo-view-switch"><button type="button" data-tempo-mode="dia" class="button">Diário</button><button type="button" data-tempo-mode="semana" class="button active">Semanal</button><button type="button" data-tempo-mode="mes" class="button">Mensal</button></div><button type="button" class="button tempo-clear">Limpar filtros</button></div><div class="tempo-result"></div></div>';
  document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();let generation=0,current={},viewMode='semana';
  const table=(heads,rows)=>'<div class="pcp-table-scroll"><table class="cg-table"><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  async function load(){const id=++generation,body=dialog.querySelector('.tempo-result'),modal=dialog.querySelector('.tempo-modal').value;body.textContent='Carregando tempos de carregamento…';try{const data=await api('/api/pcp/comparativo/tempo-carregamento',{...current,...(viewMode==='mes'?{inicio:String(current.fim).slice(0,4)+'-01-01'}:{}),dias:undefined,historico:viewMode==='semana',unidade:dialog.querySelector('.tempo-unit').value||'10,111',modal:modal||undefined,versao:'ponderado-20261216-6'},{silent:true});if(id!==generation)return;const heads=['Modal','Categoria'];
   const category=dialog.querySelector('.tempo-category').value;
   const categoryOf=m=>['CAF','BTK','TRK'].includes(m)?'Atacado':'Varejo';
   const chosen=ms=>ms.filter(m=>(!modal||modal.split(',').includes(m))&&(!category||category.split(',').includes(categoryOf(m))));
   const weekKey=value=>{const d=new Date(String(value).slice(0,10)+'T00:00:00Z');if(Number.isNaN(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));const year=d.getUTCFullYear(),first=new Date(Date.UTC(year,0,1));return 'SEM'+String(Math.ceil((((d-first)/86400000)+1)/7)).padStart(2,'0')+'/'+String(year).slice(-2);};
   const allLoads=data.unidades.flatMap(u=>u.cargas);
   const weighted=(loads,ms)=>{const valid=loads.filter(r=>Number(r.kg)>0&&Number.isFinite(Number(r.segundos))&&ms.includes(r.modal));const kg=valid.reduce((n,r)=>n+Number(r.kg),0);return kg?valid.reduce((n,r)=>n+Number(r.kg)*Number(r.segundos),0)/kg:null;};
   const groups={Atacado:['CAF','BTK','TRK'],Varejo:['TOC','TRE','VUC','HR'],Geral:['CAF','BTK','TRK','TOC','TRE','VUC','HR']};
   const periodKey=value=>viewMode==='semana'?weekKey(value):String(value).slice(0,viewMode==='mes'?7:10);
   const periodLabel=k=>viewMode==='semana'?k:viewMode==='mes'?k.slice(5,7)+'/'+k.slice(0,4):k.split('-').reverse().join('/');
   const periods=viewMode==='semana'?(data.unidades[0]?.semanas||[]):[...new Set(allLoads.map(r=>periodKey(r.data)))].sort().map(k=>({periodo:k}));
   heads.push(...periods.map(p=>periodLabel(p.periodo)),'Média ponderada');
   const aggregate=(loads,extra={})=>({...extra,cargas:loads,semanas:periods.map(p=>{const rows=loads.filter(r=>periodKey(r.data)===p.periodo);return {periodo:p.periodo,modais:Object.fromEntries(groups.Geral.map(m=>[m,weighted(rows,[m])])),grupos:Object.fromEntries(Object.entries(groups).map(([g,ms])=>[g,weighted(rows,ms)]))};}),media_modais:Object.fromEntries(groups.Geral.map(m=>[m,weighted(loads,[m])])),media_grupos:Object.fromEntries(Object.entries(groups).map(([g,ms])=>[g,weighted(loads,ms)])),totais:{kg:loads.reduce((n,r)=>n+Number(r.kg||0),0),tempo_total:loads.reduce((n,r)=>n+Number(r.segundos||0),0),media:weighted(loads,groups.Geral)}});
   const units=data.unidades.filter(u=>!dialog.querySelector('.tempo-unit').value||dialog.querySelector('.tempo-unit').value.split(',').includes(String(u.unidade))).map(u=>aggregate(u.cargas.filter(r=>chosen(groups.Geral).includes(r.modal)),{unidade:u.unidade}));
   const selectedUnits=dialog.querySelector('.tempo-unit').value;
   const showTotal=!selectedUnits||['10','111'].every(u=>selectedUnits.split(',').includes(u));
   const blocks=[...units,...(showTotal?[aggregate(units.flatMap(u=>u.cargas),{nome:'Total Geral'})]:[])];
   const summary=blocks.map(u=>{
    const name=u.nome||(u.unidade==='10'?'Ave Nova':'Real Alimentos');
    const row=(label,values,average,cls='',categoryLabel='—')=>'<tr class="'+cls+'"><td>'+esc(label)+'</td><td>'+esc(categoryLabel)+'</td>'+values.map(v=>'<td>'+hora(v)+'</td>').join('')+'<td>'+hora(average)+'</td></tr>';
    const modalRow=m=>row(m,u.semanas.map(p=>p.modais[m]),u.media_modais[m],'',categoryOf(m));
    const group=g=>row('Média '+g,u.semanas.map(p=>p.grupos[g]),u.media_grupos[g],'tempo-average',g);
    const header='<tr class="tempo-block-columns">'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr>';
    return '<tr class="tempo-block-title"><th colspan="'+heads.length+'">'+esc(name)+'</th></tr>'+header+chosen(groups.Geral).map(modalRow).join('')+'<tr class="tempo-channel-gap"><td colspan="'+heads.length+'"></td></tr>'+['Atacado','Varejo'].filter(g=>chosen(groups[g]).length).map(group).join('')+row('Média Geral',u.semanas.map(p=>p.grupos.Geral),u.media_grupos.Geral,'tempo-unit-general');
   }).join('');
   body.innerHTML='<p class="tempo-reference">'+(viewMode==='semana'?'Últimas 10 semanas':'Visão '+(viewMode==='dia'?'diária':'mensal'))+' · até '+data.fim.split('-').reverse().join('/')+' (D−1) · Horas e minutos · Médias ponderadas pelo peso líquido</p><div class="tempo-summary"><table class="cg-table"><colgroup><col style="width:12%"><col style="width:8%">'+heads.slice(2,-1).map(()=>'<col>').join('')+'<col style="width:9%"></colgroup><tbody>'+summary+'</tbody></table></div><div class="tempo-used">'+units.map(u=>{
    const name=u.unidade==='10'?'Ave Nova':'Real Alimentos';
    return '<details open><summary>Carregamentos utilizados · '+name+' · '+u.cargas.length+'</summary><p>Total: '+num(u.totais.kg)+' kg · Tempo total: '+hora(u.totais.tempo_total)+' · Média ponderada: '+hora(u.totais.media)+'</p>'+table(['Data','Modal','Categoria','Romaneio','Pesagem','Placa','Peso líquido (kg)','Início','Fim','Tempo'],u.cargas.map(r=>[r.data,r.modal,categoryOf(r.modal),r.romaneio,r.pesagem,r.placa,num(r.kg),r.inicio.replace(/(\d{2}:\d{2}):\d{2}/g,'$1'),r.fim.replace(/(\d{2}:\d{2}):\d{2}/g,'$1'),hora(r.segundos)]))+'</details>';
   }).join('')+'</div>' ;}catch(e){if(id===generation)body.textContent='Não foi possível consultar: '+e.message;}}
  PcpMulti.enhance(dialog);const selectAll=s=>{s.value=[...s.options].filter(o=>o.value).map(o=>o.value).join(',');};
  dialog.querySelectorAll('select').forEach(s=>s.onchange=()=>{if(!s.value)selectAll(s);load();});
  dialog.querySelectorAll('[data-tempo-mode]').forEach(b=>b.onclick=()=>{viewMode=b.dataset.tempoMode;dialog.querySelectorAll('[data-tempo-mode]').forEach(x=>x.classList.toggle('active',x===b));load();});
  dialog.querySelector('.tempo-clear').onclick=()=>{dialog.querySelectorAll('select').forEach(selectAll);load();};dialog.addEventListener('click',e=>{const host=e.target.closest('.pcp-select-multi');if(!host)return;dialog.querySelectorAll('.pcp-select-multi').forEach(other=>{if(other!==host){other.classList.remove('open');other.querySelector('button')?.setAttribute('aria-expanded','false');}});},true);
  async function open(filters){current=filters;dialog.querySelector('.tempo-unit').value=filters.unidade==='10,111'?'':filters.unidade||'';dialog.querySelectorAll('select').forEach(s=>{if(s.matches('.tempo-unit')&&s.value)return;selectAll(s);});viewMode=filters.visao||'semana';dialog.querySelectorAll('[data-tempo-mode]').forEach(b=>b.classList.toggle('active',b.dataset.tempoMode===viewMode));if(!dialog.open)dialog.showModal();await load();}
  return {open};
 }
 return {create};
})();
