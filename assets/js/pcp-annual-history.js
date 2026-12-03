"use strict";
window.PcpAnnualHistory=(()=>{
 const columns={'1':'1º turno - AN','2':'2º turno - AN','10':'Ave Nova - AN','111':'Real Alimentos'};
 const months=Array.from({length:12},(_,i)=>i+1).join(',');
 const icon='<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 2v15h15M5 12l4-5 4 3 4-7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const esc=value=>ApiScreen.escape(value);
 function button(indicator){
  const label='Ver histórico mensal do ano: '+indicator.nome;
  return '<button type="button" class="cg-annual-button" data-cg-annual="'+Number(indicator.ordem)+'" aria-haspopup="dialog" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon+'</button>';
 }
 const value=(v,indicator)=>v==null?'—':(Number(v)*(indicator.unidade==='min'?1:100)).toLocaleString('pt-BR',{minimumFractionDigits:indicator.unidade==='min'?0:2,maximumFractionDigits:2})+(indicator.unidade==='min'?' min':'%');
 function target(block,key,indicator){
  if(indicator.unidade!=='min')return indicator.meta;
  if(!block?.mes)return null;
  const [year,month]=block.mes.split('-').map(Number);
  const last=new Date(year,month,0).getDate();let days=0;
  for(let day=1;day<=last;day++)if(new Date(year,month-1,day).getDay()!==0)days++;
  return days*(key==='10'?60:30);
 }
 function seriesFor(payload,indicator,keys,years){
  const selected=new Set(years.map(String)),limit=payload.data_limite?.slice(0,7);
  const index=new Map((payload.mensal||[]).map(row=>[row.mes,row]));
  const periods=years.flatMap(year=>Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'))).filter(month=>!limit||month<=limit);
  return {periods,series:keys.filter(key=>columns[key]).map(key=>({key,name:columns[key],values:periods.map(month=>{
   const raw=index.get(month)?.valores?.[key]?.[indicator.ordem-1];
   return raw==null||!Number.isFinite(Number(raw))?null:Number(raw);
  }),targets:periods.map(month=>{const raw=target(index.get(month)||{mes:month},key,indicator);return raw==null||!Number.isFinite(Number(raw))?null:Number(raw);})})),years:[...selected]};
 }
 function create(get){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-annual-dialog';
  dialog.setAttribute('aria-labelledby','cgAnnualTitle');
  dialog.innerHTML='<header class="cg-annual-header"><div><h2 id="cgAnnualTitle"></h2><p class="cg-annual-context"></p></div><div class="cg-annual-actions"><button type="button" class="cg-annual-detail">Ir para indicador →</button><button type="button" class="button cg-annual-close">Fechar</button></div></header><div class="cg-annual-body"><div class="cg-annual-filters"><label class="filter-field"><span>Unidade / Turno</span><select id="cgAnnualUnit"><option value="">Todos</option>'+Object.entries(columns).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label></div><p class="cg-annual-status" role="status"></p><div class="cg-annual-chart" role="img" aria-label="Histórico mensal do ano"></div><div class="cg-annual-scroll" tabindex="0" role="region" aria-label="Rolar histórico mensal para os lados" hidden><div></div></div><p class="cg-annual-formula"></p><p class="cg-annual-note">Meses sem base não são substituídos por zero. Arraste a barra abaixo do gráfico para ver os outros meses. Passe o mouse nos pontos para consultar os valores.</p></div>';
  document.body.append(dialog);
  const find=selector=>dialog.querySelector(selector),cache=new Map();
  PcpMulti.enhance(find('.cg-annual-filters'));
  const unitSelect=find('#cgAnnualUnit');
  let controller=null,chart=null,generation=0,detail=null,resizeChart=null,renderCurrent=null;
  unitSelect.addEventListener('change',()=>renderCurrent?.());
  function clear(){unitSelect.pcpMulti.controller.closeAll();renderCurrent=null;generation++;controller?.abort();controller=null;chart?.dispose();chart=null;resizeChart=null;find('.cg-annual-chart').replaceChildren();}
  find('.cg-annual-close').onclick=()=>dialog.close();
  find('.cg-annual-detail').onclick=()=>{const callback=detail;dialog.close();callback?.();};
  dialog.addEventListener('close',clear);
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  window.addEventListener('resize',()=>{chart?.resize();resizeChart?.();});
  async function open({indicator,years,keys,onIndicator,sourceVersion}){
   clear();detail=onIndicator;
   const id=generation;controller=new AbortController();
   years=[...new Set(years.map(Number).filter(y=>Number.isInteger(y)&&y>=2020&&y<=2100))].sort((a,b)=>a-b);
   if(!years.length)return;
   keys=Object.keys(columns).filter(key=>keys.includes(key));
   if(!keys.length)return;
   unitSelect.value='10,111';
   find('#cgAnnualTitle').textContent=indicator.nome+' · Histórico mensal';
   find('.cg-annual-context').textContent=years.join(', ')+' · '+['10','111'].map(key=>columns[key]).join(' + ');
   find('.cg-annual-status').textContent='Carregando histórico…';
   find('.cg-annual-scroll').hidden=true;
   find('.cg-annual-formula').textContent=(indicator.meta_descricao||'Mesmos valores do acumulado mensal do comparativo; sem média dos percentuais diários.')+(indicator.unidade==='min'?' Minutos acumulados no mês; meta do mês completo, de segunda a sábado (Ave Nova: 60 min/dia; turnos e Real: 30 min/dia).':'');
   if(!dialog.open)dialog.showModal();
   try{
    const yearParam=years.join(','),cacheKey=yearParam+'|'+String(sourceVersion||''),cached=cache.get(cacheKey);
    let payload=cached&&Date.now()-cached.at<300000?cached.data:null;
    if(!payload){
     for(let attempt=0;attempt<2;attempt++){
      try{
       const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
       payload=await get('/api/pcp/comparativo/cirurgico-geral',{ano:yearParam,mes:months},{silent:true,signal});break;
      }catch(error){
       if(id!==generation||controller?.signal.aborted)throw error;
       if(attempt||error.status===401||error.status===403||error.status===422)throw error;
       find('.cg-annual-status').textContent='Reconectando ao serviço de dados…';
      }
     }
    }
    if(id!==generation||!dialog.open)return;
    if(!payload?.ok||!Array.isArray(payload.mensal))throw Error('Histórico indisponível.');
    if(!cached||cached.data!==payload)cache.set(cacheKey,{at:Date.now(),data:payload});
    for(const [key,entry]of cache)if(Date.now()-entry.at>=300000)cache.delete(key);
    renderCurrent=()=>{
    chart?.dispose();chart=null;
    const selected=PcpMulti.values(unitSelect.value),activeKeys=selected.length?selected:Object.keys(columns);
    find('.cg-annual-context').textContent=years.join(', ')+' · '+activeKeys.map(key=>columns[key]).join(' + ');
    const data=seriesFor(payload,indicator,activeKeys,years),labels=data.periods.map(month=>month.slice(5)+'/'+month.slice(0,4));
    const available=data.periods.filter((_,i)=>data.series.some(series=>series.values[i]!=null)).length;
    find('.cg-annual-status').textContent=labels.length?labels[0]+' a '+labels.at(-1)+' · '+available+' meses com dados':'Sem base disponível para este ano.';
    chart=echarts.init(find('.cg-annual-chart'));
    const palette=['#359b91','#7961ad','#168cff','#b51f32'];
    const series=data.series.flatMap((item,index)=>{
     const name=data.series.length===1?indicator.nome:item.name,color=palette[Object.keys(columns).indexOf(item.key)];
     const targets=item.targets.filter(v=>v!=null),constant=targets.length===data.periods.length&&new Set(targets).size===1;
     const line={name,type:'line',data:item.values,connectNulls:false,symbol:'circle',symbolSize:7,lineStyle:{color,width:2},itemStyle:{color},label:{show:true,position:item.key==='10'||item.key==='2'?'bottom':'top',fontSize:11,fontWeight:500,color,backgroundColor:'#fff',padding:[2,4],distance:8,formatter:p=>p.value==null?'':value(p.value,indicator)},labelLine:{show:false},labelLayout:{hideOverlap:false,moveOverlap:'shiftY'}};
     if(!targets.length)return [line];
     // One shared constant goal is drawn once; variable monthly goals retain their unit.
     if(constant&&index===0)line.markLine={symbol:'none',lineStyle:{color:'#ac8642',type:'dashed'},label:{formatter:'Meta '+value(targets[0],indicator),position:'insideEndTop'},data:[{yAxis:targets[0]}]};
     if(constant)return [line];
     return [line,{name:'Meta · '+item.name,type:'line',data:item.targets,symbol:'none',connectNulls:false,lineStyle:{color,type:'dashed',width:1},itemStyle:{color},label:{show:false}}];
    });
    const visible=Math.max(2,Math.floor((chart.getWidth()-110)/105)),last=Math.max(0,labels.length-1),first=Math.max(0,labels.length-visible);
    chart.setOption({animation:false,textStyle:{fontFamily:'Geist, Arial, sans-serif'},legend:{top:4,type:'scroll',textStyle:{fontSize:11,color:'#666'}},grid:{left:80,right:65,top:55,bottom:45},tooltip:{trigger:'axis',valueFormatter:v=>value(v,indicator)},xAxis:{type:'category',data:labels,boundaryGap:false,axisLabel:{fontSize:12,interval:0,hideOverlap:false}},yAxis:{type:'value',scale:true,axisLabel:{fontSize:11,formatter:v=>value(v,indicator)},splitNumber:5,splitLine:{lineStyle:{color:'#e7e7e7'}}},dataZoom:[{type:'inside',disabled:true,xAxisIndex:0,filterMode:'none',startValue:first,endValue:last}],series,graphic:available?[]:[{type:'text',left:'center',top:'middle',style:{text:'Sem base disponível para este indicador no ano selecionado.',fill:'#756d68',fontSize:12}}]});
    resizeChart=()=>{
     const scroll=find('.cg-annual-scroll'),visible=Math.max(2,Math.floor((chart.getWidth()-110)/105)),span=Math.max(0,labels.length-visible);
     scroll.hidden=span===0;
     if(!span){chart.dispatchAction({type:'dataZoom',startValue:0,endValue:Math.max(0,labels.length-1)});return;}
     scroll.firstElementChild.style.width=(scroll.clientWidth*labels.length/visible)+'px';
     scroll.onscroll=()=>{if(!chart)return;const max=scroll.scrollWidth-scroll.clientWidth;if(max<=0)return;const start=Math.round(scroll.scrollLeft/max*span);chart.dispatchAction({type:'dataZoom',startValue:start,endValue:start+visible-1});};
     scroll.scrollLeft=scroll.scrollWidth;scroll.onscroll();
    };
    resizeChart();
    };
    renderCurrent();
   }catch(error){if(id!==generation||error.name==='AbortError')return;find('.cg-annual-status').textContent='Não foi possível consultar o histórico. Tente novamente.';}
  }
  return {open,clearCache:()=>cache.clear()};
 }
 return {button,create,seriesFor};
})();
