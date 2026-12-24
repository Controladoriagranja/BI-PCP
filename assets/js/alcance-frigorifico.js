(() => {
    const $ = id => document.getElementById(id);
    const ui = {unit: $('alcanceUnidade'), start: $('alcanceInicio'), end: $('alcanceFim'), product: $('alcanceProduto'), table: $('alcanceTabela'), status: $('alcanceStatus')};
    const names = {'10': 'Ave Nova', '111': 'Real Alimentos'};
    const labels = {faturamento: 'Faturamento', estoque: 'Estoque', alcance: 'Alcance'};
    const format = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const br = d => d.split('-').reverse().join('/');
    let view = 'alcance', period = 'dia', rows = [], controller, sequence = 0, sortKey = 'alcance', ascending = true;
    function reset() { const date = today(); ui.start.value = date.slice(0,7)+'-01'; ui.end.value = date; ui.end.max=date; ui.start.max=date; ui.unit.value=''; ui.product.value=''; }
    function bucket(d) {
        if (period==='dia') return d;
        if (period==='mes') return d.slice(0,7);
        const date = new Date(d+'T00:00:00Z'); date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7); return date.toISOString().slice(0,10);
    }
    function render() {
        $('alcanceTitulo').textContent = labels[view]+' · '+({dia:'dia',semana:'semana',mes:'mês'}[period]);
        const query=ui.product.value.trim().toLocaleLowerCase('pt-BR');
        const groups=new Map();
        for(const row of rows){
            if(query && !(`${row.produto} ${row.descricao}`).toLocaleLowerCase('pt-BR').includes(query)) continue;
            const key=row.unidade+'|'+row.produto;
            if(!groups.has(key))groups.set(key,{...row,days:[]});
            groups.get(key).days.push(row);
        }
        const dates=[...new Set(rows.map(r=>r.dia))].sort();
        const periods=[...new Set(dates.map(bucket))];
        const products=[...groups.values()]
            .filter(p=>p.days.some(r=>r.alcance!=null && r.alcance!=='' && Number.isFinite(Number(r.alcance))))
            .map(p=>{
            p.days.sort((a,b)=>a.dia.localeCompare(b.dia));
            const last=p.days.at(-1);
            const total=p.days.reduce((s,r)=>s+Number(r.faturamento||0),0);
            return {...p, media:last.media_diaria, estoque:last.estoque, alcance:last.alcance, total};
        });
        if(view==='alcance')for(const product of products){
            const sums=periods.map(key=>{
                const values=product.days.filter(r=>bucket(r.dia)===key&&r.faturamento!=null&&r.faturamento!==''&&Number.isFinite(Number(r.faturamento))).map(r=>Number(r.faturamento));
                return values.length?values.reduce((a,b)=>a+b,0):null;
            }).filter(value=>value!=null);
            product.media=sums.length?sums.reduce((a,b)=>a+b,0)/sums.length:null;
            product.total=sums.length?sums.reduce((a,b)=>a+b,0):null;
        }
        const compareText=(a,b)=>String(a??'').localeCompare(String(b??''),'pt-BR',{numeric:true,sensitivity:'base'});
        products.sort((a,b)=>{
            if(a[sortKey]==null || b[sortKey]==null){
                if(a[sortKey]!=null)return -1;
                if(b[sortKey]!=null)return 1;
            }
            let comparison=0;
            if(sortKey==='unidade')comparison=compareText(names[a.unidade],names[b.unidade]);
            else if(sortKey==='produto'||sortKey==='descricao')comparison=compareText(a[sortKey],b[sortKey]);
            else if(a[sortKey]!=null&&b[sortKey]!=null)comparison=Number(a[sortKey])-Number(b[sortKey]);
            return comparison*(ascending?1:-1)||compareText(names[a.unidade],names[b.unidade])||compareText(a.produto,b.produto);
        });
        const sortHeader=(key,label)=>`<th aria-sort="${key===sortKey?(ascending?'ascending':'descending'):'none'}"><button class="alcance-sort" data-sort="${key}">${label} ${key===sortKey?(ascending?'↑':'↓'):'↕'}</button></th>`;
        const heads=periods.map(d=>`<th>${escape(period==='mes'?d.slice(5)+'/'+d.slice(0,4):br(d))}</th>`).join('');
        const summaries=view==='alcance'?[['media','Média (TON/'+({dia:'dia',semana:'semana',mes:'mês'}[period])+')'],['estoque','Saldo atual (TON)'],['alcance','Alcance (dias)'],['total','Cons. Total (TON)']]:[['media','Média diária (TON/dia)'],['estoque','Saldo atual (TON)'],['alcance','Alcance (dias)'],['total','Fat. total (TON)']];
        let rowIndex=0;
        const body=products.map(p=>{
            const cells=periods.map(key=>{
                const ds=p.days.filter(r=>bucket(r.dia)===key);
                const value=(view==='faturamento'||view==='alcance')?(ds.some(r=>r.faturamento!=null)?ds.reduce((s,r)=>s+Number(r.faturamento||0),0):null):ds.at(-1)?.[view];
                return `<td>${format(value == null ? null : Number(value)/1000)}</td>`;
            }).join('');
            return `<tr class="alcance-product-row ${rowIndex++%2===0?'alcance-row-light':'alcance-row-alternate'}"><td>${escape(p.produto)}</td><th scope="row">${escape(p.descricao)}</th><td>${escape(names[p.unidade]||p.unidade)}</td><td>TON</td>${cells}${summaries.map(([k])=>`<td>${format(p[k] == null ? null : (k==='alcance' ? p[k] : Number(p[k])/1000))}</td>`).join('')}</tr>`;
        }).join('');
        ui.table.innerHTML=products.length?`<table class="diario-alcance" style="width:100%;min-width:calc(var(--code-width) + var(--indicator-width) + var(--company-width) + var(--unit-width) + 4 * var(--summary-width) + ${periods.length*120}px)"><colgroup><col style="width:var(--code-width)"><col style="width:var(--indicator-width)"><col style="width:var(--company-width)"><col style="width:var(--unit-width)">${periods.map(()=>'<col>').join('')}${summaries.map(()=>'<col style="width:var(--summary-width)">').join('')}</colgroup><thead><tr>${sortHeader('produto','Código')}${sortHeader('descricao','Produto')}${sortHeader('unidade','Unidade')}<th>UN</th>${heads}${summaries.map(([k,l])=>sortHeader(k,l)).join('')}</tr></thead><tbody>${body}</tbody></table>`:'<p>Nenhum produto encontrado.</p>';
        requestAnimationFrame(()=>{ui.table.scrollLeft=ui.table.scrollWidth;});
    }
    function updateHeader(value, token) {
        if (token!==sequence) return;
        const date=value?new Date(value):null;
        if(date&&!Number.isNaN(date.getTime())) $('pcpUltimaAtualizacao').textContent=date.toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})+' - '+date.toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour12:false});
    }
    async function refreshHeader(result, token) {
        if(result.ultima_atualizacao){updateHeader(result.ultima_atualizacao,token);return;}
        try {
            const health=await apiGet(APP_CONFIG.endpoints.health,{}, {silent:true});
            if(health.ok)updateHeader(health.ultima_carga,token);
        } catch (_) {}
    }
    async function load() {
        if(window.PortalFilterUI?.defer(()=>load(),2))return;
        const token=++sequence;controller?.abort();controller=new AbortController();ui.status.textContent='Consultando estoque e faturamento…';
        try {
            const result=await apiGet('/api/pcp/alcance-estoque',{inicio:ui.start.value,fim:ui.end.value,unidade:ui.unit.value||'10,111'},{silent:true,signal:controller.signal});
            if(token!==sequence)return;
            if(!result.ok||!Array.isArray(result.dados))throw Error('Resposta incompleta.');
            rows=result.dados;render();refreshHeader(result,token);ui.status.textContent='Vendas até D−1 · Estoque conforme carga de cada dia';
        }catch(e){if(token===sequence&&e.name!=='AbortError'){ui.status.textContent='Consulta indisponível. Confira a API de Alcance de Estoque.';ui.table.replaceChildren();}}
    }
    reset();PcpMulti.enhance($('alcanceFilters'));
    $('alcanceAtualizar').onclick=load;$('alcanceLimpar').onclick=()=>{reset();view='alcance';period='dia';sortKey='alcance';ascending=true;document.querySelectorAll('#alcanceVisao button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));document.querySelectorAll('#alcancePeriodo button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)));load();};ui.unit.onchange=ui.start.onchange=ui.end.onchange=load;ui.product.oninput=render;
    for(const [id,attr,assign] of [['alcanceVisao','view',v=>view=v],['alcancePeriodo','period',v=>period=v]]){
        $(id).onclick=e=>{const b=e.target.closest('button');if(!b)return;assign(b.dataset[attr]);$(id).querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render();};
    }
    ui.table.onclick=e=>{const b=e.target.closest('[data-sort]');if(b){ascending=sortKey===b.dataset.sort?!ascending:true;sortKey=b.dataset.sort;render();}};
    $('alcanceFx').onclick=()=>$('alcanceFormula').showModal();window.PortalFilterUI?.setApplyTask(()=>load());load();
})();
