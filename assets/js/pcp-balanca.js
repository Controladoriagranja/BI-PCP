"use strict";
window.PcpBalanca=(()=>{
 const esc=v=>ApiScreen.escape(String(v??'—')),day=v=>String(v).slice(0,10).split('-').reverse().join('/');
 const name=u=>u==='10'?'Ave Nova':'Real Alimentos';
 const money=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),num=(v,d=2)=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
 const pct=v=>v==null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
 const table=(head,rows,compact=false)=>'<table'+(compact?' style="table-layout:fixed;min-width:1050px;width:100%"':'')+'><thead><tr>'+head.map(v=>'<th'+(compact?' style="white-space:normal;overflow-wrap:anywhere;padding:12px 4px"':'')+'>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 function create(api){
  const dialog=document.createElement('dialog');dialog.className='cg-dialog cg-stops-dialog';dialog.setAttribute('aria-label','Conferência dos bloqueios de balança');
  dialog.innerHTML='<header class="cg-stops-header"><div><h2>Bloqueio balança</h2><p>Data do bloqueio · Cargas distintas, sem repetir o romaneio no mesmo dia</p></div><button type="button" class="button balanca-close">Fechar</button></header><div class="cg-stops-body"><div class="cg-stops-view-filter"><label>Unidade<select id="balancaUnidade"><option value="">Todas</option><option value="10">Ave Nova</option><option value="111">Real Alimentos</option></select></label></div><p class="balanca-status" role="status"></p><div class="balanca-summary pcp-table-scroll"></div><p>Percentual = romaneios distintos bloqueados na data do bloqueio / cargas válidas pela Dt Saída no mesmo dia. Todos os bloqueios oficiais são mantidos na contagem. O filtro de campos preenchidos vale somente para as cargas do denominador. Valor médio = faturamento dos romaneios bloqueados / peso faturado desses romaneios. Prejuízo estimado = valor médio × peso bloqueado (diferença em kg, em módulo). Cada romaneio entra uma vez no cálculo financeiro. O acumulado usa as somas das contagens diárias. Turnos: sem separação na fonte. Meta: a definir.</p><h3>Ocorrências de bloqueio</h3><p>Uma carga pode ter várias ocorrências e entra uma vez por dia no percentual. Dt Saída e Data Bloqueio permanecem conforme o sistema.</p><div class="balanca-detail pcp-table-scroll"></div></div>';
  document.body.append(dialog);let context={},controller,generation=0;
  const find=s=>dialog.querySelector(s),select=find('select');PcpMulti.enhance(find('.cg-stops-view-filter'));
  find('.balanca-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;controller?.abort();});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  async function load(){
   const id=++generation;controller?.abort();controller=new AbortController();find('.balanca-status').textContent='Conferindo bloqueios e cargas…';
   try{
    const result=await api('/api/pcp/comparativo/bloqueio-balanca',{...context,unidade:select.value||'10,111'},{silent:true,signal:controller.signal});
    if(id!==generation)return;if(!result.ok)throw Error('Consulta não concluída');
    find('.balanca-status').textContent=day(result.inicio)+' a '+day(result.fim)+' · '+result.detalhes.length+' ocorrência(s) · '+(result.resumo.every(r=>r.completa)?'Fontes conferidas':'Cobertura incompleta: percentual indisponível');
    find('.balanca-summary').innerHTML=table(['Unidade','Cargas bloqueadas','Cargas válidas','Bloqueio (%)','Faturamento dos bloqueados','Peso faturado (kg)','Valor médio (R$/kg)','Peso bloqueado (kg)','Prejuízo estimado'],result.resumo.map(r=>[name(r.unidade),r.bloqueadas,r.cargas_validas,pct(r.percentual),money(r.faturamento_bloqueados),num(r.peso_faturado_kg),num(r.valor_medio_kg,4),num(r.peso_bloqueado_kg),money(r.prejuizo_estimado)]),true);
    const completed=result.resumo.reduce((n,r)=>n+(r.cargas_com_expedicao_complementada||0),0),conflicts=result.resumo.reduce((n,r)=>n+(r.cargas_com_conflito_expedicao||0),0);
    if(completed)find('.balanca-status').textContent+=' · Expedição atualizada em '+completed+' carga(s)';
    if(conflicts)find('.balanca-status').textContent+=' · '+conflicts+' carga(s) com divergência de expedição para conferir';
    const missing=result.resumo.reduce((n,r)=>n+(r.romaneios_sem_faturamento?.length||0),0);
    if(missing)find('.balanca-status').textContent+=' · Valor indisponível: '+missing+' romaneio(s) sem faturamento e peso válidos';
    find('.balanca-detail').innerHTML=table(['Data bloqueio','Unidade','Romaneio','Ordem de carga','Pesagem','Placa','Hora bloqueio','Destino','Data destino','Responsável','Diferença kg','Diferença %','Dt Saída','Início expedição','Fim expedição','Tempo expedição','Usuário expedição','Origem expedição','Observação'],result.detalhes.map(r=>[day(r.data_bloqueio),name(r.unidade),r.romaneio,r.ordem_carga,r.pesagem,r.placa,r.hora_bloqueio,r.destino,r.data_destino,r.responsavel,r.diferenca_kg,r.diferenca_percentual,(r.datas_saida||[]).map(day).join(', ')||'Não localizado no período',[r.expedicao?.data_inicio,r.expedicao?.hora_inicio].filter(Boolean).join(' ')||'—',[r.expedicao?.data_final,r.expedicao?.hora_final].filter(Boolean).join(' ')||'—',r.expedicao?.tempo_expedicao,r.expedicao?.usuario_expedicao,r.expedicao_complemento?.campos?.length?'Relatório complementar':r.expedicao_complemento?.conflitos?.length?'Conferir divergência':'Relatório original',r.observacao]));
   }catch(error){if(id===generation&&error.name!=='AbortError')find('.balanca-status').textContent='Não foi possível conferir os bloqueios. '+error.message;}
  }
  select.onchange=load;
  function open({inicio,fim,dias,unidade='10,111'}){context={inicio,fim,dias};select.value=unidade==='10,111'?'':unidade;find('.balanca-summary').replaceChildren();find('.balanca-detail').replaceChildren();if(!dialog.open)dialog.showModal();load();}
  return {open};
 }
 return {create};
})();
