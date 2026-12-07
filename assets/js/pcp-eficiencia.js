"use strict";
window.PcpEficiencia=(()=>{
 const esc=ApiScreen.escape,number=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:0}),percent=v=>v==null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
 const date=v=>v?v.slice(8)+'/'+v.slice(5,7)+'/'+v.slice(2,4):'—';
 function duration(v){if(v==null)return '—';const seconds=Math.round(v*3600);return [Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(x=>String(x).padStart(2,'0')).join(':');}
 function componentSummary(days,uid){
  const selected=[...new Map(days.filter(row=>uid==='total'?['10','111'].includes(row.unidade):row.unidade===uid).map(row=>[row.unidade+'|'+row.data,row])).values()];
  const valid=selected.filter(row=>Number.isFinite(row.capacidade_nominal_aves)&&row.capacidade_nominal_aves>0&&Number.isFinite(row.aves_abatidas_liquidas)&&row.aves_abatidas_liquidas>=0);
  const speeds=selected.filter(row=>row.cabecas>0&&row.tempo_real_horas>0),sum=(rows,key)=>rows.reduce((n,row)=>n+Number(row[key]),0);
  const capacity=sum(valid,'capacidade_nominal_aves'),birds=sum(valid,'aves_abatidas_liquidas'),hours=sum(speeds,'tempo_real_horas');
  return {unidade:uid,eficiencia:capacity?birds/capacity:null,capacidade_nominal_aves:capacity||null,aves_abatidas_liquidas:valid.length?birds:null,
   velocidade_linha:hours?sum(speeds,'cabecas')/hours:null,dias_com_abate:selected.length,dias_validos_eficiencia:valid.length,
   tempo_ideal_horas:valid.length?sum(valid,'tempo_ideal_horas'):null,tempo_real_horas:valid.length?sum(valid,'tempo_real_horas'):null,
   cabecas_velocidade:speeds.length?sum(speeds,'cabecas'):null,horas_velocidade:hours||null};
 }
 function monthlySummary(days){
  return [...new Set(days.map(row=>row.data.slice(0,7)))].sort().map(month=>({chave:month,ano:Number(month.slice(0,4)),meta:.95,
   valores:[...new Set(days.map(row=>row.unidade))].map(uid=>componentSummary(days.filter(row=>row.data.startsWith(month)),uid))}));
 }
 // Mantém recortes não contíguos do calendário sem incluir dias extras no resumo.
 function filterCalendarDates(data,dates){
  const selected=new Set(dates),days=data.dias.filter(row=>selected.has(row.data));
  const weeks=data.resumo_semanal.filter(week=>days.some(row=>row.chave_semana===week.chave)).map(week=>({...week,
   valores:week.valores.map(item=>({...item,...componentSummary(days.filter(row=>row.chave_semana===week.chave),item.unidade)}))}));
  return {...data,dias:days,resumo_semanal:weeks,semanas:data.semanas.filter(week=>weeks.some(item=>item.chave===week.chave))};
 }
 function efficiencyAlerts(days,units=''){
  const selected=String(units||'').split(',').filter(Boolean),rows=new Map();
  for(const row of days||[]){
   if(!row.data||!['10','111'].includes(row.unidade)||(selected.length&&!selected.includes(row.unidade)))continue;
   rows.set(row.unidade+'|'+row.data,row);
  }
  return [...rows.values()].filter(row=>Number.isFinite(row.eficiencia)&&(row.eficiencia>1||row.eficiencia<.5)).sort((a,b)=>b.data.localeCompare(a.data)||a.unidade.localeCompare(b.unidade));
 }
 function mount(){
  const mobile=PcpMobileScroll.active();
  const filter=document.querySelector('.filter-card'),content=document.getElementById('pcpConteudo'),status=document.getElementById('estadoConsulta'),error=document.getElementById('mensagemErro');
  filter.className='card pcp-comparativo-filtros';content.className='pcp-report-panels';status.textContent='';
  filter.innerHTML='<div class="pcp-comparativo-filter-head"><h2>Filtros</h2><div><button type="button" class="button" id="efAtualizar">Atualizar</button><button type="button" class="button" id="efLimpar">Limpar filtros</button></div></div><div class="pcp-comparativo-filter-grid"><label>Data inicial<input type="date" id="efInicio"></label><label>Data final<input type="date" id="efFim"></label><div class="ef-filter-field"><span>Semana · seleção múltipla</span><div class="checkbox-multiselect" id="efSemana"></div></div><label>Unidade<select id="efUnidade"><option value="">Ave Nova e Real Alimentos</option><option value="10">Ave Nova</option><option value="111">Real Alimentos</option></select></label></div>';
  content.innerHTML='<article class="card pcp-report-panel ef-panel"><header><h2>Eficiência de abate por dia</h2><div hidden class="pcp-measure-details"><div><p>Dados reais do diário da indústria e da pesagem. O ticket e o horário são da última tara válida do dia de abate; segundos são ignorados no tempo disponível.</p><p>Eficiência (%) = Aves abatidas ÷ Capacidade de abate × 100. Aves líquidas = Cabeças − Mortos Transporte (Cab). Início às 06:00 e encerramento pela última tara válida do dia, usando horas e minutos, sem segundos. Ave Nova: almoço de 72 minutos e pausa térmica de 60 minutos, conforme EficiênciaAbate.xlsx. Real: intervalo de 70 minutos, sem pausa térmica.</p><p>Capacidade de abate = tempo disponível em horas × velocidade nominal. Ave Nova: 10.800 aves/h fixas em todo o período, conforme EficiênciaAbate.xlsx!C7, sem divisão em blocos ou limite de 61.000 aves. Real: velocidade nominal fixa de 9.500 aves/h. Tempo ideal = aves líquidas ÷ velocidade nominal. Não há identificação de turno dos caminhões neste cálculo diário.</p><div id="efRegrasAplicadas"></div></div></div></header><div class="ef-table-scroll" id="efDiario"><table class="ef-table"><thead></thead><tbody></tbody></table></div></article><article class="card pcp-report-panel ef-panel"><header class="ef-summary-header"><h2 id="efResumoTitulo">Resumo semanal</h2><div class="ef-period-toggle" role="group" aria-label="Agrupar resumo"><button type="button" data-ef-period="semana" class="active" aria-pressed="true">Semana</button><button type="button" data-ef-period="mes" aria-pressed="false">Mês</button></div><div hidden class="pcp-measure-details"><div><p>Eficiência = soma das aves abatidas líquidas ÷ soma das capacidades de abate dos mesmos dias válidos. Não se faz média dos percentuais. Velocidade da linha = cabeças acumuladas ÷ horas acumuladas. Meta: 95%.</p></div></div></header><div class="ef-table-scroll" id="efResumo"><table class="ef-table ef-summary"><thead></thead><tbody></tbody></table></div></article>';
  content.insertAdjacentHTML('afterbegin','<div class="ef-top-panels" id="efTopPanels"><details class="card ef-outlier-alert" id="efOutlierAlert" hidden><summary></summary><p class="ef-outlier-hint">Dias com eficiência acima de 100% ou abaixo de 50%, somente no período e nos filtros exibidos.</p><ul></ul></details><details class="card ef-parameters" aria-labelledby="efParametersTitle"><summary id="efParametersTitle">Parâmetros</summary><div id="efParametersContent"></div></details></div>');
  const outlierAlert=document.getElementById('efOutlierAlert');
  function renderParameters(data={}){
   const rule=data.regra_eficiencia||{},daily=data.dias||[],an=daily.find(row=>row.unidade==='10')?.regra_aplicada||{},ra=daily.find(row=>row.unidade==='111')?.regra_aplicada||{};
   const value=(fallback,...items)=>items.find(item=>Number.isFinite(item))??fallback;
   const anTotal=value(132,rule.pausas_an_minutos,an.pausas_minutos),anThermal=value(60,an.pausa_termica_minutos),raInterval=value(70,rule.intervalo_ra_minutos,ra.intervalo_minutos,ra.pausas_minutos),raThermal=value(0,rule.pausa_termica_ra_minutos,ra.pausa_termica_minutos);
   const rows=[['Ave Nova',an.inicio_abate||data.regras?.inicio_abate||'06:00',value(10800,rule.velocidade_an_aves_hora,an.velocidade_nominal_aves_hora),value(anTotal-anThermal,an.almoco_minutos),anThermal,anTotal],['Real Alimentos',ra.inicio_abate||data.regras?.inicio_abate||'06:00',value(9500,rule.velocidade_ra_aves_hora,ra.velocidade_nominal_aves_hora),raInterval,raThermal,raInterval+raThermal]];
   const minutes=value=>value.toLocaleString('pt-BR')+' min';
   document.getElementById('efParametersContent').innerHTML='<table class="ef-parameters-table"><colgroup><col><col><col><col><col><col></colgroup><thead><tr><th scope="col">Empresa</th><th scope="col">Início</th><th scope="col">Velocidade<br>(aves/h)</th><th scope="col">Almoço /<br>intervalo</th><th scope="col">Pausa<br>térmica</th><th scope="col">Desconto<br>total</th></tr></thead><tbody>'+rows.map(([company,start,speed,interval,thermal,total])=>'<tr><th scope="row">'+esc(company)+'</th><td>'+esc(start)+'</td><td>'+esc(speed.toLocaleString('pt-BR'))+'</td><td>'+esc(minutes(interval))+'</td><td>'+esc(thermal?minutes(thermal):'Não tem')+'</td><td><strong>'+esc(minutes(total))+'</strong></td></tr>').join('')+'</tbody></table><p class="ef-parameters-note">Encerramento: última tara válida. Segundos ignorados. Os '+esc(minutes(anTotal))+' da Ave Nova também valem no sábado.</p><p class="ef-parameters-note">Aves abatidas descontam mortos no transporte. Meta de eficiência: 95%.</p>';
  }
  renderParameters();
  function renderAlerts(data){
   const cases=efficiencyAlerts(data.dias,fields.unidade.value);
   outlierAlert.hidden=!cases.length;
   if(!cases.length){outlierAlert.open=false;outlierAlert.querySelector('ul').replaceChildren();return;}
   outlierAlert.querySelector('summary').textContent='Eficiência fora da faixa · '+cases.length+' '+(cases.length===1?'caso':'casos')+' — clique para consultar';
   outlierAlert.querySelector('ul').innerHTML=cases.map(row=>'<li><strong>'+esc(date(row.data))+' — '+esc(row.unidade==='10'?'Ave Nova':'Real Alimentos')+'</strong> · <strong>'+esc((row.eficiencia*100).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:6})+'%')+'</strong> · '+(row.eficiencia>1?'acima de 100%':'abaixo de 50%')+'<br><span>Aves abatidas: '+esc(number(row.aves_abatidas_liquidas))+' · Capacidade de abate: '+esc(number(row.capacidade_nominal_aves))+' aves</span></li>').join('');
  }
  const fields={inicio:document.getElementById('efInicio'),fim:document.getElementById('efFim'),unidade:document.getElementById('efUnidade')},weekField={id:'efSemana',apiKey:'semanas',multi:true,search:true};
  let followLatest=true,generation=0,controller=null,loading=false,lastConfirmed=null,summaryPeriod="semana",lastData=null;
  const incoming=new URLSearchParams(location.search),calendarContext=incoming.get('origem')==='produtividade';
  let calendarFocusPending=calendarContext;
  if(/^\d{4}-\d{2}-\d{2}$/.test(incoming.get('data_inicio')||'')&&/^\d{4}-\d{2}-\d{2}$/.test(incoming.get('data_fim')||'')){fields.inicio.value=incoming.get('data_inicio');fields.fim.value=incoming.get('data_fim');followLatest=false;}
  if(['10','111'].includes(incoming.get('unidade')))fields.unidade.value=incoming.get('unidade');
  if(incoming.get('resumo')==='mes'){summaryPeriod='mes';document.querySelectorAll('[data-ef-period]').forEach(button=>{const active=button.dataset.efPeriod==='mes';button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});}
  let calendarDates=(incoming.get('datas')||'').split(',').filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date));

  const multi=new FilterController({fields:[weekField],includeDependentRefresh:false,onChange:()=>{calendarDates=[];load();}});multi.register();
  function groups(values,label,key){let result='',current=null,count=0;for(const item of values){const next=key(item);if(current!==null&&next!==current){result+='<th scope="colgroup" colspan="'+count+'">'+esc(label(current))+'</th>';count=0;}current=next;count++;}if(current!==null)result+='<th scope="colgroup" colspan="'+count+'">'+esc(label(current))+'</th>';return result;}
  document.querySelectorAll('[data-ef-period]').forEach(button=>button.onclick=()=>{summaryPeriod=button.dataset.efPeriod;document.querySelectorAll('[data-ef-period]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});if(lastData)render(lastData);});
  function render(data){
   renderAlerts(data);renderParameters(data);
   lastData=data;document.getElementById('efResumoTitulo').textContent=summaryPeriod==='mes'?'Resumo mensal':'Resumo semanal';
   fields.inicio.value=data.periodo.inicio||'';fields.fim.value=data.periodo.fim||'';for(const f of [fields.inicio,fields.fim]){f.min=data.periodo_disponivel.inicio||'';f.max=data.periodo_disponivel.fim||'';}
   multi.renderMultiOptions(weekField,data.semanas.map(w=>({value:w.chave,label:esc(w.rotulo||(summaryPeriod==='mes'?w.chave.slice(5,7)+'/'+w.ano:w.ano+' · Semana '+w.semana))})));
   document.getElementById('efRegrasAplicadas').innerHTML='<p>Regra aplicada por dia (revisão '+esc(data.revisao_formulas||'não informada')+'):</p><ul>'+data.dias.map(row=>{const r=row.regra_aplicada;if(!r)return '';const origin=r.origem_excecao;const refs=origin?[origin.celula_calendario,origin.celula_ajuste,origin.formula_ideal,origin.linha_intervalo?'linha '+origin.linha_intervalo+', coluna '+origin.coluna_origem:null].filter(Boolean).join('; '):'';return '<li>'+esc(date(row.data)+' · '+row.empresa+' · '+(r.tipo_dia==='sabado'?'regra de sábado':r.tipo_dia==='dia_util'?'dia útil':'domingo')+' · pausas: '+r.pausas_minutos+' min · ajuste no tempo ideal: '+duration(r.ajuste_ideal_horas)+(r.origem_velocidade?' · velocidade: '+r.origem_velocidade:'')+(r.origem_pausas?' · origem das pausas: '+r.origem_pausas:'')+(origin?' · exceção: '+origin.origem+' ('+refs+')':' · parâmetros padrão'))+'</li>';}).join('')+'</ul>';
   const dates=[...new Set(data.dias.map(row=>row.data))].sort(),lookup=new Map(data.dias.map(row=>[row.unidade+'|'+row.data,row])),units=[{uid:'10',name:'Ave Nova'},{uid:'111',name:'Real Alimentos'}].filter(u=>PcpMulti.includes(fields.unidade.value,u.uid));
   if(calendarContext&&units.length===2){
    units.push({uid:'total',name:'Real Alimentos + Ave Nova'});
    for(const d of dates){
     const rows=[...new Map(data.dias.filter(row=>row.data===d).map(row=>[row.unidade,row])).values()];
     const sum=key=>rows.every(row=>Number.isFinite(row[key]))?rows.reduce((n,row)=>n+row[key],0):null;
     lookup.set('total|'+d,{...componentSummary(rows,'total'),data:d,cabecas:sum('cabecas'),mortos_transporte_cab:sum('mortos_transporte_cab')});
    }
   }
   document.querySelector('.ef-mobile-units')?.remove();if(mobile)document.querySelector('.ef-panel>header').insertAdjacentHTML('beforeend','<p class="ef-mobile-units">AN · Ave Nova &nbsp; / &nbsp; RA · Real Alimentos</p>');
   const records=[['Ticket','ticket',v=>v||'—'],['Data tara','data_tara',date],['Horário tara','horario_tara',v=>v?v.slice(0,5):'—'],['Tempo disponível de abate','tempo_real_horas',duration],['Cabeças','cabecas',number],['Mortos no transporte (cab)','mortos_transporte_cab',number],['Aves abatidas','aves_abatidas_liquidas',number],['Tempo ideal de referência','tempo_ideal_horas',duration],['Capacidade de abate (aves)','capacidade_nominal_aves',number],['Eficiência de abate','eficiencia',percent]];
   const daily=document.getElementById('efDiario'),left=daily.scrollLeft;
   daily.querySelector('thead').innerHTML='<tr><th rowspan="4" class="ef-sticky-label">Indicador</th><th rowspan="4" class="ef-sticky-unit">Unidade</th>'+groups(dates,v=>v.slice(5)+'/'+v.slice(0,4),v=>v.slice(0,7))+'</tr><tr>'+groups(dates,v=>v.slice(0,4)+' · Semana '+Number(v.slice(5)),v=>data.dias.find(row=>row.data===v).chave_semana)+'</tr><tr>'+dates.map(d=>'<th>'+esc(new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',timeZone:'UTC'}))+'</th>').join('')+'</tr><tr>'+dates.map(d=>'<th>'+esc(date(d))+'</th>').join('')+'</tr>';
   if(mobile)daily.querySelector('thead').innerHTML='<tr><th class="ef-sticky-label">Indicador</th><th class="ef-sticky-unit">Unidade</th>'+dates.map(d=>'<th class="ef-mobile-date">'+esc(date(d))+'<small>'+esc(new Date(d+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'short',timeZone:'UTC'}))+' · S'+Number(data.dias.find(row=>row.data===d).chave_semana.slice(5))+'</small></th>').join('')+'</tr>';
   daily.querySelector('tbody').innerHTML=units.map((u,index)=>(u.uid==='total'?records.filter(([,key])=>['aves_abatidas_liquidas','capacidade_nominal_aves','eficiencia'].includes(key)):records).map(([title,key,format])=>'<tr data-ef-unit="'+u.uid+'" data-ef-metric="'+key+'" class="'+(key==='eficiencia'?'ef-result ':'')+(u.uid==='total'?'ef-unit-total':index?'ef-unit-ra':'ef-unit-an')+'"><th scope="row" class="ef-sticky-label">'+esc(title)+'</th><th class="ef-sticky-unit">'+esc(mobile?(u.uid==='10'?'AN':u.uid==='111'?'RA':'AN + RA'):u.name)+'</th>'+dates.map(d=>{const row=lookup.get(u.uid+'|'+d);return '<td title="'+esc(row?.situacao==='sem_pesagem_valida'?'Sem pesagem válida para calcular o tempo':row?.situacao==='tempo_invalido'?'Horário insuficiente para calcular o tempo':row?.situacao==='sem_mortos_ou_tempo_ideal'?'Dados incompletos para o tempo ideal':'')+'">'+esc(format(row?.[key]))+'</td>';}).join('')+'</tr>').join('')).join('');daily.scrollLeft=left;
   const weekly=document.getElementById('efResumo'),weekLeft=weekly.scrollLeft,columns=(summaryPeriod==='mes'?monthlySummary(data.dias):data.resumo_semanal).map(column=>calendarContext?{...column,valores:units.map(unit=>componentSummary(data.dias.filter(row=>summaryPeriod==='mes'?row.data.startsWith(column.chave):row.chave_semana===column.chave),unit.uid))}:column);
   if(calendarContext)columns.push({chave:'periodo',rotulo:'Total do período',meta:.95,valores:units.map(unit=>componentSummary(data.dias,unit.uid))});
   weekly.querySelector('thead').innerHTML='<tr><th class="ef-sticky-label">Indicador</th>'+columns.map(w=>'<th>'+esc(w.rotulo||(summaryPeriod==='mes'?w.chave.slice(5,7)+'/'+w.ano:w.ano+' · Semana '+w.semana))+'</th>').join('')+'</tr>';
   const row=(title,values,uid='',metric='')=>'<tr'+(uid?' data-ef-unit="'+uid+'" data-ef-metric="'+metric+'"':'')+'><th scope="row" class="ef-sticky-label">'+esc(title)+'</th>'+values.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>';
   weekly.querySelector('tbody').innerHTML=units.map(u=>row('Eficiência de abate · '+u.name,columns.map(w=>percent(w.valores.find(v=>v.unidade===u.uid)?.eficiencia)),u.uid,'eficiencia')).join('')+row('Meta de eficiência',columns.map(w=>percent(w.meta)))+units.map(u=>row('Velocidade da linha · '+u.name+' (aves/h)',columns.map(w=>number(w.valores.find(v=>v.unidade===u.uid)?.velocidade_linha)))).join('');weekly.scrollLeft=weekLeft;
   if(mobile){
    weekly.querySelector('thead').innerHTML='<tr><th class="ef-sticky-label">Indicador</th><th class="ef-sticky-unit">Unidade</th>'+columns.map(w=>'<th>'+esc(w.rotulo||(summaryPeriod==='mes'?w.chave.slice(5,7)+'/'+w.ano:'Sem. '+w.semana))+(w.rotulo?'':'<small>'+w.ano+'</small>')+'</th>').join('')+'</tr>';
    const compactRow=(label,uid,values,code='',metric='')=>'<tr'+(code?' data-ef-unit="'+code+'" data-ef-metric="'+metric+'"':'')+'><th class="ef-sticky-label">'+esc(label)+'</th><th class="ef-sticky-unit">'+uid+'</th>'+values.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>';
    weekly.querySelector('tbody').innerHTML=units.map(u=>compactRow('Eficiência de abate',u.uid==='10'?'AN':u.uid==='111'?'RA':'AN + RA',columns.map(w=>percent(w.valores.find(v=>v.unidade===u.uid)?.eficiencia)),u.uid,'eficiencia')).join('')+compactRow('Meta de eficiência','AN/RA',columns.map(w=>percent(w.meta)))+units.map(u=>compactRow('Velocidade (aves/h)',u.uid==='10'?'AN':u.uid==='111'?'RA':'AN + RA',columns.map(w=>number(w.valores.find(v=>v.unidade===u.uid)?.velocidade_linha)))).join('');
    for(const box of [daily,weekly]){const cells=box.querySelector('tbody tr')?.cells;if(cells?.length>2){const fixed=cells[0].getBoundingClientRect().width+cells[1].getBoundingClientRect().width,available=box.clientWidth-fixed,width=available/Math.max(1,Math.floor(available/60));box.style.setProperty('--ef-data-width',width+'px');PcpMobileScroll.table(box,{latest:true,snap:width});}}
   }
   for(const box of [daily,weekly]){box.querySelector('.ef-empty')?.remove();if(!data.dias.length)box.insertAdjacentHTML('beforeend','<p class="ef-empty">Nenhum registro para os filtros selecionados.</p>');}
   if(calendarFocusPending&&data.dias.length){
    const uid=fields.unidade.value||'total',singleDay=fields.inicio.value===fields.fim.value;
    const target=(singleDay?daily:weekly).querySelector('tr[data-ef-unit="'+uid+'"][data-ef-metric="eficiencia"] '+(singleDay?'td':'td:last-child'));
    if(target){calendarFocusPending=false;target.setAttribute('data-ef-calendar-target','');target.tabIndex=-1;requestAnimationFrame(()=>{target.focus({preventScroll:true});target.scrollIntoView({block:'center',inline:'nearest'});});}
   }
  }
  async function load(){if(window.PortalFilterUI?.defer(()=>load(),2))return;
   const id=++generation;controller?.abort();controller=new AbortController();loading=true;error.classList.add('hidden');const params={};if(!followLatest){params.inicio=fields.inicio.value;params.fim=fields.fim.value;}if(fields.unidade.value)params.unidade=fields.unidade.value;const weeks=multi.values().semanas;if(weeks?.length)params.semanas=weeks.join(',');
   try{let data=await apiGet('/api/pcp/comparativo/eficiencia-abate',params,{signal:controller.signal,silent:true});if(id!==generation||window.PortalFilterUI?.isEditing)return;if(data.ok!==true||data.contrato!=='eficiencia-abate-v1'||!Array.isArray(data.dias)||!Array.isArray(data.resumo_semanal))throw Error('Resposta incompatível com a eficiência de abate.');if(data.revisao_formulas!=='eficiencia-capacidade-v3')throw Error('A API ainda utiliza a fórmula anterior. Instale a atualização de eficiência no backend antes de publicar esta tela.');if(calendarDates.length)data=filterCalendarDates(data,calendarDates);render(data);window.PcpReportHeader?.update(data.ultima_atualizacao);const incomplete=data.dias.filter(row=>row.eficiencia==null).length;lastConfirmed='Dados reais · '+data.resumo_semanal.length+' semana(s) · somente dias com abate · até D−1'+(incomplete?' · '+incomplete+' registro(s) sem dados suficientes para calcular a eficiência':'');status.textContent=lastConfirmed;}
   catch(e){if(id!==generation||e.name==='AbortError')return;if(e.status===401||e.status===403){content.querySelectorAll('thead,tbody').forEach(el=>el.replaceChildren());outlierAlert.hidden=true;outlierAlert.open=false;outlierAlert.querySelector('ul').replaceChildren();lastConfirmed=null;}error.textContent=e.message+(lastConfirmed?' A matriz mantém a última consulta confirmada; os novos filtros ainda não foram aplicados.':'');error.classList.remove('hidden');status.textContent=lastConfirmed||'Consulta não concluída.';}
   finally{if(id===generation)loading=false;}
  }
  function resetWeeks(){multi.getState(weekField).selected.clear();multi.renderMultiOptions(weekField,multi.getState(weekField).options,[]);}
  fields.inicio.onchange=fields.fim.onchange=()=>{calendarDates=[];followLatest=false;resetWeeks();load();};fields.unidade.onchange=()=>{calendarDates=[];load();};document.getElementById('efAtualizar').onclick=load;document.getElementById('efLimpar').onclick=()=>{document.querySelector('.ef-parameters').open=false;outlierAlert.open=false;calendarDates=[];followLatest=true;resetWeeks();fields.unidade.value='';load();};setInterval(()=>{if(!document.hidden&&!loading)load();},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!loading)load();});window.PortalFilterUI?.mount(filter);window.PortalFilterUI?.setApplyTask(()=>load());PcpMulti.enhance(filter);load();
 }
 return {mount};
})();
