"use strict";
window.PcpCirurgico=(()=>{
 // Use the previous calendar day in Sao Paulo, including month/year rollovers.
 function referencePeriod(now=new Date()){
  const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now);
  const value=type=>Number(parts.find(p=>p.type===type).value);
  const day=new Date(Date.UTC(value('year'),value('month')-1,value('day')-1));
  return {year:day.getUTCFullYear(),month:day.getUTCMonth()+1};
 }

 const esc=ApiScreen.escape,pct=v=>v==null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
 const indicatorValue=(v,r)=>r?.unidade==='kg'?(v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' kg'):r?.unidade==='duracao'?(v==null?'—':[Math.floor(Math.round(v/60)/60),Math.round(v/60)%60].map(n=>String(n).padStart(2,'0')).join(':')):r?.unidade==='min'?(v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2})+' min'):pct(v);
 const stopReference=(r,blocks,keys)=>{if(r.ordem===19){const metas=[...new Set(blocks.map(b=>b.meta_devolucao_industrial??(b.data?r.meta:null)).filter(v=>v!=null))];return metas.length>1?'Conforme mês':metas.length?esc(indicatorValue(metas[0],r)):'—';}if(r.unidade!=='min')return r.meta==null?'A definir':esc(indicatorValue(r.meta,r));const metas=blocks.map(b=>b.metas_paradas||r.metas_por_coluna||{}),values=[...new Set(metas.map(m=>m['1']??m['111']??30))];return values.length>1?'Conforme mês':esc(Number(values[0]).toLocaleString('pt-BR')+' min');};
 const indicatorBand=(value,target,indicator)=>{
  if(value==null||target==null||!Number.isFinite(Number(value))||!Number.isFinite(Number(target))||Number(target)<=0)return '';
  const lower=indicator.sentido==='menor'||indicator.ordem===11||indicator.ordem===15;
  const adverse=(lower?Number(value)-Number(target):Number(target)-Number(value))/Number(target)*100;
  return adverse<=1e-9?'cg-good':adverse<=1+1e-9?'cg-warning':adverse<3-1e-9?'cg-orange':'cg-bad';
 };
 const cols={'1':'1º turno - AN','2':'2º turno - AN','10':'Ave Nova - AN','111':'Real Alimentos'};
 const headCompanies={'10':'Ave Nova','111':'Real Alimentos'};
 const headCompanyLabels={'10':'A.N.','111':'R.A.','both':'A.N. + R.A.'};
 const combinedCompanyLabel='Real Alimentos + Ave Nova';
 const productivityUnitOptions=[
  ['10','Ave Nova',['10'],null],['1','1° Turno - AN',['10'],'1'],['2','2° Turno - AN',['10'],'2'],
  ['111','Real Alimentos',['111'],null]
 ];
 function productivitySelection(units){
  const selected=new Set(PcpMulti.values(units).flatMap(value=>value==='both'?['10','111']:[value]));
  if(selected.has('10')||(selected.has('1')&&selected.has('2'))){selected.add('10');selected.delete('1');selected.delete('2');}
  if(selected.has('111')&&!selected.has('10')){selected.delete('1');selected.delete('2');}
  return productivityUnitOptions.map(option=>option[0]).filter(value=>selected.has(value));
 }
 function headCompany(value){
  const text=String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  if(/^(?:0*10|an)$/.test(text)||/\bave ?nova\b/.test(text))return '10';
  if(/^(?:0*111|ra|real)$/.test(text)||/\breal alimentos\b/.test(text))return '111';
  return null;
 }
 function selectedHeadCompanies(units){
  const selected=productivitySelection(units);
  const option=selected.length===1&&productivityUnitOptions.find(option=>option[0]===selected[0]);
  if(option)return option[2];
  return ['10','111'].filter(code=>!selected.length||selected.includes(code)||(code==='10'&&selected.some(v=>v==='1'||v==='2')));
 }
 function selectedHeadTurns(units,company){
  const selected=productivitySelection(units),option=selected.length===1&&productivityUnitOptions.find(option=>option[0]===selected[0]);
  if(option)return option[3]?[option[3]]:company==='10'?['1','2']:null;
  return company==='10'?(!selected.length||selected.includes('10')?['1','2']:selected.filter(v=>v==='1'||v==='2')):null;
 }
 function productivityTurnNotice(units,rows=[],weights=[]){
  if(!selectedHeadCompanies(units).includes('111')||!selectedHeadTurns(units,'111'))return '';
  const available=[...rows,...weights].some(row=>row.empresa_codigo==='111');
  return (available?'':'Real Alimentos: sem registros identificados para este turno; o consolidado não substitui os turnos. ')+
   'Real Alimentos: a fonte de metas disponível não separa turnos; Meta e Diferença ficam sem referência nesta seleção.';
 }
 function productionMonth(year,month,fullWeek=false){
  const offset=new Date(Date.UTC(year,month-1,1)).getUTCDay(),count=new Date(Date.UTC(year,month,0)).getUTCDate();
  const dates=Array.from({length:Math.ceil((offset+count)/7)*7},(_,index)=>{
   const day=index-offset+1;
   return !fullWeek&&(day<1||day>count)?null:new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10);
  });
  const visible=dates.filter(Boolean);
  return {dates,inicio:visible[0],fim:visible[visible.length-1]};
 }
 // Fonte bruta já publicada. Nenhum indicador ou peso de Rendimento participa desta seleção.
 const productivityHeads=(()=>{
  // Reutiliza apenas o catálogo por 60 s; os registros são sempre consultados novamente.
  const catalogs=new WeakMap(),resolvedCatalogs=new WeakMap();
  // Compartilha somente requisições idênticas na mesma carga.
  const pageRequests=new WeakMap();
  function sharedPage(get,endpoint,params,signal){
   let clients=pageRequests.get(get);
   if(!clients){clients=new WeakMap();pageRequests.set(get,clients);}
   let requests=clients.get(signal);
   if(!requests){requests=new Map();clients.set(signal,requests);}
   const key=endpoint+'?'+Object.keys(params).sort().map(name=>name+'='+String(params[name])).join('&');
   if(!requests.has(key)){
    const pending=get(endpoint,params,{silent:true,signal});
    requests.set(key,pending);
    Promise.resolve(pending).catch(()=>requests.delete(key));
   }
   return requests.get(key);
  }
  function catalogFor(get,signal){
   const cached=resolvedCatalogs.get(get);
   if(cached&&cached.expires>Date.now())return Promise.resolve(cached.value);
   let requests=catalogs.get(get);
   if(!requests){requests=new WeakMap();catalogs.set(get,requests);}
   let pending=requests.get(signal);
   if(!pending){
    pending=Promise.resolve().then(()=>get(APP_CONFIG.endpoints.modelo,{}, {silent:true,signal})).then(value=>{
     if(value?.ok&&Array.isArray(value.tabelas)&&!signal.aborted)resolvedCatalogs.set(get,{value,expires:Date.now()+60000});
     return value;
    });
    requests.set(signal,pending);
    pending.catch(()=>{if(requests.get(signal)===pending)requests.delete(signal);});
   }
   return pending;
  }
  function schema(catalog,table){
   const entry=catalog.tabelas?.find(t=>t.tabela===table);
   if(!entry)throw Error('Fonte de Cabeças não disponível no catálogo PCP.');
   const columns=Array.isArray(entry.colunas)?entry.colunas.map(c=>typeof c==='string'?c:c.nome):Object.keys(entry.colunas||{});
   const original=name=>{
    const matches=(entry.mapeamento||[]).filter(m=>String(m.nome_original).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===name);
    const column=matches.length===1?matches[0].coluna:name;
    if(matches.length>1||!columns.includes(column))throw Error('Colunas de Cabeças não confirmadas pelo catálogo PCP.');
    return column;
   };
   const description=original('descricao'),quantity=original('quantidade');
   if(!columns.includes('data_referencia')||!columns.includes('empresa_codigo'))throw Error('Data ou empresa não confirmada no catálogo PCP.');
   if(table==='diario_industria_turnos'&&!columns.includes('turno_codigo'))throw Error('Turno não confirmado no catálogo PCP.');
   const hasSection=columns.includes('secao')||(entry.mapeamento||[]).some(m=>String(m.nome_original).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()==='secao');
   const section=table==='diario_industria_turnos'||hasSection?original('secao'):null;
   return {description,quantity,section,turn:columns.includes('turno_codigo')?'turno_codigo':null,date:'data_referencia',company:'empresa_codigo',name:columns.includes('empresa')?'empresa':null};
  }
  function civilDate(value){
   const match=/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(String(value??''));
   if(!match)return null;
   const parsed=new Date(match[1]+'T00:00:00Z');
   return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===match[1]?match[1]:null;
  }
  function quantity(value){
   if(typeof value==='number')return Number.isFinite(value)?value:null;
   if(typeof value!=='string'||!/^[-+]?\d+(?:\.\d+)?$/.test(value.trim()))return null;
   const number=Number(value);return Number.isFinite(number)?number:null;
  }
  function collect(target,priorities,rows,columns,params){
   for(const row of rows){
    if(row[columns.description]!==params.metricDescription)continue;
    // Empresa é o nome original do relatório; empresa_codigo é metadado da importação.
    const company=headCompany(columns.name&&row[columns.name])||headCompany(row[columns.company]);
    const date=civilDate(row[columns.date]),value=quantity(row[columns.quantity]);
    if(!date||!company||value===null||date<params.inicio||date>params.fim)continue;
    if(params.empresas&&!params.empresas.includes(company))continue;
    if(params.turno&&String(row.turno_codigo)!==params.turno)continue;
    const key=company+'|'+date,previous=target.get(key),name=headCompanies[company],field=params.weight?'peso_vivo':'quantidade_cabecas';
    const section=columns.section?row[columns.section]:null;
    const priority=params.weight?0:section==='Abate - Total'?0:section==='Recepção de Aves Vivas'?1:2;
    if(!params.weight&&priority===2)continue;
    const selectionKey=key+(params.somarTurno?'|'+params.turno:''),previousPriority=priorities.get(selectionKey)??Infinity;
    if(priority>previousPriority)continue;
    if(params.somarTurno){
     const turnos={...(previous?.turnos||{})};
     // Cabeças: Abate primeiro, depois Recepção; MAX dentro da seção escolhida.
     // Peso mantém MAX sem prioridade. Nunca somar seções do mesmo turno.
     turnos[params.turno]=priority<previousPriority?value:Math.max(turnos[params.turno]??-Infinity,value);
     const total=Object.values(turnos).reduce((sum,number)=>sum+number,0);
     target.set(key,{data:date,empresa_codigo:company,empresa:name,[field]:total,turnos});
    }else if(!previous||priority<previousPriority||value>previous[field]||(value===previous[field]&&name<previous.empresa)){
     // A prioridade também vale no diário comum, sem somar seções.
     target.set(key,{data:date,empresa_codigo:company,empresa:name,[field]:value});
    }
    priorities.set(selectionKey,priority);
   }
  }
  function scopes(units,catalog,totalSource){
   const companies=selectedHeadCompanies(units),anTurns=selectedHeadTurns(units,'10'),raTurns=selectedHeadTurns(units,'111');
   const result=[];
   const aveNova=companies.includes('10'),real=companies.includes('111')&&!raTurns;
   const commonAveNova=aveNova&&totalSource==='diario'&&anTurns.length===2;
   if(aveNova&&!commonAveNova){
    schema(catalog,'diario_industria_turnos');
    for(const turno of anTurns)result.push({table:'diario_industria_turnos',empresas:['10'],turno,somarTurno:totalSource!=='diario'});
   }
   if(companies.includes('111')&&raTurns){
    for(const table of ['diario_industria_turnos','diario_industria','dados_gerais']){
     if(!catalog.tabelas.some(t=>t.tabela===table))continue;
     let columns;try{columns=schema(catalog,table);}catch(e){if(table==='diario_industria_turnos')throw e;continue;}
     if(!columns.turn)continue;
     for(const turno of raTurns)result.push({table,empresas:['111'],turno,somarTurno:totalSource!=='diario'});
    }
   }
   // Os relatórios diários podem estar separados entre Diário da indústria e Dados gerais.
   // Uma fonte complementar só é usada se o catálogo confirmar as mesmas colunas.
   if(real||commonAveNova){
    const companies=[...(commonAveNova?['10']:[]),...(real?['111']:[])];
    const realStart=result.length;
    const daily=catalog.tabelas.some(t=>t.tabela==='diario_industria');
    if(commonAveNova&&!daily)throw Error('Diário comum da Ave Nova não disponível no catálogo PCP.');
    if(daily){schema(catalog,'diario_industria');result.push({table:'diario_industria',empresas:companies});}
    if(real&&catalog.tabelas.some(t=>t.tabela==='dados_gerais')){
     try{schema(catalog,'dados_gerais');result.push({table:'dados_gerais',empresas:['111']});}catch(e){if(!daily)throw e;}
    }
    if(result.length===realStart)throw Error('Fonte diária de Cabeças não disponível no catálogo PCP.');
   }
   return result;
  }
  async function load(get,periods,units,signal,fullWeek=false,dateLimit,totalSource='turnos',metricDescription='Cabeças'){
   const limit=civilDate(dateLimit);
   if(!limit)throw Error('Data limite D−1 não confirmada pela consulta do relatório.');
   const ranges=[];
   for(const range of periods.map(({year,month})=>productionMonth(year,month,fullWeek)).filter(range=>range.inicio<=limit).map(range=>({...range,fim:range.fim<limit?range.fim:limit})).sort((a,b)=>a.inicio.localeCompare(b.inicio))){
    const last=ranges[ranges.length-1];
    const adjacent=last&&Date.parse(range.inicio+'T00:00:00Z')<=Date.parse(last.fim+'T00:00:00Z')+86400000;
    if(adjacent)last.fim=last.fim>range.fim?last.fim:range.fim;else ranges.push({...range});
   }
   if(!ranges.length)return [];
   const catalog=await catalogFor(get,signal);
   if(!catalog.ok||!Array.isArray(catalog.tabelas))throw Error('Catálogo PCP indisponível.');
   const target=new Map(),priorities=new Map();
   const batches=await Promise.all(scopes(units,catalog,totalSource).map(async scope=>{
    const chunks=[];
    const columns=schema(catalog,scope.table),{table,empresas,turno,somarTurno}=scope;
    for(const {inicio,fim} of ranges){
     const weight=metricDescription==='Peso Vivo para Rendimento';
     const params={...(turno?{turno}:{}),inicio,fim,[columns.description]:metricDescription};
     let page=1,expectedTotal=null,received=0;
     do{
      if(signal.aborted)throw new DOMException('Consulta cancelada','AbortError');
      const result=await sharedPage(get,APP_CONFIG.endpoints.tabelaModelo+encodeURIComponent(table),{...params,pagina:page,tamanho:10000},signal);
      if(!result.ok||result.tabela!==table||!Array.isArray(result.dados)||!Number.isSafeInteger(result.total)||result.total<0||!Number.isSafeInteger(result.tamanho)||result.tamanho<1||result.pagina!==page)throw Error('Resposta de Cabeças incompleta.');
      if(expectedTotal===null)expectedTotal=result.total;
      if(result.total!==expectedTotal||result.dados.length>result.tamanho)throw Error('A fonte de Cabeças mudou durante a consulta. Atualize novamente.');
      received+=result.dados.length;
      if(received>expectedTotal||(received<expectedTotal&&result.dados.length!==result.tamanho))throw Error('Paginação de Cabeças incompleta.');
      chunks.push({rows:result.dados,columns,params:{...params,empresas,somarTurno,weight,metricDescription}});
      if(received===expectedTotal)break;
      page++;
     }while(true);
    }
    return chunks;
   }));
   for(const chunks of batches)for(const chunk of chunks)collect(target,priorities,chunk.rows,chunk.columns,chunk.params);
   return [...target.values()].sort((a,b)=>a.data.localeCompare(b.data)||a.empresa_codigo.localeCompare(b.empresa_codigo));
  }
  return {load};
 })();
 const productivityWeight={load:(get,periods,units,signal,fullWeek,limit,totalSource='turnos')=>productivityHeads.load(get,periods,units,signal,fullWeek,limit,totalSource,'Peso Vivo para Rendimento')};
 const productivityTargets=(()=>{
  const suffix=['','SEG','TER','QUA','QUI','SEX','SAB'];
  const validCode=/^PROD_(AN_T1|AN_T2|RA)_(SEG|TER|QUA|QUI|SEX|SAB)$/;
  async function load(get,periods,signal,fullWeek,limit){
   const ranges=periods.map(({year,month})=>productionMonth(year,month,fullWeek)).filter(range=>range.inicio<=limit);
   if(!ranges.length)return [];
   // A API atual já expõe metas; seu campo de data é referencia_mes, sempre dia 1.
   const first=ranges.map(r=>r.inicio).sort()[0],last=ranges.map(r=>r.fim).sort().pop();
   const inicio=first.slice(0,7)+'-01',fim=(last<limit?last:limit).slice(0,7)+'-01',rows=[];
   const tela='calendario_producao_produtividade';
   let page=1,expectedTotal=null,received=0;
   do{
    if(signal.aborted)throw new DOMException('Consulta cancelada','AbortError');
    const response=await get(APP_CONFIG.endpoints.tabelaModelo+'metas',{inicio,fim,tela,ativo:'true',pagina:page,tamanho:10000},{silent:true,signal});
    if(!response.ok||response.tabela!=='metas'||!Array.isArray(response.dados)||!Number.isSafeInteger(response.total)||response.total<0||!Number.isSafeInteger(response.tamanho)||response.tamanho<1||response.pagina!==page)throw Error('Metas de Produtividade indisponíveis ou incompletas.');
    if(expectedTotal===null)expectedTotal=response.total;
    if(response.total!==expectedTotal||response.dados.length>response.tamanho)throw Error('Metas de Produtividade mudaram durante a consulta.');
    received+=response.dados.length;
    if(received>expectedTotal||(received<expectedTotal&&response.dados.length!==response.tamanho))throw Error('Paginação de metas incompleta.');
    rows.push(...response.dados);
    if(received===expectedTotal)break;
    page++;
   }while(true);
   const seen=new Set();
   return rows.filter(row=>row.tela===tela&&row.ativo===true&&validCode.test(row.indicador_codigo)&&row.valor_meta!=null).map(row=>{
    const value=Number(row.valor_meta),key=row.indicador_codigo+'|'+row.referencia_mes;
    if(!/^\d{4}-\d{2}-01$/.test(row.referencia_mes)||Number(row.referencia_mes.slice(5,7))<1||Number(row.referencia_mes.slice(5,7))>12||!['number','string'].includes(typeof row.valor_meta)||String(row.valor_meta).trim()===''||!Number.isFinite(value)||value<0||row.comparacao!=='>='||row.unidade!=='aves'||seen.has(key))throw Error('Metas de Produtividade incompatíveis ou duplicadas.');
    seen.add(key);return {...row,valor_meta:value};
   }).filter(row=>row.referencia_mes>=inicio&&row.referencia_mes<=fim);
  }
  function rating(value,meta){
   return {className:!Number.isFinite(meta)||meta===0?'':value>=meta?'cg-prod-good':'cg-prod-bad',meta};
  }
  function grade(company,rows,metas=[],units='',context={}){
   // A presença dos turnos vem da carga completa, nunca do filtro de exibição.
   const actual=new Map();
   for(const row of rows){
    if(row.empresa_codigo!==company||!Number.isFinite(row.quantidade_cabecas)||(context.limit&&row.data>context.limit))continue;
    const previous=actual.get(row.data);
    if(!previous||row.quantidade_cabecas>previous.quantidade_cabecas)actual.set(row.data,row);
   }
   if(!actual.size)return rating(0,context.limit?0:null);
   if(company==='111'&&selectedHeadTurns(units,company))return rating(0,null);
   const turns=selectedHeadTurns(units,'10'),completeTurns=new Map((context.turnosRows||[]).filter(row=>row.empresa_codigo==='10').map(row=>[row.data,row.turnos]));
   const index=new Map(metas.filter(m=>m.ativo===true).map(m=>[m.indicador_codigo+'|'+m.referencia_mes,Number(m.valor_meta)]));
   let meta=0,hasReference=false;
   for(const row of actual.values()){
    if(row.quantidade_cabecas<=0){hasReference=true;continue;}
    const day=suffix[new Date(row.data+'T00:00:00Z').getUTCDay()];if(!day)continue;
    const month=row.data.slice(0,7)+'-01';
    let codes;
    if(company==='10'){
     const production=completeTurns.get(row.data)||row.turnos;
     // Uma resposta ausente/falha não confirma que só houve um turno.
     if(!production||context.turnosStatus==='error')return rating(0,null);
     const first=Number.isFinite(production['1'])&&production['1']>0,second=Number.isFinite(production['2'])&&production['2']>0;
     if(!first&&!second)return rating(0,null); // positivo no diário comum sem confirmação por turno
     codes=turns.filter(turn=>turn==='1'?first:second).map(turn=>'PROD_AN_T'+turn+'_'+(first&&!second&&turn==='1'?'SAB':day));
    }else codes=['PROD_RA_'+day]; // Real não possui turnos; metas preservadas.
    for(const code of codes){
     const value=index.get(code+'|'+month);
     if(!Number.isFinite(value))return rating(0,null);
     meta+=value;
    }
    hasReference=true;
   }
   const realized=[...actual.values()].reduce((sum,row)=>sum+row.quantidade_cabecas,0);
   return rating(realized,hasReference?meta:null);
  }
  return {load,grade,rating};
 })();
 function productivityAbate(value,rating){
  const meta=Number.isFinite(rating.meta)?rating.meta:null,valid=Number.isFinite(value)&&meta!=null;
  return {difference:valid?value-meta:null,adherence:valid?(meta===0?0:value/meta*100):null};
 }

 function productivityReferenceMarkup(value,rating){
  const meta=Number.isFinite(rating.meta)?rating.meta:null,{difference,adherence}=productivityAbate(value,rating);
  const format=number=>number==null?'—':number.toLocaleString('pt-BR',{maximumFractionDigits:6});
  const percent=adherence==null?'—':adherence.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
  const color=meta>0&&rating.className?' class="'+rating.className+'"':'';
  return '<span class="cg-prod-reference"><span><span>Meta</span><span>'+esc(format(meta))+'</span></span><span><span title="Realizado menos meta">Diferença</span><strong'+color+'>'+esc((difference>0?'+':'')+format(difference))+'</strong></span><span class="cg-prod-adherence"><span>Aves Abat vs Meta</span><strong'+color+'>'+esc(percent)+'</strong></span></span>';
 }

 // Somar apenas minutos informados. Ausência não cancela os demais nem vira zero.
 function productivityStopsTotal(items){
  const available=items.filter(item=>Number.isFinite(item.minutes)),targets=items.filter(item=>Number.isFinite(item.target));
  return {minutes:available.length?available.reduce((sum,item)=>sum+item.minutes,0):null,
   target:items.length&&targets.length===items.length?targets.reduce((sum,item)=>sum+item.target,0):null,
   partial:available.length!==items.length||items.some(item=>item.partial)};
 }
 // Meta de paradas apenas nos dias com aves positivas, por empresa/turno.
 function productivityStopsReference(data,{dates=null,periods=null},code){
  if(data.status!=='ready'||!data.limit)return null;
  const days=dates&&new Set(dates),months=periods&&new Set(periods),keys=code==='geral'?['10','111']:[code];
  let target=0;
  for(const key of keys){
   const turn=key==='1'||key==='2',company=turn?'10':key;
   const source=turn?(data.turnosRows||data.rows||[]):(data.rows||[]),active=new Set();
   for(const row of source){
    if(row.empresa_codigo!==company||!row.data||row.data>data.limit||(days&&!days.has(row.data))||(months&&!months.has(row.data.slice(0,7))))continue;
    const value=turn?row.turnos?.[key]:row.quantidade_cabecas;
    if(Number.isFinite(value)&&value>0)active.add(row.data);
   }
   for(const date of active){
    const daily=(data.paradasDias||[]).find(day=>day.data===date);
    const reference=daily?.metas_paradas?.[key]??(key==='10'?60:30);
    if(!Number.isFinite(reference))return null;
    target+=reference;
   }
  }
  return target;
 }
 function productivityStopsPeriod(data,periods,code){
  const eligible=[...new Set(periods)].filter(period=>data.limit&&period<=data.limit.slice(0,7));
  const result=productivityStopsTotal(eligible.map(period=>{
   const block=(data.paradas||[]).find(block=>block.mes===period),minutes=block?.valores?.[code]?.[14],target=productivityStopsReference(data,{periods:[period]},code);
   if(Number.isFinite(minutes))return {minutes,target};
   // O backend pode retornar mensal nulo por cobertura parcial, mesmo com dias disponíveis.
   // O mensal informado tem prioridade: nunca somá-lo novamente aos dias.
   const daily=[...new Map((data.paradasDias||[]).filter(day=>day.data?.slice(0,7)===period&&day.data<=data.limit).map(day=>[day.data,day])).values()];
   const available=productivityStopsTotal(daily.map(day=>({minutes:day.valores?.[code]?.[14]})));
   return {minutes:available.minutes,target,partial:true};
  }));
  return {...result,periods:eligible,view:code};
 }
 function productivityWeightMarkup(value,emptyZero=false){
  if(emptyZero&&!Number.isFinite(value))value=0;
  return '<span class="cg-prod-weight" title="Peso Vivo para Rendimento"><span>Peso (kg)</span><strong>'+esc(Number.isFinite(value)?value.toLocaleString('pt-BR',{maximumFractionDigits:6}):'—')+'</strong></span>';
 }
 const productivityLegend='<div class="cg-prod-legend" aria-label="Referências de produtividade"><span><i class="cg-prod-dot cg-prod-dot-good" aria-hidden="true"></i>Dentro da referência</span><span><i class="cg-prod-dot cg-prod-dot-bad" aria-hidden="true"></i>Fora da referência</span></div>';
 function createProductivityMonthFilter(select,currentMonth=()=>String(referencePeriod().month)){
  let active=false,savedMonths='',month='',boundHost=null;
  const values=()=>PcpMulti.values(select.value).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=12).map(String);
  const choose=list=>list.length===1?list[0]:list.includes(currentMonth())?currentMonth():list.length?String(Math.max(...list.map(Number))):currentMonth();
  function sync(mode){
   const previous=select.value;
   const multi=select.pcpMulti,host=multi?.controller.getState(multi.field).host;
   if(host&&boundHost!==host){
    boundHost=host;
    host.addEventListener('change',event=>{
     if(!active||!event.target.matches('input[type="checkbox"]'))return;
     event.stopImmediatePropagation();
     if(event.target.hasAttribute('data-all'))return;
     const chosen=Number(event.target.value);
     if(!Number.isInteger(chosen)||chosen<1||chosen>12)return;
     month=String(chosen);select.value=month;select.dispatchEvent(new Event('change',{bubbles:true}));
    },true);
   }
   if(mode==='produtividade'){
    const selected=values();
    if(!active){savedMonths=select.value;month=choose(selected);active=true;multi?.controller.closeAll();}
    else if(selected.length===1)month=selected[0];
    if(select.value!==month)select.value=month;
   }else{
    if(active){active=false;multi?.controller.closeAll();}
   }
   if(host){host.hidden=false;host.classList.toggle('cg-month-single',active);}
   return previous!==select.value;
  }
  return {sync};
 }
 function createProductivityUnitFilter(select){
  const allowed=productivityUnitOptions.map(option=>option[0]);
  let active=false,savedUnits='',savedOptions='',unit='10',boundHost=null;
  const label=select.closest?.('label'),labelText=label?.firstChild;
  const originalLabel=labelText?.textContent;
  function sync(mode){
   const multi=select.pcpMulti,host=multi?.controller.getState(multi.field).host;
   if(host&&boundHost!==host){
    boundHost=host;
    const originalSummary=multi.controller.summary;
    if(typeof originalSummary==='function')multi.controller.summary=function(state){
     const chosen=productivitySelection([...state.selected].join(','));
     return active&&chosen.includes('10')&&chosen.includes('111')?combinedCompanyLabel:originalSummary.call(this,state);
    };
    host.addEventListener('change',event=>{
     if(!active||!event.target.matches('input[type="checkbox"]'))return;
     event.stopImmediatePropagation();
     if(event.target.hasAttribute('data-all')||!allowed.includes(String(event.target.value)))return;
     const value=String(event.target.value),chosen=new Set(productivitySelection(select.value));
     if(event.target.checked){
      chosen.add(value);
      if(value==='10'){chosen.delete('1');chosen.delete('2');}
      else if(value==='1'||value==='2'){chosen.delete('10');chosen.delete('111');}
      else if(value==='111'){chosen.delete('1');chosen.delete('2');}
     }else chosen.delete(value);
     unit=productivitySelection([...chosen].join(',')).join(',')||'10';
     select.value=unit;select.dispatchEvent(new Event('change',{bubbles:true}));
    },true);
   }
   if(mode==='produtividade'){
    if(!active){
     savedUnits=select.value;unit=productivitySelection(savedUnits).join(',')||'10,111';savedOptions=select.innerHTML;active=true;
     select.innerHTML=productivityUnitOptions.map(([value,label])=>'<option value="'+value+'">'+esc(label)+'</option>').join('');
     if(labelText)labelText.textContent='Unidade / Turno';
     select.value=unit;multi?.controller.closeAll();
    }
    else{
     unit=productivitySelection(select.value).join(',')||'10';
     if(select.value!==unit)select.value=unit;
    }
   }else if(active){const current=select.value;active=false;select.innerHTML=savedOptions;if(labelText)labelText.textContent=originalLabel;select.value=current;multi?.controller.closeAll();}
   if(host)host.classList.toggle('cg-unit-multiple',active);
  }
  return {sync};
 }
 function createProductivityGroupFilter(select){
  const label=select.closest('label');let active=false,saved='';
  return {sync(mode){
   if(mode==='produtividade'){
    if(!active){saved=select.value;active=true;}
    select.value='';label.hidden=true;
   }else if(active){active=false;select.value=saved;label.hidden=false;}
  }};
 }
 function productionWeek(date){
  const thursday=new Date(date+'T00:00:00Z');
  thursday.setUTCDate(thursday.getUTCDate()+4-(thursday.getUTCDay()||7));
  const year=thursday.getUTCFullYear();
  return {year,week:Math.ceil(((thursday-new Date(Date.UTC(year,0,1)))/86400000+1)/7)};
 }
 // Nova modificação de 29/10/2026: peso ao lado do dia, sem alterar valores.
 // Eficiência consolidada: a mesma fonte da tela de Eficiência, sem inferir turnos.
 const productivityEfficiency=(()=>{
  const cache=new Map();
  async function load(get,years,limit){
   const batches=await Promise.all([...new Set(years)].sort().filter(year=>year+'-01-01'<=limit).map(year=>{
    const key=year+'|'+limit;
    if(!cache.has(key)){
     const pending=get('/api/pcp/comparativo/eficiencia-abate',{inicio:year+'-01-01',fim:year+'-12-31'},{silent:true}).then(result=>{
      if(result.ok!==true||result.contrato!=='eficiencia-abate-v1'||result.revisao_formulas!=='eficiencia-capacidade-v3'||!Array.isArray(result.dias))throw Error('Eficiência indisponível: atualize a API para a fórmula de capacidade v3.');
      return result.dias;
     }).catch(error=>{cache.delete(key);throw error;});
     cache.set(key,pending);
    }
    return cache.get(key);
   }));
   return batches.flat();
  }
  function total(rows,{companies,dates=null,periods=null,limit}){
   const chosen=new Map(),days=dates&&new Set(dates),months=periods&&new Set(periods);
   for(const row of rows||[]){
    if(!row.data||!limit||row.data>limit||!companies.includes(String(row.unidade))||(days&&!days.has(row.data))||(months&&!months.has(row.data.slice(0,7))))continue;
    chosen.set(row.unidade+'|'+row.data,row);
   }
   const valid=[...chosen.values()].filter(row=>Number.isFinite(row.aves_abatidas_liquidas)&&row.aves_abatidas_liquidas>=0&&Number.isFinite(row.capacidade_nominal_aves)&&row.capacidade_nominal_aves>0);
   const result=combine(valid.map(row=>({birds:row.aves_abatidas_liquidas,capacity:row.capacidade_nominal_aves})));
   return result?{...result,selection:{companies,dates,periods,limit}}:null;
  }
  function combine(items){
   const valid=items.filter(item=>item&&Number.isFinite(item.birds)&&Number.isFinite(item.capacity)&&item.capacity>0);
   if(!valid.length)return null;
   const birds=valid.reduce((n,r)=>n+r.birds,0),capacity=valid.reduce((n,r)=>n+r.capacity,0);
   const selections=valid.map(item=>item.selection).filter(Boolean);
   const selection=selections.length?{
    companies:[...new Set(selections.flatMap(item=>item.companies))],
    dates:selections.some(item=>item.dates)?[...new Set(selections.flatMap(item=>item.dates||[]))]:null,
    periods:selections.some(item=>item.periods)?[...new Set(selections.flatMap(item=>item.periods||[]))]:null,
    limit:selections.map(item=>item.limit).sort()[0]
   }:null;
   return {birds,capacity,ratio:birds/capacity,...(selection?{selection}:{})};
  }
  function href(result,mode=null){
   if(!Number.isFinite(result?.ratio)||!result.selection)return '';
   const {companies,dates,periods,limit}=result.selection;
   let range=(dates||[]).filter(date=>date&&date<=limit).sort();
   if(periods?.length){
    const sorted=[...new Set(periods)].sort(),last=sorted[sorted.length-1];
    range=[sorted[0]+'-01',new Date(Date.UTC(Number(last.slice(0,4)),Number(last.slice(5,7)),0)).toISOString().slice(0,10)];
   }
   if(!range.length)return '';
   const start=range[0],end=range[range.length-1]<limit?range[range.length-1]:limit;
   const pairs=[['relatorio','g5'],['origem','produtividade'],['data_inicio',start],['data_fim',end],['unidade',[...new Set(companies)].sort().join(',')],['resumo',mode||(periods?'mes':'semana')]];
   if(dates?.length)pairs.push(['datas',[...new Set(dates.filter(date=>date&&date>=start&&date<=end))].sort().join(',')]);
   if(typeof location!=='undefined'&&location.search)pairs.push(['retorno',location.search]);
   return 'index.html?'+pairs.map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
  }
  function markup(result,mode=null){
   const value=result?.ratio,url=href(result,mode),tag=url?'a':'span';
   return '<'+tag+' class="cg-productivity-efficiency"'+(url?' data-cg-efficiency href="'+esc(url)+'"':'')+' title="Eficiência (%) = Aves abatidas / Capacidade de abate × 100. Aves abatidas descontam mortos no transporte. AN: 10.800 aves/h, pausas de 132 min. Real: 9.500 aves/h, intervalo de 70 min, sem pausa térmica. Somente horas e minutos; totais pela razão das somas. Meta: 95%. Sem separação por turno."><span>Eficiência (%)</span><strong'+(Number.isFinite(value)?' class="'+(value>=.95?'cg-prod-good':'cg-prod-bad')+'"':'')+'>'+esc(Number.isFinite(value)?(value*100).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%':'—')+'</strong></'+tag+'>';
  }
  return {load,total,combine,markup,href};
 })();
 function productivityMeanMarkup(value,emptyZero=false){if(emptyZero&&!Number.isFinite(value))value=0;return '<span class="cg-calendar-mean" title="Peso Médio das aves · Diário da Indústria; totais ponderados pela quantidade de aves"><span>Peso médio (kg)</span><strong>'+esc(Number.isFinite(value)?value.toLocaleString('pt-BR',{minimumFractionDigits:3,maximumFractionDigits:3}):'—')+'</strong></span>';}
 function productivityHeaderWeights(rows,emptyZero=false){
  return rows.map(row=>'<span class="cg-production-day-weight" title="Peso Vivo para Rendimento · '+esc(row.empresa||'')+'"><span>'+(rows.length>1?esc(headCompanyLabels[row.empresa_codigo]||row.empresa)+' · ':'')+'Peso (kg)</span><strong>'+esc(Number.isFinite(row.peso_vivo)?row.peso_vivo.toLocaleString('pt-BR',{maximumFractionDigits:6}):emptyZero?'0':'—')+'</strong></span>').join('');
 }
 function productivityDayHeader(day,date,outside,rows,emptyZero=false){
  const badge='<span class="cg-production-day-number">'+esc(String(day))+(outside?'<small>/'+esc(date.slice(5,7))+'</small>':'')+'</span>';
  const weights=productivityHeaderWeights(rows,emptyZero);
  return '<span class="cg-production-day-header">'+badge+(weights?'<span class="cg-production-day-weights">'+weights+'</span>':'')+'</span>';
 }
 const productivityBirdsNote='Aves registradas no frigorífico por dia de abate; o total pode diferir do Acerto de Lote por datas de fechamento, unidades incluídas e tratamento dos mortos no transporte.';
 function createProductivityCalendar(content,fields,onNavigate,isLoading,getHeads=()=>({status:'idle',rows:[]}),onDaySelect=null,getReport=()=>null){
  const root=document.createElement('section');root.id='cgProdutividade';root.hidden=true;
  root.innerHTML='<article class="card pcp-report-panel"><header class="cg-production-header"><h2>Calendário de Produção</h2><div class="cg-production-header-tools">'+productivityLegend+'<nav aria-label="Navegação do calendário"><button type="button" data-cg-month="-1" aria-label="Mês anterior">←</button><button type="button" data-cg-month="1" aria-label="Próximo mês">→</button></nav></div></header><p class="cg-productivity-birds-note">'+esc(productivityBirdsNote)+'</p><p class="cg-production-notice">Consultando quantidade de aves…</p><div class="cg-production-months"></div></article><article class="card pcp-report-panel cg-production-detail" hidden aria-live="polite" aria-atomic="true"></article><article class="card pcp-report-panel"><header><h2>Acumulado mensal</h2>'+productivityLegend+'</header><p class="cg-productivity-birds-note">'+esc(productivityBirdsNote)+'</p></article>';
  content.prepend(root);
  const monthsHost=root.querySelector('.cg-production-months'),detail=root.querySelector('.cg-production-detail');
  const weekdays=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  const monthName=(year,month)=>new Date(Date.UTC(year,month-1,1)).toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
  let selectedDay='',visibleDays=new Set();
  const formatHeads=value=>value==null?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:6});
  const birdUnit=value=>value===1?'ave':'aves';
  const calendarUnit=()=>productivitySelection(fields.Unidade?.value).join(',')||'10';
  const calendarUnitLabel=()=>calendarUnit()==='10,111'?combinedCompanyLabel:productivitySelection(calendarUnit()).map(value=>({'10':'Ave Nova','111':'Real Alimentos','1':'Ave Nova - 1º turno','2':'Ave Nova - 2º turno'}[value])).join(' + ');
  function dayHeads(date){
   if(getHeads().status!=='ready'||!getHeads().limit||date>getHeads().limit||!PcpMulti.includes(fields.Grupo?.value,'producao'))return [];
   const companies=selectedHeadCompanies(calendarUnit()),rows=getHeads().rows.filter(row=>row.data===date&&companies.includes(row.empresa_codigo));
   const weights=(getHeads().pesos||[]).filter(row=>row.data===date&&companies.includes(row.empresa_codigo));
   return companies.map(code=>({...rows.find(row=>row.empresa_codigo===code)||{data:date,empresa_codigo:code,empresa:headCompanies[code],quantidade_cabecas:0},peso_vivo:weights.find(row=>row.empresa_codigo===code)?.peso_vivo??null,peso_medio:(getHeads().medias||[]).find(row=>row.data===date&&row.empresa_codigo===code)?.quantidade_cabecas??null}));
  }

  function weightedMean(rows){const valid=rows.filter(r=>Number.isFinite(r.peso_medio)&&Number.isFinite(r.quantidade_cabecas)&&r.quantidade_cabecas>0),count=valid.reduce((n,r)=>n+r.quantidade_cabecas,0);return valid.length===rows.filter(r=>Number.isFinite(r.quantidade_cabecas)&&r.quantidade_cabecas>0).length&&count?valid.reduce((n,r)=>n+r.peso_medio*r.quantidade_cabecas,0)/count:null;}
  function headsMarkup(rows,showWeight=true,emptyZero=false,showEfficiency=true){
   rows=displayRows(rows);
   return rows.length?'<span class="cg-production-heads">'+rows.map(row=>{
    const rating=row._rating||productivityTargets.grade(row.empresa_codigo,row._days||[row],getHeads().metas||[],calendarUnit());
    return '<span><span title="'+esc(row.empresa)+'">'+esc(headCompanyLabels[row.empresa_codigo]||row.empresa)+'</span><strong'+(rating.className?' class="'+rating.className+'" title="Meta: '+esc(formatHeads(rating.meta))+' aves"':'')+'>'+esc(formatHeads(row.quantidade_cabecas))+' <small>'+birdUnit(row.quantidade_cabecas)+'</small></strong>'+productivityReferenceMarkup(row.quantidade_cabecas,rating)+(showEfficiency?efficiencyMarkup(row)+productivityMeanMarkup(row.peso_medio,emptyZero&&getHeads().mediaStatus!=='error'&&getHeads().mediaStatus!=='loading'):'')+(showWeight?productivityWeightMarkup(row.peso_vivo,emptyZero&&getHeads().pesoStatus!=='error'&&getHeads().pesoStatus!=='loading'):'')+'</span>';
   }).join('')+'</span>':'<span class="cg-production-empty" aria-hidden="true">—</span>';
  }
  function efficiencyMarkup(row){
   const companies=row.empresa_codigo==='both'?['10','111']:[row.empresa_codigo];
   if(companies.includes('10')&&selectedHeadTurns(calendarUnit(),'10').length===1)return '';
   const dates=row._effDates||(row._days||[row]).map(day=>day.data);
   return productivityEfficiency.markup(productivityEfficiency.total(getHeads().eficiencia?.rows,{companies,dates,limit:getHeads().limit}),row._effKind==='month'||row._effKind?.startsWith('weekday')?'mes':'semana');
  }
  function stopsMarkup(dates){
   const report=getReport();if(!report?.indicadores?.some(r=>r.ordem===15))return '';
   const selected=productivitySelection(calendarUnit()),keys=selected.length?selected:['10'];
   const days=[...new Set(dates.filter(d=>d&&d<=report.data_limite&&PcpMulti.includes(fields.Dia.value,d)&&new Date(d+'T00:00:00Z').getUTCDay()!==0))];
   if(!days.length)return '';
   const blocks=days.map(d=>(report.dias||[]).find(b=>b.data===d));
   const result=productivityStopsTotal(blocks.flatMap(b=>keys.map(k=>({minutes:b?.valores?.[k]?.[14],target:b?.metas_paradas?.[k]??(k==='10'?60:30)}))));
   result.target=productivityStopsReference({...getHeads(),paradasDias:report.dias},{dates:days},keys.length===1?keys[0]:'geral');
   if(result.minutes==null)return '<span class="cg-calendar-stops"><span>Paradas (min)</span><span>—</span></span>';
   const {minutes,target,partial}=result;
   return '<button type="button" class="cg-calendar-stops" data-cg-stop="'+(keys.length===1?keys[0]:'geral')+'" data-cg-date="'+days[0]+'" data-cg-dates="'+days.join(',')+'" title="Ver resumo e ocorrências de paradas · Meta: '+target+' min'+(partial?' · Soma dos dados disponíveis; há dias ou unidades sem valor informado.':'')+'"><span>Paradas (min)</span><strong class="'+(minutes<=target?'cg-prod-good':'cg-prod-bad')+'">'+minutes.toLocaleString('pt-BR')+' min</strong></button>';
  }
  function totals(dates){
   if(getHeads().status!=='ready'||!PcpMulti.includes(fields.Grupo?.value,'producao'))return [];
   const daily=dates.filter(date=>date&&PcpMulti.includes(fields.Dia.value,date)).flatMap(dayHeads);
   return selectedHeadCompanies(calendarUnit()).map(code=>{
    const values=daily.filter(row=>row.empresa_codigo===code&&row.quantidade_cabecas!=null).map(row=>row.quantidade_cabecas);
    const weights=daily.filter(row=>row.empresa_codigo===code&&row.peso_vivo!=null).map(row=>row.peso_vivo);
    return {empresa_codigo:code,empresa:headCompanies[code],quantidade_cabecas:values.length?values.reduce((sum,value)=>sum+value,0):null,peso_vivo:weights.length?weights.reduce((sum,value)=>sum+value,0):null,peso_medio:weightedMean(daily.filter(row=>row.empresa_codigo===code)),_days:daily.filter(row=>row.empresa_codigo===code)};
   });
  }
  function totalCell(dates,kind,label){
   const rows=displayRows(totals(dates)),emptyZero=getHeads().status==='ready'&&dates.some(date=>date&&date<=getHeads().limit&&PcpMulti.includes(fields.Dia.value,date)),weights=productivityHeaderWeights(rows,emptyZero&&getHeads().pesoStatus!=='error'&&getHeads().pesoStatus!=='loading');
   return '<td class="cg-production-total" data-cg-total="'+kind+'" data-cg-label="'+esc(label)+'" aria-label="'+esc(label)+'">'+(weights&&rows.length===1?'<span class="cg-production-total-header">'+weights+'</span>':'')+headsMarkup(rows.map(row=>({...row,_effDates:dates.filter(date=>date&&PcpMulti.includes(fields.Dia.value,date)),_effKind:kind})),rows.length>1,emptyZero)+stopsMarkup(dates)+'</td>';
  }
  function displayRows(rows){
   if(selectedHeadCompanies(calendarUnit()).length<2||!rows.length||rows[0].empresa_codigo==='both')return rows;
   const sum=field=>{const values=rows.map(row=>row[field]).filter(Number.isFinite);return values.length?values.reduce((total,value)=>total+value,0):null;};
   const value=sum('quantidade_cabecas');
   const ratings=rows.filter(row=>Number.isFinite(row.quantidade_cabecas)).map(row=>productivityTargets.grade(row.empresa_codigo,row._days||[row],getHeads().metas||[],calendarUnit()));
   const meta=ratings.length&&ratings.every(rating=>Number.isFinite(rating.meta))?ratings.reduce((total,rating)=>total+rating.meta,0):null;
   return [{empresa_codigo:'both',empresa:combinedCompanyLabel,quantidade_cabecas:value,peso_vivo:sum('peso_vivo'),peso_medio:weightedMean(rows),_effDates:rows.flatMap(row=>row._days||[row]).map(row=>row.data),_rating:productivityTargets.rating(value,meta)}];
  }
  function emptyMessage(date){
   if(date&&getHeads().limit&&date>getHeads().limit)return 'Dados disponíveis até '+getHeads().limit.split('-').reverse().join('/')+' (D−1).';
   const status=getHeads().status;
   return status==='loading'?'Consultando quantidade de aves…':status==='error'?'Não foi possível consultar Aves. Altere os filtros ou recarregue a página para tentar novamente.':status!=='ready'?'Quantidade de aves ainda não consultada.':!PcpMulti.includes(fields.Grupo?.value,'producao')?'Aves não pertencem ao grupo selecionado.':'Sem registros de Aves para esta data e filtros.';
  }
  function periods(){
   const years=PcpMulti.values(fields.Ano.value),months=PcpMulti.values(fields.Mes.value);
   const {year:yearNow,month:monthNow}=referencePeriod();
   const available=(years.length?years:[...fields.Ano.options].map(o=>o.value)).map(Number).filter(year=>Number.isInteger(year)&&year>=1000&&year<=9999);
   const selected=months.map(Number).filter(month=>Number.isInteger(month)&&month>=1&&month<=12);
   if(!available.length)return [];
   const year=available.includes(yearNow)?yearNow:Math.max(...available),month=selected.includes(monthNow)?monthNow:selected.length?Math.max(...selected):monthNow;
   return [{year,month}];
  }
  function targetMonth(direction){
   const list=periods();if(!list.length)return null;
   const edge=direction<0?list[0]:list[list.length-1],date=new Date(Date.UTC(edge.year,edge.month-1+direction,1));
   const year=date.getUTCFullYear(),month=date.getUTCMonth()+1;
   return [...fields.Ano.options].some(o=>Number(o.value)===year)?{year,month}:null;
  }
  function renderDetail(){
   detail.hidden=!selectedDay;
   if(selectedDay){
    const date=new Date(selectedDay+'T00:00:00Z').toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric',timeZone:'UTC'}),rows=displayRows(dayHeads(selectedDay));
    detail.innerHTML='<header><h2>Detalhamento do dia · '+esc(date)+'</h2></header>'+(rows.length?'<dl class="cg-production-heads-detail">'+rows.map(row=>{
     const rating=row._rating||productivityTargets.grade(row.empresa_codigo,[row],getHeads().metas||[],calendarUnit());
     return '<div><dt title="'+esc(row.empresa)+'">'+esc(headCompanyLabels[row.empresa_codigo]||row.empresa)+' · Aves</dt><dd><strong'+(rating.className?' class="'+rating.className+'"':'')+'>'+esc(formatHeads(row.quantidade_cabecas))+'</strong>'+productivityReferenceMarkup(row.quantidade_cabecas,rating)+productivityWeightMarkup(row.peso_vivo,getHeads().pesoStatus!=='error'&&getHeads().pesoStatus!=='loading')+'</dd></div>';
    }).join('')+'</dl><p class="cg-production-notice">Valores de aves por empresa e dia, conforme os registros da fonte.</p>':'<p class="cg-production-notice">'+esc(emptyMessage(selectedDay))+'</p>');
   }
   for(const button of monthsHost.querySelectorAll('[data-cg-day]'))button.setAttribute('aria-pressed',String(button.dataset.cgDay===selectedDay));
  }
  function render(){
   if(root.hidden)return;
   const notice=root.querySelector('.cg-production-notice'),state=getHeads();
   const limitation=state.status==='ready'?productivityTurnNotice(calendarUnit(),state.rows,state.pesos):'';
   notice.hidden=state.status!=='loading'&&state.status!=='error'&&!limitation;
   const missing=state.status==='ready'?selectedHeadCompanies(calendarUnit()).filter(code=>!state.rows.some(row=>row.empresa_codigo===code)).map(code=>headCompanies[code]):[];
   const fullWeek=!!fields.SemanaCheia?.checked;
   notice.textContent=(state.status==='ready'&&PcpMulti.includes(fields.Grupo?.value,'producao')?'Aves por empresa e dia.'+(missing.length?' '+missing.join(' e ')+': sem registros de Aves no período consultado.':''):emptyMessage())+(fullWeek?' Semana cheia: os totais incluem os dias dos meses vizinhos exibidos no calendário.':'');
   if(limitation)notice.textContent=limitation;
   if(state.eficiencia?.status==='error'){notice.hidden=false;notice.textContent+=' '+state.eficiencia.error;}
   visibleDays=new Set();
   monthsHost.innerHTML=periods().map(({year,month})=>{
    const key=year+'-'+String(month).padStart(2,'0'),label=monthName(year,month),{dates}=productionMonth(year,month,fullWeek);
    const slots=dates.map(date=>{
     if(!date)return '<td class="cg-production-outside" aria-hidden="true"></td>';
     const day=Number(date.slice(8)),outside=date.slice(0,7)!==key,allowed=PcpMulti.includes(fields.Dia.value,date);
     if(allowed)visibleDays.add(date);
     const rows=displayRows(allowed?dayHeads(date):[]),summary=rows.map(row=>row.empresa+': '+(row.quantidade_cabecas==null?'aves sem registro':formatHeads(row.quantidade_cabecas)+' '+birdUnit(row.quantidade_cabecas))+(row.peso_vivo==null?'':', peso vivo '+formatHeads(row.peso_vivo)+' kg')).join('; ');
     const bothEmpty=state.status==='ready'&&['10','111'].every(code=>(state.rows.find(row=>row.data===date&&row.empresa_codigo===code)?.quantidade_cabecas??0)===0);
     const classes=[outside?'cg-production-adjacent':'',bothEmpty?'cg-production-rest':''].filter(Boolean).join(' ');
     const keys=productivitySelection(calendarUnit()),hasStops=allowed&&date<=state.limit&&(getReport()?.dias||[]).some(block=>block.data===date&&keys.some(key=>(block.valores?.[key]?.[14]??0)>0));
     const emptyDay=state.status==='ready'&&!rows.some(row=>row.quantidade_cabecas>0||row.peso_vivo>0)&&!hasStops;
     const enabled=allowed&&(!onDaySelect||!state.limit||date<=state.limit);
     return '<td data-cg-label="'+esc(weekdays[new Date(date+'T00:00:00Z').getUTCDay()])+'"'+(classes?' class="'+classes+'"':'')+'><button type="button" data-cg-day="'+date+'" aria-pressed="false" aria-label="'+esc(day+' de '+(outside?monthName(Number(date.slice(0,4)),Number(date.slice(5,7))):label)+' · '+(allowed?(summary||emptyMessage(date)):'Fora do filtro de dia'))+'"'+(enabled?'':' disabled')+'>'+productivityDayHeader(day,date,outside,emptyDay||rows.length>1?[]:rows,state.status==='ready'&&date<=state.limit&&state.pesoStatus!=='error')+(emptyDay?'':headsMarkup(rows,rows.length>1,state.status==='ready'&&date<=state.limit&&allowed,false))+'</button>'+(emptyDay?'':'<span class="cg-production-day-metrics">'+rows.map(row=>efficiencyMarkup(row)+productivityMeanMarkup(row.peso_medio,state.status==='ready'&&date<=state.limit&&allowed&&state.mediaStatus!=='error')).join('')+'</span>')+(emptyDay?'':stopsMarkup(allowed?[date]:[]))+'</td>';
    });
    const weeks=Array.from({length:dates.length/7},(_,week)=>{
     const monday=new Date(Date.UTC(year,month-1,2-new Date(Date.UTC(year,month-1,1)).getUTCDay()+week*7)).toISOString().slice(0,10),number=productionWeek(monday);
     return '<tr><th scope="row" class="cg-production-week-number" data-cg-week="'+number.year+'-W'+String(number.week).padStart(2,'0')+'"><span title="Semana '+number.week+' de '+number.year+'">'+String(number.week).padStart(2,'0')+'</span></th>'+slots.slice(week*7+1,week*7+7).join('')+totalCell(dates.slice(week*7,week*7+7),'week-'+week,'Total semanal')+'</tr>';
    }).join('');
    const footer=weekdays.slice(1).map((day,index)=>totalCell(dates.filter((date,i)=>i%7===index+1),'weekday-'+(index+1),'Total de '+day.toLowerCase())).join('')+totalCell(dates,'month',fullWeek?'Total do período':'Total do mês');
    return '<div class="cg-production-month"><h3>'+esc(label.charAt(0).toUpperCase()+label.slice(1)+' - '+calendarUnitLabel())+'</h3><div class="cg-production-scroll"><table class="cg-production-grid"><caption class="cg-production-sr">Calendário de Produção · '+esc(label)+'</caption><colgroup><col class="cg-production-week-col">'+Array.from({length:7},()=>'<col>').join('')+'</colgroup><thead><tr><th scope="col" title="Semana do ano (ISO)">Sem.</th>'+weekdays.slice(1).map(day=>'<th scope="col"><abbr title="'+day+'">'+day.slice(0,3)+'</abbr></th>').join('')+'<th scope="col" title="Total da semana, incluindo os domingos do período.">Total semanal</th></tr></thead><tbody>'+weeks+'</tbody><tfoot><tr><th class="cg-production-week-number"><span class="cg-production-sr">Totais</span></th>'+footer+'</tr></tfoot></table></div></div>';
   }).join('');
   if(!visibleDays.has(selectedDay))selectedDay='';
   renderDetail();
   for(const button of root.querySelectorAll('[data-cg-month]'))button.disabled=isLoading()||!targetMonth(Number(button.dataset.cgMonth));
  }
  root.addEventListener('click',event=>{
   const day=event.target.closest('[data-cg-day]');
   if(day&&!day.disabled){if(onDaySelect){onDaySelect(day.dataset.cgDay);return;}selectedDay=selectedDay===day.dataset.cgDay?'':day.dataset.cgDay;renderDetail();return;}
   const arrow=event.target.closest('[data-cg-month]');
   if(arrow&&!arrow.disabled){const target=targetMonth(Number(arrow.dataset.cgMonth));if(target){selectedDay='';onNavigate(target);}}
  });
  document.addEventListener('click',event=>{
   if(!selectedDay)return;
   const day=event.target.closest('[data-cg-day]');
   if((day&&root.contains(day)&&!day.disabled)||detail.contains(event.target))return;
   selectedDay='';renderDetail();
  });
  const monthlyHost=document.createElement('div');monthlyHost.className='cg-production-monthly';root.lastElementChild.append(monthlyHost);
  return {root,render,periods,monthlyHost};
 }
 function createProductivityMonthly(host,fields,getData,currentMonth=()=>{
  const {year,month}=referencePeriod();
  return year+'-'+String(month).padStart(2,'0');
 }){
  host.innerHTML='<p class="cg-production-notice" role="status" aria-live="polite"></p><div class="cg-monthly-scroll" tabindex="0" role="region" aria-label="Acumulado mensal por unidade e turno. Role verticalmente para consultar os meses e o total anual."></div>';
  const status=host.querySelector('p'),box=host.querySelector('.cg-monthly-scroll');
  let lastHTML='',lastPeriods='';
  function periods(){
   const now=currentMonth(),yearNow=Number(now.slice(0,4)),selected=PcpMulti.values(fields.Ano.value);
   const years=[...new Set(selected.length?selected:[...fields.Ano.options].map(o=>o.value))].map(Number).filter(y=>Number.isInteger(y)&&y>=1000&&y<=yearNow).sort((a,b)=>a-b);
   return years.flatMap(year=>Array.from({length:12},(_,i)=>({year,month:i+1})));
  }
  function layout(reset=false){
   const table=box.querySelector('table');if(!table)return;
   table.style.width='100%';
   if(reset){box.scrollTop=0;box.scrollLeft=0;}
  }
  function resetPosition(){requestAnimationFrame(()=>layout(true));}
  function render(){
   if(host.closest('[hidden]'))return;
   // O acumulado sempre mostra as duas empresas, sem o filtro Unidade / Turno do calendário.
   const data=getData(),months=periods(),units='',groupAllowed=PcpMulti.includes(fields.Grupo.value,'producao'),keys=['10','111'],sums=new Map(),dailyRows=new Map(),weights=new Map();
   const pendingSources=['mediaStatus','turnosMediaStatus','turnosPesoStatus','paradasStatus','pesoStatus','turnosStatus','targetsStatus'].some(key=>data[key]==='loading');
   status.hidden=data.status!=='loading'&&data.status!=='error'&&data.turnosStatus!=='error'&&!pendingSources;
   if(data.status==='ready'&&groupAllowed&&data.limit){
    for(const row of data.rows){
     if(row.data>data.limit||row.quantidade_cabecas==null||!Number.isFinite(row.quantidade_cabecas))continue;
     const key=row.empresa_codigo+'|'+row.data.slice(0,7);sums.set(key,(sums.get(key)??0)+row.quantidade_cabecas);
     if(!dailyRows.has(key))dailyRows.set(key,[]);dailyRows.get(key).push(row);
    }
    for(const row of data.pesos||[]){
     if(row.data>data.limit||!Number.isFinite(row.peso_vivo))continue;
     const key=row.empresa_codigo+'|'+row.data.slice(0,7);weights.set(key,(weights.get(key)??0)+row.peso_vivo);
    }
    // Detalhe por turno independente dos totais consolidados do diário comum.
    for(const row of data.turnosRows||[]){
     if(row.data>data.limit||row.empresa_codigo!=='10')continue;
     for(const turn of ['1','2']){
      const value=row.turnos?.[turn];if(!Number.isFinite(value))continue;
      const key=turn+'|'+row.data.slice(0,7);sums.set(key,(sums.get(key)??0)+value);
      if(!dailyRows.has(key))dailyRows.set(key,[]);
      dailyRows.get(key).push({...row,quantidade_cabecas:value});
     }
    }
    for(const row of data.turnosPesos||[]){
     if(row.data>data.limit||row.empresa_codigo!=='10')continue;
     for(const turn of ['1','2']){
      const value=row.turnos?.[turn];if(!Number.isFinite(value))continue;
      const key=turn+'|'+row.data.slice(0,7);weights.set(key,(weights.get(key)??0)+value);
     }
    }
   }
   status.textContent=!groupAllowed?'Aves pertencem ao grupo Produção e perdas.':data.status==='loading'?'Consultando acumulados mensais…':data.status==='error'?'Não foi possível consultar o acumulado mensal. Clique em Produtividade para tentar novamente.':'Totais de aves por mês'+(data.limit?' · até '+data.limit.split('-').reverse().join('/')+' (D−1)':'')+'. Mês, Dia e Semana cheia não alteram esta tabela. Role verticalmente para consultar os meses de janeiro a dezembro.';
   if(data.status==='ready'&&pendingSources)status.textContent='Dados recebidos disponíveis. Carregando os demais indicadores…';
   if(data.status==='ready'&&data.turnosStatus==='error')status.textContent='Não foi possível consultar os turnos da Ave Nova. Os totais consolidados permanecem disponíveis.';
   if(data.eficiencia?.status==='error'){status.hidden=false;status.textContent+=' '+data.eficiencia.error;}
   const signature=months.map(p=>p.year+'-'+p.month).join(','),reset=signature!==lastPeriods;lastPeriods=signature;
   if(!months.length){box.innerHTML='<p class="pcp-report-notice">Sem meses disponíveis para o ano selecionado.</p>';lastHTML='';return;}
   function summary(code,periods){
    const entries=periods.map(period=>code+'|'+period),rows=entries.flatMap(key=>dailyRows.get(key)||[]);
    const sum=map=>{const values=entries.map(key=>map.get(key)).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0):null;};
    const stops=productivityStopsPeriod(data,periods,code);
    const meanRows=rows.filter(r=>r.quantidade_cabecas>0),meanValues=meanRows.map(r=>({count:r.quantidade_cabecas,mean:(['1','2'].includes(code)?data.turnosMedias||[]:data.medias||[]).find(m=>m.data===r.data&&(['1','2'].includes(code)?m._turn===code:m.empresa_codigo===code))?.quantidade_cabecas})),meanCount=meanValues.reduce((n,r)=>n+r.count,0),mean=meanCount&&meanValues.every(r=>Number.isFinite(r.mean))?meanValues.reduce((n,r)=>n+r.mean*r.count,0)/meanCount:null;
    const covered=data.status==='ready'&&groupAllowed&&data.limit&&(!['1','2'].includes(code)||data.turnosStatus!=='error'&&data.turnosStatus!=='loading')&&periods.some(period=>period+'-01'<=data.limit),value=sum(sums)??(covered?0:null);

    return {efficiency:['1','2'].includes(code)?undefined:productivityEfficiency.total(data.eficiencia?.rows,{companies:[code],periods,limit:data.limit}),value,weight:sum(weights),mean,stops,meanStatus:['1','2'].includes(code)?data.turnosMediaStatus:data.mediaStatus,weightStatus:['1','2'].includes(code)?data.turnosPesoStatus:data.pesoStatus,rating:covered?productivityTargets.grade(code==='1'||code==='2'?'10':code,rows,data.metas||[],code==='1'||code==='2'?code:units,{turnosRows:data.turnosRows,turnosStatus:data.turnosStatus,limit:data.limit}):productivityTargets.rating(0,null)};
   }
   function combined(items){
    const sum=field=>{const values=items.map(item=>item[field]).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0):null;};
    const actual=items.filter(item=>Number.isFinite(item.value)),value=sum('value');
    const meta=actual.length&&actual.every(item=>Number.isFinite(item.rating.meta))?actual.reduce((total,item)=>total+item.rating.meta,0):null;
    const stops={...productivityStopsTotal(items.map(item=>item.stops||{})),periods:items[0]?.stops?.periods||[],view:'geral'};
    const produced=actual.filter(i=>i.value>0),mean=produced.length&&produced.every(i=>Number.isFinite(i.mean))&&value>0?produced.reduce((n,i)=>n+i.mean*i.value,0)/value:null;
    return {efficiency:productivityEfficiency.combine(items.map(item=>item.efficiency)),value,weight:sum('weight'),mean,stops,meanStatus:items.some(item=>item.meanStatus==='error')?'error':'ready',weightStatus:items.some(item=>item.weightStatus==='error')?'error':'ready',rating:productivityTargets.rating(value,meta)};
   }
   function cellMarkup({value,weight,mean,rating,stops,meanStatus,weightStatus,efficiency}){
    const quantity=value==null?'—':'<strong'+(rating.className?' class="'+rating.className+'" title="Meta: '+esc(rating.meta.toLocaleString('pt-BR'))+' aves"':'')+'>'+esc(value.toLocaleString('pt-BR',{maximumFractionDigits:6}))+'</strong> <small>'+(value===1?'ave':'aves')+'</small>';
    const stopsHTML=stops?.periods?.length?'<button type="button" class="cg-monthly-stops" data-cg-stop="'+stops.view+'" data-cg-date="'+stops.periods[0]+'" data-cg-monthly="true" data-cg-periods="'+stops.periods.join(',')+'" title="Ver resumo e ocorrências de paradas'+(stops.partial?' · Soma dos dados disponíveis; há períodos ou unidades sem valor informado.':'')+'"><span>Paradas (min)</span><strong'+(stops.minutes==null||!Number.isFinite(stops.target)?'':' class="'+(stops.minutes<=stops.target?'cg-prod-good':'cg-prod-bad')+'"')+'>'+esc(stops.minutes==null?'—':stops.minutes.toLocaleString('pt-BR')+' min')+'</strong></button>':'';
    return productivityWeightMarkup(weight,Number.isFinite(value)&&weightStatus!=='error'&&weightStatus!=='loading')+'<span class="cg-monthly-quantity">'+quantity+'</span>'+productivityReferenceMarkup(value,rating)+(efficiency===undefined?'':productivityEfficiency.markup(efficiency))+productivityMeanMarkup(mean,Number.isFinite(value)&&meanStatus!=='error'&&meanStatus!=='loading')+stopsHTML;
   }
   function cell(item,className='',label=''){
    return '<td data-cg-label="'+esc(label)+'"'+(className?' class="'+className+'"':'')+'>'+cellMarkup(item)+'</td>';
   }
   function aveNovaCell(total,periods){
    return ['1','2'].map(turn=>'<td data-cg-month-turn="'+turn+'" data-cg-label="Ave Nova — '+turn+'º turno">'+cellMarkup(summary(turn,periods))+'</td>').join('')+'<td data-cg-month-an-total data-cg-label="Ave Nova — Total">'+cellMarkup(total)+'</td>';
   }
   const totalColumn=keys.length>1;
   const html='<table class="cg-table cg-monthly-table cg-monthly-pivot cg-monthly-fixed-head"><caption class="cg-production-sr">Acumulado mensal por empresa e turno, total do mês e totais anuais até D−1</caption><colgroup><col class="cg-monthly-month-col"><col><col><col><col><col></colgroup><thead><tr><th scope="col" rowspan="2">Mês</th><th scope="colgroup" colspan="3">Ave Nova</th><th scope="col" rowspan="2" class="cg-monthly-company-single">Real Alimentos</th><th scope="col" rowspan="2" class="cg-monthly-overall-heading">Total Geral</th></tr><tr><th scope="col">1º Turno - AN</th><th scope="col">2º Turno - AN</th><th scope="col">Total</th></tr></thead><tbody>'+months.map(({year,month})=>{
    const period=year+'-'+String(month).padStart(2,'0'),now=currentMonth();
    const name=new Date(Date.UTC(year,month-1,1)).toLocaleDateString('pt-BR',{month:'long',timeZone:'UTC'});
    const rowClass=period===now?' class="cg-monthly-current"':period>now?' class="cg-monthly-future"':'';
    const items=keys.map(code=>summary(code,[period]));
    let html='<tr data-cg-month-period="'+period+'"'+rowClass+'><th scope="row"><span class="cg-monthly-month-number">'+String(month).padStart(2,'0')+'</span><span class="cg-monthly-month-name">'+esc(name)+'</span><small>'+year+'</small></th>'+items.map((item,i)=>keys[i]==='10'?aveNovaCell(item,[period]):cell(item,'',headCompanies[keys[i]])).join('')+(totalColumn?cell(combined(items),'cg-monthly-total','Total do mês'):'')+'</tr>';
    if(month===12){
     const annualPeriods=months.filter(p=>p.year===year).map(p=>p.year+'-'+String(p.month).padStart(2,'0'));
     const annual=keys.map(code=>summary(code,annualPeriods));
     html+='<tr class="cg-monthly-annual" data-cg-total-year="'+year+'"><th scope="row">Total do ano<small>'+year+'</small></th>'+annual.map((item,i)=>keys[i]==='10'?aveNovaCell(item,annualPeriods):cell(item,'',headCompanies[keys[i]])).join('')+(totalColumn?cell(combined(annual),'cg-monthly-grand-total','Total geral do ano'):'')+'</tr>';
    }
    return html;
   }).join('')+'</tbody></table>';
   if(html!==lastHTML){const top=box.scrollTop,left=box.scrollLeft;lastHTML=html;box.innerHTML=html;requestAnimationFrame(()=>{layout(reset);if(!reset){box.scrollTop=top;box.scrollLeft=left;}});}
   else if(reset)resetPosition();
  }
  new ResizeObserver(()=>layout()).observe(box);
  return {render,periods,resetPosition};
 }
 function mount(){
  const productivityOnly=new URLSearchParams(location.search).get('somente')==='produtividade';
  const mobile=PcpMobileScroll.active();
  const filter=document.querySelector('.filter-card');filter.className='card pcp-comparativo-filtros cg-filters cg-yield-filters';
  filter.innerHTML='<div class="pcp-comparativo-filter-head"><h2>Filtros</h2><div><button type="button" id="cgAtualizar" class="button">Atualizar</button><button type="button" id="cgLimpar" class="button">Limpar filtros</button></div></div><div class="cg-filter-grid"><label>Grupo<select id="cgGrupo"><option value="">Todos</option><option value="familias">Famílias e miúdos</option><option value="producao">Produção e perdas</option></select></label><label>Ano<select id="cgAno"></select></label><label>Mês<select id="cgMes">'+Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+new Date(2026,i,1).toLocaleDateString('pt-BR',{month:'long'})+'</option>').join('')+'</select></label><label>Dia<select id="cgDia"><option value="">Todos</option></select></label><label>Unidade<select id="cgUnidade"><option value="">Todas</option><option value="10">Ave Nova</option><option value="1">1º turno - AN</option><option value="2">2º turno - AN</option><option value="111">Real Alimentos</option></select></label></div>';

  const content=document.getElementById('pcpConteudo');content.className='pcp-report-panels';content.innerHTML='<article class="card pcp-report-panel"><header><h2>Indicadores por dia</h2></header><div id="cgDiario" class="cg-scroll"></div></article><article class="card pcp-report-panel"><header><h2>Acumulado mensal</h2><div hidden><p>Razões calculadas pelos pesos acumulados até D−1. A seleção de dia limita o quadro diário; o acumulado mantém o mês escolhido.</p><p>Condenação: menor ou igual à meta. Demais indicadores: maior ou igual à meta. Ausência de base é apresentada como —.</p></div></header><div id="cgMensal" class="cg-scroll"></div></article>';
  const ids=['Ano','Mes','Dia','Unidade','Grupo'],fields=Object.fromEntries(ids.map(k=>[k,document.getElementById('cg'+k)]));let data=null,generation=0,controller,loading=false;
  const monthFilter=createProductivityMonthFilter(fields.Mes);
  const unitFilter=createProductivityUnitFilter(fields.Unidade);
  const groupFilter=createProductivityGroupFilter(fields.Grupo);
  let headsState={status:'idle',rows:[]},headsKey='',headsGeneration=0,headsController=null;
  let monthlyState={status:'idle',rows:[]},monthlyKey='',monthlyGeneration=0,monthlyController=null;
  let efficiencyState={status:'idle',rows:[]},efficiencyKey='',efficiencyGeneration=0;
  const indicatorWeekFilter=document.createElement('label');indicatorWeekFilter.className='cg-production-week-filter';indicatorWeekFilter.hidden=true;
  indicatorWeekFilter.innerHTML='<input type="checkbox" id="cgSemanaCheia"><span>Semana cheia</span>';
  fields.SemanaCheia=indicatorWeekFilter.querySelector('input');
  fields.SemanaCheia.onchange=()=>{if(window.PortalFilterUI?.defer(()=>{refreshHeads(true);productivity.render();},1))return;refreshHeads(true);productivity.render();};
  const yieldPanels=[...content.children];
  const productivity=createProductivityCalendar(content,fields,({year,month})=>{
   fields.Ano.value=String(year);fields.Mes.value=String(month);fields.Dia.value='';load();
  },()=>loading,()=>({...headsState,eficiencia:efficiencyState}),productivityOnly?null:date=>openYieldForDay(date),()=>data);
  const monthly=createProductivityMonthly(productivity.monthlyHost,fields,()=>({...monthlyState,eficiencia:efficiencyState}));
  let indicatorMode=productivityOnly?'produtividade':'rendimento',yieldDayFilter=null;
  function selectIndicatorMode(mode,selection=null){
   if(productivityOnly&&mode!=='produtividade')return;
   indicatorMode=mode;
   filter.classList.toggle('cg-productivity-filters',mode==='produtividade');
   filter.classList.toggle('cg-yield-filters',mode==='rendimento');
   layoutIndicatorMode(mode);
   const monthChanged=monthFilter.sync(mode);
   unitFilter.sync(mode);
   groupFilter.sync(mode);
   if(selection){
    fields.Ano.value=selection.date.slice(0,4);fields.Mes.value=String(Number(selection.date.slice(5,7)));
    fields.Unidade.value=selection.units;fields.Grupo.value='';fields.Dia.value=selection.date;
    yieldDayFilter=selection.date;
   }
   if(mode==='produtividade'&&monthChanged)fields.Dia.value='';
   for(const panel of yieldPanels)panel.hidden=mode==='produtividade';
   indicatorWeekFilter.hidden=mode!=='produtividade';
   productivity.root.hidden=mode!=='produtividade';productivity.render();
   if(mode==='rendimento'){load();requestAnimationFrame(scrollTablesToLatest);}
   else{if(monthChanged)load();else{refreshHeads(true);refreshMonthly(true);}monthly.resetPosition();}
  }
  const indicatorFlags=PcpPeriodFlags.create('cgTipoIndicador',indicatorMode,selectIndicatorMode,[['rendimento','Rendimento'],['produtividade','Produtividade']]);
  indicatorFlags.id='cgTipoIndicador';
  function openYieldForDay(date){
   const selection={date,units:productivitySelection(fields.Unidade.value).join(',')||'10'};
   indicatorFlags.dataset.selection='rendimento';
   for(const radio of indicatorFlags.querySelectorAll('input'))radio.checked=radio.value==='rendimento';
   selectIndicatorMode('rendimento',selection);
   filter.scrollIntoView({block:'start'});
  }
  indicatorFlags.setAttribute('aria-label','Tipo de indicador');
  indicatorFlags.querySelector('legend').textContent='Tipo de indicador';
  const indicatorToolbar=document.createElement('div');
  indicatorToolbar.className='cg-filter-actions';
  indicatorToolbar.append(indicatorWeekFilter);
  const filterRow=document.createElement('div');filterRow.className='cg-filter-row';filterRow.hidden=true;
  const originalFilterGrid=filter.querySelector('.cg-filter-grid'),originalFilterActions=filter.querySelector('.pcp-comparativo-filter-head>div');
  // Mantém a estrutura e o botão Atualizar oficiais em Rendimento.
  originalFilterActions.insertBefore(indicatorFlags,document.getElementById('cgLimpar'));filter.append(filterRow);
  function layoutIndicatorMode(mode){
   const production=mode==='produtividade';
   document.getElementById('cgAtualizar').hidden=production;
   if(production){
    filterRow.append(originalFilterGrid,indicatorToolbar);indicatorToolbar.append(indicatorFlags);
   }else{
    filter.insertBefore(originalFilterGrid,filterRow);originalFilterActions.insertBefore(indicatorFlags,document.getElementById('cgLimpar'));
   }
   filterRow.hidden=!production;
  }
  async function refreshEfficiency(){
   if(indicatorMode!=='produtividade'||!data?.data_limite)return;
   const limit=data.data_limite,periods=[...productivity.periods(),...monthly.periods()];
   const years=[...new Set(periods.flatMap(p=>productionMonth(p.year,p.month,!!fields.SemanaCheia?.checked).dates.filter(Boolean).map(date=>date.slice(0,4))))].sort();
   const key=JSON.stringify([years,limit]);
   if(efficiencyKey===key&&efficiencyState.status!=='error')return;
   efficiencyKey=key;const id=++efficiencyGeneration;
   efficiencyState={status:'loading',rows:[]};
   try{
    const rows=await productivityEfficiency.load(apiGet,years,limit);
    if(id!==efficiencyGeneration)return;
    efficiencyState={status:'ready',rows};
   }catch(error){
    if(id!==efficiencyGeneration)return;
    efficiencyState={status:'error',rows:[],error:'Não foi possível consultar a eficiência. '+error.message};
   }finally{if(id===efficiencyGeneration){productivity.render();monthly.render();}}
  }
  async function refreshHeads(force=false){
   if(indicatorMode!=='produtividade'){
    if(headsController){headsGeneration++;headsController.abort();headsController=null;}
    headsKey='';headsState={status:'idle',rows:[]};
    return;
   }
   const limit=data?.data_limite;
   if(!limit){
    if(headsController){headsGeneration++;headsController.abort();headsController=null;}
    headsKey='';headsState={status:loading?'loading':'error',rows:[]};productivity.render();return;
   }
   refreshEfficiency();
   const periods=productivity.periods(),units=fields.Unidade.value,fullWeek=!!fields.SemanaCheia?.checked,key=JSON.stringify([periods,units,fullWeek,limit]);
   if(!force&&headsKey===key)return;
   headsKey=key;const id=++headsGeneration;headsController?.abort();headsController=new AbortController();
   headsState={status:'loading',rows:[],medias:[],metas:[],pesos:[],limit,mediaStatus:'loading',pesoStatus:'loading',targetsStatus:'loading'};productivity.render();
   try{
    const observe=(promise,ready,failed)=>Promise.resolve(promise).then(value=>{if(id===headsGeneration){Object.assign(headsState,ready(value));productivity.render();}return value;},error=>{if(id===headsGeneration){Object.assign(headsState,failed);productivity.render();}throw error;});
    const evidenceUnits=selectedHeadCompanies(units).includes('10')?(selectedHeadCompanies(units).includes('111')?'10,111':'10'):units;
    const [production,targets,weight,means]=await Promise.allSettled([
     observe(productivityHeads.load(apiGet,periods,evidenceUnits,headsController.signal,fullWeek,limit),rows=>{const turns=selectedHeadTurns(units,'10');return {status:'ready',rows:rows.map(row=>row.empresa_codigo==='10'&&turns.length===1?{...row,quantidade_cabecas:row.turnos?.[turns[0]]??0}:row)};},{status:'error',rows:[]}),
     observe(productivityTargets.load(apiGet,periods,headsController.signal,fullWeek,limit),metas=>({metas,targetsStatus:'ready'}),{metas:[],targetsStatus:'error'}),
     observe(productivityWeight.load(apiGet,periods,units,headsController.signal,fullWeek,limit),pesos=>({pesos,pesoStatus:'ready'}),{pesos:[],pesoStatus:'error'}),
     observe(productivityHeads.load(apiGet,periods,units,headsController.signal,fullWeek,limit,'diario','Peso Médio'),medias=>({medias,mediaStatus:'ready'}),{medias:[],mediaStatus:'error'})
    ]);
    if(production.status==='rejected')throw production.reason;
    if(id!==headsGeneration)return;
    const selectedTurn=selectedHeadTurns(units,'10'),rows=production.value.map(row=>row.empresa_codigo==='10'&&selectedTurn.length===1?{...row,quantidade_cabecas:row.turnos?.[selectedTurn[0]]??0}:row);
    headsState={status:'ready',medias:means.status==='fulfilled'?means.value:[],rows,mediaStatus:means.status==='fulfilled'?'ready':'error',metas:targets.status==='fulfilled'?targets.value:[],pesos:weight.status==='fulfilled'?weight.value:[],pesoStatus:weight.status==='fulfilled'?'ready':'error',limit};
   }catch(e){
    if(id!==headsGeneration)return;
    headsState={status:'error',rows:[],limit};
   }finally{if(id===headsGeneration){headsController=null;productivity.render();}}
  }
  async function refreshMonthly(force=false){
   const limit=data?.data_limite;
   if(indicatorMode!=='produtividade'||!PcpMulti.includes(fields.Grupo.value,'producao')||!limit){
    if(monthlyController){monthlyGeneration++;monthlyController.abort();monthlyController=null;}
    monthlyKey='';monthlyState={status:limit?'idle':loading?'loading':'error',rows:[],limit};monthly.render();return;
   }
   // Consolidado anual das duas empresas; Unidade / Turno só controla o calendário.
   refreshEfficiency();
   const periods=monthly.periods(),units='',key=JSON.stringify([periods,units,limit]);
   if(!force&&monthlyKey===key){monthly.render();return;}
   monthlyKey=key;const id=++monthlyGeneration;monthlyController?.abort();monthlyController=new AbortController();
   monthlyState={status:'loading',rows:[],medias:[],metas:[],pesos:[],turnosRows:[],turnosPesos:[],turnosMedias:[],paradas:[],paradasDias:[],limit,mediaStatus:'loading',turnosMediaStatus:'loading',turnosPesoStatus:'loading',paradasStatus:'loading',pesoStatus:'loading',turnosStatus:'loading',targetsStatus:'loading'};monthly.render();
   try{
    const observe=(promise,ready,failed)=>Promise.resolve(promise).then(value=>{if(id===monthlyGeneration){Object.assign(monthlyState,ready(value));monthly.render();}return value;},error=>{if(id===monthlyGeneration){Object.assign(monthlyState,failed);monthly.render();}throw error;});
    const [production,targets,weight,turns,turnWeights,stops,means,turnMeans]=await Promise.allSettled([observe(productivityHeads.load(apiGet,periods,units,monthlyController.signal,false,limit,'diario'),rows=>({status:'ready',rows}),{status:'error',rows:[]}),observe(productivityTargets.load(apiGet,periods,monthlyController.signal,false,limit),metas=>({metas,targetsStatus:'ready'}),{metas:[],targetsStatus:'error'}),observe(productivityWeight.load(apiGet,periods,units,monthlyController.signal,false,limit,'diario'),pesos=>({pesos,pesoStatus:'ready'}),{pesos:[],pesoStatus:'error'}),observe(productivityHeads.load(apiGet,periods,'10',monthlyController.signal,false,limit),turnosRows=>({turnosRows,turnosStatus:'ready'}),{turnosRows:[],turnosStatus:'error'}),observe(productivityWeight.load(apiGet,periods,'10',monthlyController.signal,false,limit),turnosPesos=>({turnosPesos,turnosPesoStatus:'ready'}),{turnosPesos:[],turnosPesoStatus:'error'}),observe(apiGet('/api/pcp/comparativo/cirurgico-geral',{ano:[...new Set(periods.map(p=>p.year))].join(','),mes:'1,2,3,4,5,6,7,8,9,10,11,12'},{silent:true,signal:monthlyController.signal}),value=>({paradas:value.mensal,paradasDias:value.dias||[],paradasStatus:'ready'}),{paradas:[],paradasDias:[],paradasStatus:'error'}),observe(productivityHeads.load(apiGet,periods,units,monthlyController.signal,false,limit,'diario','Peso Médio'),medias=>({medias,mediaStatus:'ready'}),{medias:[],mediaStatus:'error'}),observe(Promise.all(['1','2'].map(async turn=>(await productivityHeads.load(apiGet,periods,turn,monthlyController.signal,false,limit,'diario','Peso Médio')).map(row=>({...row,_turn:turn})))).then(rows=>rows.flat()),turnosMedias=>({turnosMedias,turnosMediaStatus:'ready'}),{turnosMedias:[],turnosMediaStatus:'error'})]);
    if(production.status==='rejected')throw production.reason;
    if(id!==monthlyGeneration)return;
    monthlyState={status:'ready',mediaStatus:means.status==='fulfilled'?'ready':'error',turnosMediaStatus:turnMeans.status==='fulfilled'?'ready':'error',turnosPesoStatus:turnWeights.status==='fulfilled'?'ready':'error',paradasStatus:stops.status==='fulfilled'?'ready':'error',medias:means.status==='fulfilled'?means.value:[],turnosMedias:turnMeans.status==='fulfilled'?turnMeans.value:[],paradas:stops.status==='fulfilled'?stops.value.mensal:[],paradasDias:stops.status==='fulfilled'?(stops.value.dias||[]):[],rows:production.value,metas:targets.status==='fulfilled'?targets.value:[],pesos:weight.status==='fulfilled'?weight.value:[],pesoStatus:weight.status==='fulfilled'?'ready':'error',turnosRows:turns.status==='fulfilled'?turns.value:[],turnosPesos:turnWeights.status==='fulfilled'?turnWeights.value:[],turnosStatus:turns.status==='fulfilled'?'ready':'error',limit};
   }catch(e){
    if(id!==monthlyGeneration)return;
    monthlyState={status:'error',rows:[],limit};
   }finally{if(id===monthlyGeneration){monthlyController=null;monthly.render();}}
  }
  const dialog=document.createElement('dialog');dialog.className='cg-dialog';dialog.setAttribute('aria-labelledby','cgGraficoTitulo');dialog.innerHTML='<header class="cg-dialog-header"><div><h2 id="cgGraficoTitulo"></h2><p id="cgGraficoContexto"></p></div><div class="cg-dialog-actions"><button type="button" class="button" id="cgMaximizar" aria-pressed="false">Maximizar</button><button type="button" class="button cg-dialog-close">Fechar</button></div></header><div class="cg-chart-filters"><input type="hidden" id="cgGraficoModo" value="dias"><div id="cgCampoDias"><span>Dias · seleção múltipla</span><div id="cgGraficoDias" class="checkbox-multiselect"></div></div><div id="cgCampoSemanas" class="hidden"><span>Semanas · seleção múltipla</span><div id="cgGraficoSemanas" class="checkbox-multiselect"></div></div><div id="cgCampoUnidades"><span>Unidades · seleção múltipla</span><div id="cgGraficoUnidades" class="checkbox-multiselect"></div></div><button type="button" id="cgGraficoLimpar" class="button">Limpar seleção</button></div><div id="cgGraficoLinhas" class="cg-line-chart" aria-label="Evolução diária do indicador"></div>';document.body.append(dialog);
  const chartEl=dialog.querySelector('.cg-line-chart');let lineChart=null,activeIndicator=null,graphPeriod='',graphUnit='',referenceVisible=true,drilledWeek=null,savedDays=null,visibleWeekRows=[],mobileLinePeriod='';
  const graphFields=[{id:'cgGraficoDias',apiKey:'dias',multi:true,search:true},{id:'cgGraficoSemanas',apiKey:'semanas',multi:true,search:true},{id:'cgGraficoUnidades',apiKey:'unidades',multi:true,search:true}],graphMode=dialog.querySelector('#cgGraficoModo');
  const graphFilters=new FilterController({fields:graphFields,includeDependentRefresh:false,onChange:()=>renderLine()});graphFilters.register();
  function syncLineFilters(){
   if(graphUnit!==fields.Unidade.value||!graphFilters.getState(graphFields[2]).options.length){graphUnit=fields.Unidade.value;graphFilters.renderMultiOptions(graphFields[2],Object.entries(cols).map(([value,label])=>({value,label})),selectedColumns());}
   const period=data.ano+'-'+data.mes+'-'+fields.Dia.value,reset=period!==graphPeriod;if(reset){drilledWeek=null;savedDays=null;}graphPeriod=period;
   graphFilters.renderMultiOptions(graphFields[0],data.dias.map(d=>({value:d.data,label:d.data.split('-').reverse().join('/')})),reset?(PcpMulti.values(fields.Dia.value)):undefined);
   graphFilters.renderMultiOptions(graphFields[1],(data.semanal||[]).map(w=>({value:w.chave,label:w.ano+' · Semana '+w.semana+' ('+w.inicio.slice(8)+'/'+w.inicio.slice(5,7)+' a '+w.fim.slice(8)+'/'+w.fim.slice(5,7)+')'})),reset?(fields.Dia.value?(data.semanal||[]).filter(w=>w.dias.some(d=>PcpMulti.includes(fields.Dia.value,d))).map(w=>w.chave):[]):undefined);
  }
  const periodFlags=PcpPeriodFlags.create('periodoCirurgico','dia',mode=>{clearDrill();graphMode.value=mode==='dia'?'dias':'semanas';graphMode.onchange();});periodFlags.classList.add('cg-period-flags');dialog.querySelector('.cg-chart-filters').append(periodFlags);
  function clearDrill(){drilledWeek=null;if(savedDays){graphFilters.renderMultiOptions(graphFields[0],graphFilters.getState(graphFields[0]).options,savedDays);savedDays=null;}}
  const drillBar=PcpWeekDrill.bar(()=>{clearDrill();graphMode.value='semanas';PcpWeekDrill.flags(periodFlags,'semana');graphMode.onchange();});dialog.insertBefore(drillBar.element,chartEl);
  graphMode.onchange=()=>{graphFilters.closeAll();dialog.querySelector('#cgCampoDias').classList.toggle('hidden',graphMode.value!=='dias');dialog.querySelector('#cgCampoSemanas').classList.toggle('hidden',graphMode.value!=='semanas');renderLine();};
  dialog.querySelector('#cgGraficoLimpar').onclick=()=>{clearDrill();for(const f of graphFields){graphFilters.renderMultiOptions(f,graphFilters.getState(f).options,f.apiKey==='unidades'?selectedColumns():[]);}graphFilters.closeAll();renderLine();};
  function selectedColumns(){const selected=PcpMulti.values(fields.Unidade.value);return selected.length?Object.keys(cols).filter(k=>selected.includes(k)):Object.keys(cols);}
  function renderLine(){
   if(!data||!dialog.open||activeIndicator==null)return;const indicator=data.indicadores.find(r=>r.ordem===activeIndicator);if(!indicator)return;const format=v=>indicatorValue(v,indicator),hasTarget=indicator.meta!=null,referenceName=PcpAnnualHistory.referenceLabel(indicator);
   const weekly=graphMode.value==='semanas',selected=graphFilters.values()[weekly?'semanas':'dias']||[],rows=(weekly?(data.semanal||[]):data.dias).filter(d=>(!selected.length||selected.includes(weekly?d.chave:d.data))&&(weekly||!drilledWeek||PcpWeekDrill.key(d.data)===drilledWeek)),keys=Object.keys(cols).filter(k=>!graphFilters.values().unidades||graphFilters.values().unidades.includes(k)),palette={'1':'#7961ad','2':'#359b91','10':'#168cff','111':'#ed1515'};
   visibleWeekRows=weekly?rows:[];drillBar.update(weekly,drilledWeek);
   dialog.querySelector('#cgGraficoTitulo').textContent=indicator.nome;
   dialog.querySelector('#cgGraficoContexto').textContent=(weekly?'Evolução semanal · ':'Evolução diária · ')+([...fields.Mes.selectedOptions].map(o=>o.textContent).join(', ')||'Todos os meses')+'/'+(fields.Ano.value||'Todos os anos')+' · '+referenceName+': '+format(indicator.meta)+(!hasTarget?' · Meta a definir':indicator.ordem===11||indicator.sentido==='menor'?' · Menor ou igual é favorável':' · Maior ou igual é favorável')+(weekly?' · Semanas dentro do mês selecionado':'');
   if(!lineChart){lineChart=echarts.init(chartEl);lineChart.on('legendselectchanged',event=>{referenceVisible=event.selected[PcpAnnualHistory.referenceLabel(data.indicadores.find(r=>r.ordem===activeIndicator))]!==false;const chosen=Object.keys(cols).filter(k=>event.selected[cols[k]]!==false);if(chosen.length){graphFilters.renderMultiOptions(graphFields[2],graphFilters.getState(graphFields[2]).options,chosen);}renderLine();});PcpWeekDrill.bind(lineChart,()=>graphMode.value==='semanas',()=>visibleWeekRows,row=>{savedDays=graphFilters.values().dias||[];drilledWeek=row.chave;graphFilters.renderMultiOptions(graphFields[0],graphFilters.getState(graphFields[0]).options,row.dias.map(String));graphMode.value='dias';PcpWeekDrill.flags(periodFlags,'dia');graphMode.onchange();},()=>{if(drilledWeek)drillBar.back();});}lineChart.resize();
   const width=chartEl.clientWidth,height=chartEl.clientHeight,top=68,bottom=68,plotHeight=Math.max(100,height-top-bottom),values=rows.flatMap(d=>keys.map(k=>d.valores[k]?.[indicator.ordem-1])).filter(v=>v!=null&&Number.isFinite(v));
   const low=Math.min(...(hasTarget?[indicator.meta]:values.length?values:[0]),...values),high=Math.max(...(hasTarget?[indicator.meta]:values.length?values:[0]),...values),span=Math.max(high-low,Math.abs(high)*.04,.0001),minimum=low-span*.23,maximum=high+span*.23;
   // Reserva uma posição para cada rótulo, mesmo quando os pontos coincidem.
   const slots=rows.map(d=>{
    const positions=keys.map(k=>({key:k,value:d.valores[k]?.[indicator.ordem-1]})).filter(p=>p.value!=null).map(p=>({...p,y:top+(maximum-p.value)/(maximum-minimum)*plotHeight-15})).sort((a,b)=>a.y-b.y);
    positions.forEach((p,i)=>{p.y=Math.max(top+12,p.y,i?positions[i-1].y+22:0);});
    for(let i=positions.length-1;i>=0;i--)positions[i].y=Math.min(positions[i].y,top+plotHeight-12,i<positions.length-1?positions[i+1].y-22:Infinity);
    return Object.fromEntries(positions.map(p=>[p.key,p.y]));
   });
   const series=Object.keys(cols).map(k=>({name:cols[k],type:'line',showSymbol:true,symbol:'circle',symbolSize:6,connectNulls:false,zlevel:0,itemStyle:{color:palette[k]},lineStyle:{width:2},data:rows.map(d=>d.valores[k]?.[indicator.ordem-1]??null)}));
   if(hasTarget)series.push({name:referenceName,type:'line',symbol:'none',zlevel:0,itemStyle:{color:'#292929'},lineStyle:{color:'#292929',type:'dashed',width:2},data:rows.map(()=>indicator.meta)});
   // Camada exclusiva acima de todas as linhas: nenhum rótulo fica encoberto.
   keys.forEach(k=>series.push({name:cols[k],type:'scatter',symbolSize:0,silent:true,zlevel:3,tooltip:{show:false},data:rows.map(d=>d.valores[k]?.[indicator.ordem-1]??null),label:{show:true,color:'#252525',fontSize:10,backgroundColor:'#fff',borderColor:palette[k],borderWidth:1,padding:[3,4],borderRadius:2,formatter:p=>p.value==null?'':format(p.value)},labelLayout:p=>({x:Math.max(96,Math.min(width-38,p.rect.x)),y:slots[p.dataIndex]?.[k]??top+12,align:'center',verticalAlign:'middle',hideOverlap:false})}));
   const capacity=Math.max(2,Math.floor((width-120)/76)),zoom=rows.length>capacity;
   const period=indicator.ordem+'|'+weekly+'|'+rows.map(d=>weekly?d.chave:d.data).join('|'),mobileZoom=mobile?PcpMobileScroll.config(lineChart,rows.length,mobileLinePeriod!==period,{left:70,right:40,filterMode:'filter'}):[];mobileLinePeriod=period;
   lineChart.setOption({animation:false,legend:{top:8,left:12,right:12,type:'scroll',selectedMode:'multiple',selected:{...Object.fromEntries(Object.keys(cols).map(k=>[cols[k],keys.includes(k)])),[referenceName]:referenceVisible},data:[...Object.values(cols),...(hasTarget?[referenceName]:[])],textStyle:{fontSize:11}},tooltip:{show:!mobile,triggerOn:mobile?'none':'mousemove|click',trigger:'axis',axisPointer:{show:!mobile},formatter:params=>'<b>'+esc(params[0]?.axisValueLabel||'')+'</b><br>'+params.filter(p=>p.seriesType==='line').map(p=>p.marker+esc(p.seriesName)+': '+esc(format(p.value))).join('<br>')},grid:{left:70,right:40,top,bottom},xAxis:{type:'category',triggerEvent:true,boundaryGap:false,data:rows.map(d=>weekly?'Sem. '+d.semana:d.data.slice(8)+'/'+d.data.slice(5,7)),axisLabel:{fontSize:11,margin:14,cursor:weekly||drilledWeek?'pointer':'default'},axisTick:{show:false}},yAxis:{type:'value',min:minimum,max:maximum,axisLabel:{fontSize:11,formatter:v=>format(v)},splitLine:{lineStyle:{type:'dotted',color:'#e6ddd7'}}},dataZoom:mobile?mobileZoom:zoom?[{type:'inside',startValue:0,endValue:capacity-1,filterMode:'filter'},{type:'slider',height:18,bottom:8,startValue:0,endValue:capacity-1,filterMode:'filter'}]:[],series,graphic:!values.length?[{type:'text',left:'center',top:'middle',style:{text:'Sem dados do indicador para os filtros selecionados.',fill:'#756d68',fontSize:12}}]:[]},{notMerge:true});
   chartEl.setAttribute('aria-label',(weekly?'Evolução semanal de ':'Evolução diária de ')+indicator.nome);

  }
  const balancaDetails=PcpBalanca.create(apiGet);
  const carregamentoDetails=PcpCarregamento.create(apiGet);
  function sourceDates(dates){
   return [...new Set(dates.flatMap(d=>(data.dias.find(b=>b.data===d)?.datas_origem)||[d]))].sort();
  }
  function detailDates(period,monthly=false){
   if(monthly){
    if(!period)return [...new Set(data.mensal.flatMap(b=>detailDates(b.mes,true)))].sort();
    const days=[],last=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10);
    for(let d=new Date(period+'-01T12:00:00Z');d.toISOString().slice(0,10)<=last;d.setUTCDate(d.getUTCDate()+1)){
     const day=d.toISOString().slice(0,10);if(day>data.data_limite)break;
     if(d.getUTCDay()===0)continue;
     if(d.getUTCDay()===1){const sun=new Date(d);sun.setUTCDate(sun.getUTCDate()-1);days.push(sun.toISOString().slice(0,10));}days.push(day);
    }
    return [...new Set(days)].sort();
   }
   return sourceDates(period?[period]:data.dias.filter(d=>PcpMulti.includes(fields.Dia.value,d.data)).map(d=>d.data));
  }
  function sourceQuery(dates){return {ano:[...new Set(dates.map(d=>d.slice(0,4)))].join(','),mes:[...new Set(dates.map(d=>String(Number(d.slice(5,7)))))].join(','),dias:dates.join(',')};}
  function openBalanca(period,monthly=false,unit,tempo=false){
   const dates=tempo&&!monthly&&period?[period]:detailDates(period,monthly);
   if(!dates.length)return;dates.sort();
   const inicio=dates[0],fim=dates.at(-1);
   const selected=unit?[unit]:selectedColumns().filter(k=>['10','111'].includes(k));(tempo?carregamentoDetails:balancaDetails).open({inicio,fim,dias:dates.join(','),unidade:selected.join(',')||'10,111',...(tempo?{visao:monthly?'mes':'dia'}:{})});
  }
  function openIndustrialReturns(period,monthly=false,unit){
   const units=unit?[unit]:[...new Set(selectedColumns().map(k=>['1','2'].includes(k)?'10':k).filter(k=>['10','111'].includes(k)))];
   if(!units.length)return;
   const url=new URL('../bi-Logistica/index.html',location.href),q=url.searchParams;
   q.set('relatorio','devolucoes');q.set('setor','Industria');q.set('periodo',monthly?'mes':'dia');
   for(const u of units)if(['10','111'].includes(u))q.append('unidade',u);
   if(period){
    if(monthly){q.append('ano',period.slice(0,4));q.append('mes',String(Number(period.slice(5,7))));}
    else{q.set('inicio',period);q.set('fim',period);}
   }else{
    for(const y of PcpMulti.values(fields.Ano.value||data.ano))q.append('ano',y);
    for(const m of PcpMulti.values(fields.Mes.value||data.mes))q.append('mes',String(Number(m)));
    const ds=PcpMulti.values(fields.Dia.value).sort();
    if(!monthly&&ds.length){q.set('inicio',ds[0]);q.set('fim',ds.at(-1));}
   }
   location.href=url.href;
  }
  const stopDetails=PcpParadas.create(apiGet);
  const annualHistory=PcpAnnualHistory.create(apiGet);
  const condDetails=PcpCondenacoes.create(apiGet);
  function sourceDetailQuery(overrides={}){
   if(overrides.dias)return sourceQuery(sourceDates(overrides.dias.split(',')));
   const period=overrides.ano&&overrides.mes&&!overrides.mes.includes(',')?overrides.ano+'-'+String(overrides.mes).padStart(2,'0'):undefined;
   return sourceQuery(detailDates(period,!!period));
  }
  function openCond(overrides={}){
   const selected=selectedColumns();condDetails.open({visao:selected.length===1?selected[0]:'geral',...overrides,...sourceDetailQuery(overrides)});
  }
  function productivityStopDetailReference(cell){
   if(!cell.closest('#cgProdutividade'))return null;
   const periods=cell.dataset.cgPeriods?.split(','),dates=periods?null:(cell.dataset.cgDates||cell.dataset.cgDate).split(',');
   const snapshot=periods?monthlyState:{...headsState,rows:[...headsState.rows,...(monthlyState.rows||[])],turnosRows:[...headsState.rows,...(monthlyState.turnosRows||[])],paradasDias:data?.dias||[]};
   return view=>productivityStopsReference(snapshot,{dates,periods},view);
  }
  function openStops(overrides={}){
   const selected=selectedColumns(),query={ano:data.ano,mes:data.mes,dias:fields.Dia.value,visao:selected.length===1?selected[0]:'geral',...overrides};
   stopDetails.open(indicatorMode==='rendimento'?{...query,...sourceDetailQuery(overrides)}:query);
  }
  function openPlan(period,monthly,unit){
   const q=new URLSearchParams({relatorio:'g6',somente:'aderencia',unidade:unit||selectedColumns().filter(k=>['10','111'].includes(k)).join(',')||'10,111'});
   const years=String(data.ano).split(',').map(Number),months=period&&monthly?[Number(period.slice(5,7))]:String(data.mes).split(',').map(Number);
   const first=period?period.slice(0,7)+'-01':Math.min(...years)+'-'+String(Math.min(...months)).padStart(2,'0')+'-01';
   const lastYear=period?Number(period.slice(0,4)):Math.max(...years),lastMonth=period?Number(period.slice(5,7)):Math.max(...months);
   const last=new Date(Date.UTC(lastYear,lastMonth,0)).toISOString().slice(0,10);
   q.set('inicio',period&&!monthly?period:first);q.set('fim',period&&!monthly?period:last);q.set('mes',months.join(','));
   if(!period&&fields.Dia.value)q.set('dias',PcpMulti.values(fields.Dia.value).join(','));
   const original=detailDates(period,monthly);if(original.length){q.set('inicio',original[0]);q.set('fim',original.at(-1));q.set('dias',original.join(','));q.set('mes',sourceQuery(original).mes);}
   q.set('retorno',location.search);location.href='index.html?'+q;
  }
  function openLine(order){if(!data)return;activeIndicator=order;mobileLinePeriod='';if(!dialog.open)dialog.showModal();renderLine();}
  content.addEventListener('click',event=>{const dev=event.target.closest('[data-cg-devolucao]');if(dev){openIndustrialReturns(dev.dataset.cgDate,dev.dataset.cgMonthly==='true',dev.dataset.cgDevolucao);return;}const tempo=event.target.closest('[data-cg-tempo]');if(tempo){openBalanca(tempo.dataset.cgDate,tempo.dataset.cgMonthly==='true',tempo.dataset.cgTempo,true);return;}const balanca=event.target.closest('[data-cg-balanca]');if(balanca){openBalanca(balanca.dataset.cgDate,balanca.dataset.cgMonthly==='true',balanca.dataset.cgBalanca);return;}const annual=event.target.closest('[data-cg-annual],[data-cg-daily]');if(annual){const indicator=data?.indicadores.find(r=>r.ordem===Number(annual.dataset.cgAnnual||annual.dataset.cgDaily));if(indicator)annualHistory.open({indicator,sourceVersion:String(data.ultima_atualizacao||'')+'|'+String(data.data_limite||''),years:PcpMulti.values(fields.Ano.value||data.ano),keys:selectedColumns(),mode:annual.dataset.cgDaily?'diario':'mensal'});return;}const plan=event.target.closest('[data-cg-plan]');if(plan){openPlan(plan.dataset.cgDate,plan.dataset.cgMonthly==='true',plan.dataset.cgPlan);return;}const button=event.target.closest('[data-cg-indicator]');if(button){if(Number(button.dataset.cgIndicator)===16)openPlan();else if(Number(button.dataset.cgIndicator)===15)openStops();else if(Number(button.dataset.cgIndicator)===17)openBalanca();else if(Number(button.dataset.cgIndicator)===18)openBalanca(undefined,Boolean(button.closest('#cgMensal')),undefined,true);else if(Number(button.dataset.cgIndicator)===19)openIndustrialReturns(undefined,Boolean(button.closest('#cgMensal')));else if(Number(button.dataset.cgIndicator)===11)openCond();else openLine(Number(button.dataset.cgIndicator));}const cond=event.target.closest('[data-cg-cond]');if(cond){const v=cond.dataset.cgDate;openCond({ano:v.slice(0,4),mes:String(Number(v.slice(5,7))),dias:cond.dataset.cgMonthly==='true'?undefined:v,visao:cond.dataset.cgCond});}const cell=event.target.closest('[data-cg-stop]');if(cell){const v=cell.dataset.cgDate,productionReference=productivityStopDetailReference(cell);if(cell.dataset.cgPeriods){const periods=cell.dataset.cgPeriods.split(',');openStops({ano:[...new Set(periods.map(p=>p.slice(0,4)))].join(','),mes:[...new Set(periods.map(p=>String(Number(p.slice(5,7)))))].join(','),dias:undefined,visao:cell.dataset.cgStop,productionReference});return;}openStops({ano:cell.dataset.cgDates?[...new Set(cell.dataset.cgDates.split(',').map(d=>d.slice(0,4)))].join(','):v.slice(0,4),mes:cell.dataset.cgDates?[...new Set(cell.dataset.cgDates.split(',').map(d=>String(Number(d.slice(5,7)))))].join(','):String(Number(v.slice(5,7))),dias:cell.dataset.cgDates||(cell.dataset.cgMonthly==='true'?undefined:v),visao:cell.dataset.cgStop,productionReference});}});
  dialog.querySelector('.cg-dialog-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(!dialog.open){activeIndicator=null;graphFilters.closeAll();dialog.classList.remove('cg-maximized');const maximize=dialog.querySelector('#cgMaximizar');maximize.textContent='Maximizar';maximize.setAttribute('aria-pressed','false');if(document.fullscreenElement===dialog)document.exitFullscreen().catch(()=>{});}});dialog.addEventListener('click',event=>{const r=dialog.getBoundingClientRect();if(event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))dialog.close();});
  dialog.querySelector('#cgMaximizar').onclick=()=>{graphFilters.closeAll();const expanded=dialog.classList.toggle('cg-maximized');const button=dialog.querySelector('#cgMaximizar');button.textContent=expanded?'Restaurar':'Maximizar';button.setAttribute('aria-pressed',String(expanded));if(expanded&&dialog.requestFullscreen){dialog.requestFullscreen().catch(()=>{});}else if(!expanded&&document.fullscreenElement===dialog){document.exitFullscreen().catch(()=>{});}requestAnimationFrame(()=>{lineChart?.resize();renderLine();});};
  const chartObserver=new ResizeObserver(()=>renderLine());chartObserver.observe(chartEl);
  const initialPeriod=referencePeriod();fields.Ano.innerHTML='<option>'+initialPeriod.year+'</option>';fields.Mes.value=initialPeriod.month;
  const overviewEntry=new URLSearchParams(location.search);let overviewPending=overviewEntry.has('indicador');
  if(overviewPending){
   const start=overviewEntry.get('data_inicio'),end=overviewEntry.get('data_fim');
   if(/^\d{4}-\d{2}-\d{2}$/.test(start||'')&&/^\d{4}-\d{2}-\d{2}$/.test(end||'')){
    fields.Ano.innerHTML='<option>'+start.slice(0,4)+'</option>';fields.Mes.value=Number(start.slice(5,7));
    const days=[];for(let d=new Date(start+'T12:00:00Z');d<=new Date(end+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1))days.push(d.toISOString().slice(0,10));
    fields.Dia.innerHTML=days.map(d=>'<option value="'+d+'">'+d+'</option>').join('');fields.Dia.value=days.join(',');
   }
   fields.Unidade.value=['10','111'].includes(overviewEntry.get('unidade'))?overviewEntry.get('unidade'):'';
  }

  function scrollTablesToLatest(){
   for(const id of ['cgDiario','cgMensal']){
    const element=document.getElementById(id),table=element.querySelector('table');
    if(table&&!mobile){
     const style=getComputedStyle(table),indicator=parseFloat(style.getPropertyValue('--cg-fixed-indicator'))||250,reference=parseFloat(style.getPropertyValue('--cg-fixed-reference'))||116;
     const columns=[...table.querySelectorAll('col')];
     const width=Math.max(96,(element.clientWidth-indicator-reference)/Math.max(1,columns.length-2));
     columns.forEach((col,i)=>col.style.width=(i===0?indicator:i===1?reference:width)+'px');
     table.style.width=(indicator+reference+(columns.length-2)*width)+'px';
    }
    if(mobile&&table){
     const cells=table.querySelector('thead tr')?.cells,fixed=cells?cells[0].getBoundingClientRect().width+cells[1].getBoundingClientRect().width:140,count=selectedColumns().length,width=Math.max(30,(element.clientWidth-fixed)/count);
     table.style.setProperty('--cg-day-column',width+'px');table.style.width=(fixed+(table.querySelectorAll('col').length-2)*width)+'px';table.querySelectorAll('col').forEach((col,i)=>{if(i>1)col.style.width=width+'px';});PcpMobileScroll.table(element,{latest:true,snap:count*width});
    }
    if(table?.tHead?.rows[0])table.style.setProperty('--cg-header-row-height',table.tHead.rows[0].offsetHeight+'px');
    element.scrollLeft=element.scrollWidth;
   }
  }
  if(mobile)document.querySelector('#cgDiario').previousElementSibling.insertAdjacentHTML('beforeend','<p class="ef-mobile-units">AN · Ave Nova &nbsp; / &nbsp; RA · Real Alimentos<br>1º / 2º · Turnos da Ave Nova</p>');
  const tableObserver=new ResizeObserver(()=>scrollTablesToLatest());for(const id of ['cgDiario','cgMensal'])tableObserver.observe(document.getElementById(id));
  function renderStopsWarning(){
   let box=document.getElementById('cgParadasAviso');
   if(!box){box=document.createElement('aside');box.id='cgParadasAviso';box.setAttribute('role','status');box.className='pcp-report-notice';box.style.cssText='background:#fff4d8;border:1px solid #dbb35d;border-radius:8px;padding:12px 16px;margin:12px 0;color:#663e08';document.getElementById('estadoConsulta').insertAdjacentElement('afterend',box);}
   const history=data?.conciliacao_paradas_historico,check=history||data?.conciliacao_paradas,show=Boolean(history)||selectedColumns().some(k=>['1','2','10'].includes(k)),diff=check?.divergencias||[];
   box.hidden=!show||!diff.length;
   if(box.hidden){box.replaceChildren();return;}
   const date=v=>v.split('-').reverse().join('/'),minutes=v=>Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2})+' min';
   box.innerHTML='<strong>Atenção: '+diff.length+' dia(s) com divergência nas paradas da Ave Nova.</strong><p>'+(history?'Pendências de todo o histórico, independentemente do mês e da unidade selecionados. ':'')+'O geral e os turnos foram preservados conforme o Agrosys. Confira os registros no sistema e atualize a carga após o ajuste.</p><ul style="max-height:220px;overflow:auto">'+diff.map(r=>'<li>'+esc(date(r.data))+': 1º turno '+esc(minutes(r.primeiro_turno))+' + 2º turno '+esc(minutes(r.segundo_turno))+' = '+esc(minutes(r.soma_turnos))+'; geral '+esc(minutes(r.geral))+'; diferença '+esc(minutes(r.diferenca_minutos))+'.</li>').join('')+'</ul>';
  }
  function render(){if(window.PortalFilterUI?.defer(()=>render(),1))return;
   monthFilter.sync(indicatorMode);
   unitFilter.sync(indicatorMode);
   refreshHeads();
   refreshMonthly();
   productivity.render();
   if(!data)return;document.body.dataset.pcpBalanca=String(data.indicadores.some(r=>r.ordem===17));document.body.dataset.pcpStops=String(data.indicadores.some(r=>r.ordem===15));const keys=selectedColumns(),rows=data.indicadores.filter(r=>PcpMulti.includes(fields.Grupo.value,r.ordem<=8?'familias':'producao'));
   function table(blocks,monthly){
    if(!monthly)blocks=blocks.filter(b=>keys.some(k=>rows.some(r=>b.valores[k]?.[r.ordem-1]!=null)));
    if(!blocks.length)return '<p class="pcp-report-notice">Sem dados para o período selecionado.</p>';
    const header=blocks.map((b,bi)=>'<th '+('class="cg-day-group cg-day-band-'+bi%2+'" ')+'colspan="'+keys.length+'">'+esc(monthly?b.mes.split('-').reverse().join('/'):b.data.split('-').reverse().join('/'))+'</th>').join('');
    return '<table class="cg-table"><colgroup><col class="cg-indicator-col"><col class="cg-reference-col">'+blocks.map(()=>keys.map(()=>'<col>').join('')).join('')+'</colgroup><thead><tr><th rowspan="2">Indicador</th><th rowspan="2">Meta / Cirúrgico</th>'+header+'</tr><tr>'+blocks.map((b,bi)=>keys.map((k,ki)=>'<th'+(' class="cg-day-band-'+bi%2+(ki===0?' cg-day-start':'')+'"')+'>'+esc(mobile?({'1':'1º AN','2':'2º AN','10':'AN','111':'RA'}[k]||cols[k]):cols[k])+'</th>').join('')).join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th class="cg-monthly-indicator">'+PcpAnnualHistory.button(r,monthly?'mensal':'diario')+([11,15,16,17,18,19].includes(r.ordem)?'<button type="button" class="cg-indicator-button" data-cg-indicator="'+r.ordem+'" aria-haspopup="dialog" title="Ver resumo e ocorrências">'+esc(r.nome)+'</button>':'<span>'+esc(r.nome)+'</span>')+'</th><td class="cg-target" title="'+esc((r.meta_descricao||'')+(r.ordem===19&&monthly?' · '+blocks.map(b=>b.mes+': '+indicatorValue(b.meta_devolucao_industrial,r)).join(' | '):''))+'">'+stopReference(r,blocks,keys)+'</td>'+blocks.map((b,bi)=>keys.map((k,ki)=>{const v=b.valores[k]?.[r.ordem-1],target=r.ordem===19?(b.meta_devolucao_industrial??(monthly?null:r.meta)):r.unidade==='min'?(b.metas_paradas?.[k]??r.metas_por_coluna?.[k]):r.meta,band=indicatorBand(v,target,r),good=band==='cg-good';return '<td class="'+band+(' cg-day-band-'+bi%2+(ki===0?' cg-day-start':''))+'" title="'+(r.ordem===17?(b.bloqueio_base?.[k]?.por_turno_disponivel===false&&['1','2'].includes(k)?'Sem separação por turno na fonte':(b.bloqueio_base?.[k]?.bloqueadas??'—')+' cargas bloqueadas / '+(b.bloqueio_base?.[k]?.cargas??'—')+' cargas · Data do bloqueio · '+(b.bloqueio_base?.[k]?.completa?'Fontes conferidas':'Cobertura incompleta')):v==null?'Sem base disponível':target==null?(r.ordem===19?'Peso devolvido por data de entrada · setor Indústria':'Meta a definir'):({'cg-good':'Meta atingida','cg-warning':'Até 1% fora da meta','cg-orange':'Acima de 1% e abaixo de 3% fora da meta','cg-bad':'3% ou mais fora da meta'}[band]||'Sem referência válida')+((r.unidade==='min'||r.ordem===19)?' · Meta do período: '+indicatorValue(target,r):''))+'">'+((r.unidade==='min'||r.ordem===11||r.ordem===16||r.ordem===17||r.ordem===18||r.ordem===19)&&v!=null?'<button type="button" class="cg-indicator-button" '+(r.ordem===19?'data-cg-devolucao':r.ordem===18?'data-cg-tempo':r.ordem===17?'data-cg-balanca':r.ordem===16?'data-cg-plan':r.ordem===11?'data-cg-cond':'data-cg-stop')+'="'+k+'" data-cg-date="'+esc(monthly?b.mes:b.data)+'" data-cg-monthly="'+monthly+'" title="Ver resumo e ocorrências">'+indicatorValue(v,r)+(r.ordem===15&&k==='10'&&(data.conciliacao_paradas?.divergencias||[]).some(x=>monthly?x.data.startsWith(b.mes):x.data===b.data)?' <span title="Diferença entre o geral e a soma dos turnos; veja o aviso de conferência" aria-label="Divergência nas paradas">⚠</span>':'')+'</button>':indicatorValue(v,r))+'</td>';}).join('')).join('')+'</tr>').join('')+'</tbody></table>';
   }
   renderStopsWarning();
   document.getElementById('cgDiario').innerHTML=table(data.dias.filter(d=>PcpMulti.includes(fields.Dia.value,d.data)),false);document.getElementById('cgMensal').innerHTML=table(data.mensal,true);syncLineFilters();renderLine();requestAnimationFrame(scrollTablesToLatest);
  }
  async function load(){if(window.PortalFilterUI?.defer(()=>load(),2))return;
   monthFilter.sync(indicatorMode);
   unitFilter.sync(indicatorMode);
   const requestedDay=indicatorMode==='rendimento'?yieldDayFilter:null;
   const id=++generation;if(controller)controller.abort();controller=new AbortController();loading=true;
   refreshHeads(true);
   refreshMonthly();
   productivity.render();
   try{const result=await apiGet('/api/pcp/comparativo/cirurgico-geral',{versao:'devolucao-industrial-meta-20261218-2',ano:fields.Ano.value||[...fields.Ano.options].map(o=>o.value).join(','),mes:fields.Mes.value||Array.from({length:12},(_,i)=>i+1).join(',')},{silent:true,signal:controller.signal});if(id!==generation||window.PortalFilterUI?.isEditing)return;if(!result.ok)throw new Error('Consulta não concluída');data=result;
    // Tempo de carregamento: media ponderada em segundos, limite fixo de 2 horas.
    data.indicadores=data.indicadores.map(indicator=>Number(indicator.ordem)===18?{...indicator,meta:7200,sentido:'menor',meta_descricao:'Meta: 02:00 (menor ou igual)'}:indicator);
    fields.Ano.innerHTML=result.anos.map(y=>'<option value="'+y+'">'+y+'</option>').join('');fields.Ano.value=result.ano;fields.Mes.value=result.mes;const day=fields.Dia.value;fields.Dia.innerHTML='<option value="">Todos</option>'+result.dias.map(d=>'<option value="'+d.data+'">'+d.data.split('-').reverse().join('/')+'</option>').join('');
    const keepDay=requestedDay&&PcpMulti.values(day).includes(requestedDay)&&requestedDay<=result.data_limite?requestedDay:null;
    if(keepDay&&!result.dias.some(d=>d.data===keepDay))fields.Dia.innerHTML+='<option value="'+keepDay+'">'+keepDay.split('-').reverse().join('/')+'</option>';
    fields.Dia.value=PcpMulti.values(day).filter(v=>result.dias.some(d=>d.data===v)||v===keepDay).join(',');
    render();if(overviewPending){overviewPending=false;const metric=overviewEntry.get('indicador');if(metric==='paradas')openStops();else if(metric==='condenacao')openCond();else if(metric==='rendimento')openLine(14);else if(['produtividade','aves_media'].includes(metric))selectIndicatorMode('produtividade');}PcpReportHeader.update(result.ultima_atualizacao);document.getElementById('mensagemErro').classList.add('hidden');document.getElementById('estadoConsulta').textContent='Dados reais · até '+result.data_limite.split('-').reverse().join('/')+' (D−1)';
   }catch(e){if(id!==generation||e.name==='AbortError')return;if(e.status===401||e.status===403){data=null;lineChart?.clear();if(dialog.open)dialog.close();document.getElementById('cgDiario').replaceChildren();document.getElementById('cgMensal').replaceChildren();}const error=document.getElementById('mensagemErro');error.textContent='Não foi possível atualizar o comparativo. '+(data?'A última consulta permanece visível.':'');error.classList.remove('hidden');}
   finally{if(id===generation){loading=false;productivity.render();}}
  }
  document.getElementById('cgAtualizar').onclick=load;
  fields.Ano.onchange=fields.Mes.onchange=()=>{yieldDayFilter=null;fields.Dia.value='';load();};fields.Dia.onchange=fields.Unidade.onchange=fields.Grupo.onchange=render;document.getElementById('cgLimpar').onclick=()=>{yieldDayFilter=null;fields.Grupo.value=fields.Unidade.value=fields.Dia.value='';const period=referencePeriod();fields.Ano.value=period.year;fields.Mes.value=period.month;if(indicatorMode==='produtividade'){fields.Unidade.value='10';fields.SemanaCheia.checked=false;monthly.resetPosition();}load();};
  function refreshAutomatically(){if(indicatorMode==='rendimento'&&!document.hidden&&!loading)load();}
  setInterval(refreshAutomatically,60000);document.addEventListener('visibilitychange',refreshAutomatically);window.PortalFilterUI?.mount(filter);window.PortalFilterUI?.setApplyTask(()=>load());PcpMulti.enhance(filter);monthFilter.sync(indicatorMode);unitFilter.sync(indicatorMode);if(productivityOnly){filter.classList.add('cg-productivity-filters');filter.classList.remove('cg-yield-filters');layoutIndicatorMode(indicatorMode);groupFilter.sync(indicatorMode);for(const panel of yieldPanels)panel.hidden=true;indicatorWeekFilter.hidden=false;productivity.root.hidden=false;fields.Unidade.value='10';}load();
 }
 return {mount};
})();




