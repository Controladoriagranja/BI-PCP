"use strict";
window.PcpAnnualHistory=(()=>{
 const columns={'1':'1º turno - AN','2':'2º turno - AN','10':'Ave Nova - AN','111':'Real Alimentos'};
 const months=Array.from({length:12},(_,i)=>i+1).join(',');
 const icon='<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 2v15h15M5 12l4-5 4 3 4-7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const esc=value=>ApiScreen.escape(value);
 function button(indicator,mode='mensal'){
  const label=(mode==='diario'?'Ver evolução diária: ':'Ver histórico mensal do ano: ')+indicator.nome;
  return '<button type="button" class="cg-annual-button" data-cg-'+(mode==='diario'?'daily':'annual')+'="'+Number(indicator.ordem)+'" aria-haspopup="dialog" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon+'</button>';
 }
 const referenceLabel=indicator=>Number(indicator.ordem)<=10?'Cirúrgico':'Meta';
 const value=(v,indicator)=>v==null?'—':indicator.unidade==='kg'?Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' kg':indicator.unidade==='duracao'?[Math.floor(Math.round(v/60)/60),Math.round(v/60)%60].map(n=>String(n).padStart(2,'0')).join(':'):(Number(v)*(indicator.unidade==='min'?1:100)).toLocaleString('pt-BR',{minimumFractionDigits:indicator.unidade==='min'?0:2,maximumFractionDigits:2})+(indicator.unidade==='min'?' min':'%');
 function seriesFor(payload,indicator,keys,years,mode='mensal',visibleKeys=keys){
  const selected=new Set(years.map(String)),limit=payload.data_limite?.slice(0,7);
  const daily=mode==='diario';
  const index=new Map((daily?payload.dias||[]:payload.mensal||[]).map(row=>[daily?row.data:row.mes,row]));
  const periods=daily?[...index.keys()].filter(day=>selected.has(day.slice(0,4))&&(!payload.data_limite||day<=payload.data_limite)&&visibleKeys.some(key=>{const raw=index.get(day)?.valores?.[key]?.[indicator.ordem-1];return raw!=null&&Number.isFinite(Number(raw));})).sort():years.flatMap(year=>Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'))).filter(month=>!limit||month<=limit);
  return {periods,series:keys.filter(key=>columns[key]).map(key=>({key,name:columns[key],values:periods.map(month=>{
   const raw=index.get(month)?.valores?.[key]?.[indicator.ordem-1];
   return raw==null||!Number.isFinite(Number(raw))?null:Number(raw);
  })})),years:[...selected]};
 }
 function create(get){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-annual-dialog';
  dialog.setAttribute('aria-labelledby','cgAnnualTitle');
  dialog.innerHTML='<header class="cg-annual-header"><div><h2 id="cgAnnualTitle"></h2><p class="cg-annual-context"></p></div><div class="cg-annual-actions"><button type="button" class="button cg-annual-close">Fechar</button></div></header><div class="cg-annual-body"><p class="cg-annual-status" role="status"></p><div class="cg-annual-chart" role="img" aria-label="Histórico mensal do ano"></div><div class="cg-annual-scroll" tabindex="0" role="region" aria-label="Rolar histórico mensal para os lados" hidden><div></div></div><p class="cg-annual-formula"></p><p class="cg-annual-note">Meses sem base não são substituídos por zero. Arraste a barra abaixo do gráfico para ver os outros meses. Passe o mouse nos pontos para consultar os valores.</p></div>';
  document.body.append(dialog);
  const find=selector=>dialog.querySelector(selector),cache=new Map();
  let controller=null,chart=null,generation=0,resizeChart=null,renderCurrent=null;

  const pending=new Map();
  function historyKey(years,version){return years.join(',')+'|'+String(version||'');}
  function fetchHistory(years,version){
   const key=historyKey(years,version),hit=cache.get(key);
   if(hit&&Date.now()-hit.at<300000)return Promise.resolve(hit.data);
   if(pending.has(key))return pending.get(key);
   const requestController=new AbortController();
   const promise=(async()=>{
     // Consultas menores evitam cancelar o ano inteiro em serviços mais lentos.
     const tasks=years.flatMap(year=>Array.from({length:12},(_,i)=>({year,month:i+1}))),results=new Array(tasks.length);let next=0,done=0;
     async function worker(){
      while(next<tasks.length){
       const index=next++,task=tasks[index];
       for(let attempt=0;attempt<2;attempt++){
        try{
         const signal=AbortSignal.any([requestController.signal,AbortSignal.timeout(60000)]);
         const result=await get('/api/pcp/comparativo/cirurgico-geral',{ano:task.year,mes:task.month,versao:'devolucao-industrial-meta-20261218-2'},{silent:true,signal});
         if(!result?.ok||!Array.isArray(result.dias)||!Array.isArray(result.mensal))throw Error('Resposta do histórico incompleta.');
         results[index]=result;break;
        }catch(error){if(requestController.signal.aborted||attempt||[401,403,422].includes(error.status))throw error;}
       }
       done++;
      }
     }
     await Promise.all(Array.from({length:Math.min(3,tasks.length)},worker));
     const merge=(field,key)=>[...new Map(results.flatMap(r=>r[field]||[]).map(row=>[row[key],row])).values()].sort((a,b)=>String(a[key]).localeCompare(String(b[key])));
     const payload={...results[0],ok:true,dias:merge('dias','data'),mensal:merge('mensal','mes'),data_limite:results.map(r=>r.data_limite).filter(Boolean).sort().at(-1)};

    cache.set(key,{at:Date.now(),data:payload});return payload;
   })().finally(()=>pending.delete(key));pending.set(key,promise);return promise;
  }
  function prefetch({years,sourceVersion}){
   years=[...new Set(years.map(Number).filter(y=>Number.isInteger(y)&&y>=2020&&y<=2100))].sort((a,b)=>a-b);
   if(years.length)return fetchHistory(years,sourceVersion).catch(error=>console.debug('Histórico em segundo plano indisponível',error));
  }
  function clear(){renderCurrent=null;generation++;controller?.abort();controller=null;chart?.dispose();chart=null;resizeChart=null;find('.cg-annual-chart').replaceChildren();}
  find('.cg-annual-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',clear);
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  window.addEventListener('resize',()=>{chart?.resize();resizeChart?.();});
  async function open({indicator,years,keys,sourceVersion,mode='mensal'}){
   clear();
   const daily=mode==='diario';
   const id=generation;controller=new AbortController();
   years=[...new Set(years.map(Number).filter(y=>Number.isInteger(y)&&y>=2020&&y<=2100))].sort((a,b)=>a-b);
   if(!years.length)return;
   keys=Object.keys(columns).filter(key=>keys.includes(key));
   if(!keys.length)return;
   let activeKeys=keys;const referenceSelected={};
   find('#cgAnnualTitle').textContent=indicator.nome+(daily?' · Evolução diária':' · Histórico mensal');
   find('.cg-annual-context').textContent=years.join(', ')+' · '+activeKeys.map(key=>columns[key]).join(' + ');
   find('.cg-annual-status').textContent='Carregando histórico…';
   find('.cg-annual-scroll').hidden=true;
   find('.cg-annual-chart').setAttribute('aria-label',daily?'Evolução diária':'Histórico mensal do ano');
   find('.cg-annual-note').textContent=(daily?'Dias sem dados nas unidades selecionadas são ocultados; valores zero são mantidos.':'Meses sem base não são substituídos por zero.')+' Arraste a barra abaixo do gráfico para ver os outros períodos. Passe o mouse nos pontos para consultar os valores.';
   find('.cg-annual-formula').textContent=indicator.unidade==='kg'?indicator.meta_descricao:indicator.unidade==='min'?(daily?'Minutos de cada dia, com a meta diária em linha tracejada.':'Minutos acumulados em cada mês. Linha tracejada em patamares: meta do mês completo, de segunda a sábado, sem domingos; varia com a quantidade de dias de cada mês.'):(daily?'Mesmos valores diários da tabela, sem médias ou somas de percentuais.':indicator.meta_descricao||'Mesmos valores do acumulado mensal do comparativo; sem média dos percentuais diários.');
   if(!dialog.open)dialog.showModal();
   try{
    const yearParam=years.join(','),cacheKey=yearParam+'|'+String(sourceVersion||''),cached=cache.get(cacheKey);
    let payload=cached&&Date.now()-cached.at<300000?cached.data:null;
    if(!payload){
     payload=await fetchHistory(years,sourceVersion);
    }
    if(id!==generation||!dialog.open)return;
    if(!payload?.ok||!Array.isArray(daily?payload.dias:payload.mensal))throw Error('Histórico indisponível.');
    if(!cached||cached.data!==payload)cache.set(cacheKey,{at:Date.now(),data:payload});
    for(const [key,entry]of cache)if(Date.now()-entry.at>=300000)cache.delete(key);
    renderCurrent=()=>{
    chart?.dispose();chart=null;
    find('.cg-annual-context').textContent=years.join(', ')+' · '+activeKeys.map(key=>columns[key]).join(' + ');
    const data=seriesFor(payload,indicator,Object.keys(columns),years,mode,activeKeys),labels=data.periods.map(period=>daily?period.split('-').reverse().join('/'):period.slice(5)+'/'+period.slice(0,4));
    const available=data.periods.filter((_,i)=>data.series.some(series=>activeKeys.includes(series.key)&&series.values[i]!=null)).length;
    find('.cg-annual-status').textContent=labels.length?labels[0]+' a '+labels.at(-1)+' · '+available+(daily?' dias com dados':' meses com dados'):'Sem base disponível para este ano.';
    chart=echarts.init(find('.cg-annual-chart'));
    const palette=['#359b91','#7961ad','#168cff','#b51f32'];
    const series=data.series.map(item=>{
     const name=item.name,color=palette[Object.keys(columns).indexOf(item.key)];
     const line={name,type:'line',data:item.values,connectNulls:false,symbol:'circle',symbolSize:7,lineStyle:{color,width:2},itemStyle:{color},label:{show:true,position:item.key==='10'||item.key==='2'?'bottom':'top',fontSize:11,fontWeight:500,color,backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':value(p.value,indicator)},labelLine:{show:false},labelLayout:params=>{
      const peers=data.series.filter(peer=>activeKeys.includes(peer.key)).map(peer=>({key:peer.key,value:peer.values[params.dataIndex]})).filter(peer=>peer.value!=null).sort((a,b)=>b.value-a.value||Object.keys(columns).indexOf(a.key)-Object.keys(columns).indexOf(b.key));
      const height=params.labelRect.height,gap=3,top=57,bottom=chart.getHeight()-47;
      const positions=peers.map((peer,rank)=>{
       const above=rank<Math.ceil(peers.length/2),level=above?rank:peers.length-1-rank;
       const center=chart.convertToPixel({yAxisIndex:0},peer.value);
       return {key:peer.key,y:above?center-10-height*(level+1):center+10+height*level};
      }).sort((a,b)=>a.y-b.y);
      // Keep the whole label inside the plot; stack nearby labels without hiding them.
      for(let i=positions.length-1;i>=0;i--)positions[i].y=Math.min(positions[i].y,i===positions.length-1?bottom-height:positions[i+1].y-height-gap);
      for(let i=0;i<positions.length;i++)positions[i].y=Math.max(positions[i].y,i===0?top:positions[i-1].y+height+gap);
      return {x:params.rect.x+params.rect.width/2,y:positions.find(peer=>peer.key===item.key)?.y,align:'center',verticalAlign:'top',hideOverlap:false};
     }};
     return line;
    });
    const references=[];
    if(indicator.ordem===19){
     const lookup=new Map((daily?payload.dias:payload.mensal).map(b=>[daily?String(b.data).slice(0,10):b.mes,b.meta_devolucao_industrial]));
     references.push({name:daily?'Meta · 50 kg/dia':'Meta proporcional mensal (kg)',targets:data.periods.map(p=>lookup.get(p)??(daily?indicator.meta:null)),color:'#bd7200'});
    }else if(indicator.unidade==='min'){
     const groups=new Map();
     for(const key of activeKeys){const daily=Number(indicator.metas_por_coluna?.[key]??(key==='10'?60:indicator.meta));if(Number.isFinite(daily)&&daily>=0){if(!groups.has(daily))groups.set(daily,[]);groups.get(daily).push(columns[key]);}}
     for(const [dailyTarget,names]of groups){
      const name='Meta · '+(names.length>1?'Turnos / Real Alimentos':names[0])+' ('+value(dailyTarget,indicator)+'/dia)';
      const targets=data.periods.map(period=>{if(daily)return dailyTarget;const [year,month]=period.split('-').map(Number),lastDay=new Date(year,month,0).getDate();let days=0;for(let d=1;d<=lastDay;d++)if(new Date(year,month-1,d).getDay()!==0)days++;return days*dailyTarget;});
      references.push({name,targets,color:dailyTarget===60?'#bd7200':'#555555'});
     }
    }else if(indicator.meta!=null&&Number.isFinite(Number(indicator.meta))){
     const meta=Number(indicator.meta),name=referenceLabel(indicator)+' · '+value(meta,indicator);
     references.push({name,targets:data.periods.map(()=>meta),color:'#bd7200'});
    }
    for(const ref of references)series.push({name:ref.name,type:'line',data:ref.targets,step:(indicator.unidade==='min'||indicator.ordem===19)&&!daily?'middle':false,symbol:'none',connectNulls:false,lineStyle:{color:ref.color,width:1.5,type:'dashed'},itemStyle:{color:ref.color},label:{show:false},labelLine:{show:false},markLine:ref.targets.length&&new Set(ref.targets).size===1?{silent:true,symbol:'none',lineStyle:{color:ref.color,width:1.5,type:'dashed'},label:{show:false},data:[{yAxis:ref.targets[0]}]}:undefined,z:1});
    const legendSelected=Object.fromEntries(Object.entries(columns).map(([key,name])=>[name,activeKeys.includes(key)]));
    for(const ref of references)legendSelected[ref.name]=referenceSelected[ref.name]!==false;
    const visible=Math.max(2,Math.floor((chart.getWidth()-110)/105)),last=Math.max(0,labels.length-1),first=Math.max(0,labels.length-visible);
    chart.setOption({animation:false,textStyle:{fontFamily:'Geist, Arial, sans-serif'},legend:{top:4,type:'scroll',selected:legendSelected,textStyle:{fontSize:11,color:'#666'}},grid:{left:80,right:65,top:55,bottom:45},tooltip:{trigger:'axis',valueFormatter:v=>value(v,indicator)},xAxis:{type:'category',data:labels,boundaryGap:false,axisLabel:{fontSize:12,interval:0,hideOverlap:false}},yAxis:{type:'value',scale:true,min:extent=>Math.max(0,extent.min-Math.max(extent.max-extent.min,Math.abs(extent.max)*.02,.000001)*.12),max:extent=>extent.max+Math.max(extent.max-extent.min,Math.abs(extent.max)*.02,.000001)*.12,axisLabel:{fontSize:11,formatter:v=>value(v,indicator)},splitNumber:5,splitLine:{lineStyle:{color:'#e7e7e7'}}},dataZoom:[{type:'inside',disabled:true,xAxisIndex:0,filterMode:'none',startValue:first,endValue:last}],series,graphic:available?[]:[{type:'text',left:'center',top:'middle',style:{text:'Sem base disponível para este indicador no ano selecionado.',fill:'#756d68',fontSize:12}}]});
    resizeChart=()=>{
     const scroll=find('.cg-annual-scroll'),visible=Math.max(2,Math.floor((chart.getWidth()-110)/105)),span=Math.max(0,labels.length-visible);
     scroll.hidden=span===0;
     if(!span){chart.dispatchAction({type:'dataZoom',startValue:0,endValue:Math.max(0,labels.length-1)});return;}
     scroll.firstElementChild.style.width=(scroll.clientWidth*labels.length/visible)+'px';
     scroll.onscroll=()=>{if(!chart)return;const max=scroll.scrollWidth-scroll.clientWidth;if(max<=0)return;const start=Math.round(scroll.scrollLeft/max*span);chart.dispatchAction({type:'dataZoom',startValue:start,endValue:start+visible-1});};
     scroll.scrollLeft=scroll.scrollWidth;scroll.onscroll();
    };
    resizeChart();
    chart.on('legendselectchanged',event=>{
     for(const ref of references)referenceSelected[ref.name]=event.selected[ref.name]!==false;
     activeKeys=Object.keys(columns).filter(key=>event.selected[columns[key]]!==false);
     if(!activeKeys.length)activeKeys=Object.keys(columns);
     queueMicrotask(()=>{if(id===generation&&dialog.open)renderCurrent?.();});
    });
    };
    renderCurrent();
   }catch(error){if(id!==generation||error.name==='AbortError')return;controller?.abort();console.error('Falha no histórico do Comparativo x Cirúrgico',error);find('.cg-annual-status').textContent='Não foi possível consultar o histórico. '+(error.name==='TimeoutError'?'O serviço demorou a responder. ': '')+'Feche e tente novamente.';}
  }
  return {open,prefetch,clearCache:()=>cache.clear()};
 }
 return {button,create,seriesFor,referenceLabel};
})();

