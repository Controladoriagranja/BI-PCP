"""Navegador real: historico anual usa os mesmos valores mensais e preserva detalhamentos."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading,functools,runpy,json,calendar,datetime
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(r"C:\BI_Granja\Automacao\PCP_Grafico_Anual_20261203")
OUT.mkdir(exist_ok=True)
fixture=json.loads((ROOT/'tools/fixtures/produtividade-novembro-2026.json').read_text(encoding='utf-8'))
fixture['limit']='2026-12-02'
base=runpy.run_path(str(ROOT/'tools/test_pcp_productivity_browser.py'))['SCRIPT'].replace('__FIXTURE__',json.dumps(fixture,ensure_ascii=False))
override=r"""
const originalApi=apiGet;
window.apiGet=async(endpoint,params={},options={})=>{
 const response=await originalApi(endpoint,params,options);
 if(endpoint==='/api/pcp/comparativo/cirurgico-geral'){
  if(String(params.mes||'').split(',').length===12)window.annualRequests=(window.annualRequests||0)+1;
  response.indicadores=[{ordem:1,nome:'Família Asa + Volta',meta:.0883},{ordem:11,nome:'% Cond (Tot+Par Quilos)',meta:.03,sentido:'menor'},{ordem:15,nome:'Paradas de produção (min)',unidade:'min',meta:30},{ordem:16,nome:'Aderência ao plano',meta:.85}];
  if(String(params.mes||'').split(',').length===12){const sample=response.dias[0];response.dias=['2026-01-05','2026-06-15','2026-12-02'].map(data=>({...sample,data}));const empty=data=>({...sample,data,valores:Object.fromEntries(['1','2','10','111'].map(key=>[key,Array(16).fill(null)]))});response.dias.push(empty('2026-01-06'));const zero=empty('2026-01-07');zero.valores['10'][0]=0;response.dias.push(zero);const real=empty('2026-01-08');real.valores['111'][0]=.12;response.dias.push(real);window.annualPayload=response;}
  response.mensal=String(params.mes||12).split(',').map(m=>({mes:'2026-'+m.padStart(2,'0'),metas_paradas:{'1':Number(m)*30,'2':Number(m)*30,'10':Number(m)*60,'111':Number(m)*30},valores:Object.fromEntries(['1','2','10','111'].map((key,i)=>[key,[(key==='111'&&m==='6'?.09:.08+Number(m)/1000+i/100),...Array(9).fill(null),.03,...Array(3).fill(null),(m==='12'?(i===2?0:3):Number(m)*400+i),m==='7'?null:.5+Number(m)/100]]))}));
 }
 if(endpoint==='/api/pcp/comparativo/cirurgico-geral'&&String(params.mes||'').split(',').length!==12)window.dailyPayload=response;
 return response;
};
"""
files=['filters.js','pcp-multiselect.js','pcp-report-model.js','pcp-table-sort.js','pcp-condenacoes-period.js','pcp-condenacoes.js','pcp-paradas.js','pcp-annual-history.js','pcp-cirurgico.js','pcp-report.js']
PAGE='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/css/app.css"><link rel="stylesheet" href="/assets/vendor/geist/index.css"><link rel="stylesheet" href="/assets/css/pcp.css"></head><body class="pcp-report"><div class="app-shell"><header class="page-header"><div><h1>Comparativo x Cirúrgico Geral</h1><p></p></div><div class="header-toolbar"></div></header><section class="card filter-card"></section><div id="mensagemErro" class="hidden"></div><p id="estadoConsulta"></p><main id="pcpConteudo"></main></div><script src="/assets/vendor/echarts/echarts.min.js"></script><script src="/assets/js/config.js"></script>'+f'<script>{base}{override}</script>'+''.join(f'<script src="/assets/js/{name}"></script>' for name in files)+'</body></html>'
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path.startswith('/test.html'):
   data=PAGE.encode('utf-8');self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(data)
  else:super().do_GET()

def main():
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start()
 results=[]
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(channel='msedge',headless=True)
   for width in [1920,1366,390]:
    page=browser.new_page(viewport={'width':width,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}/test.html?relatorio=g8&ano=2026&mes=12');page.wait_for_selector('#cgMensal [data-cg-annual]')
    assert page.locator('#cgDiario .cg-table thead tr').first.locator('th').nth(1).inner_text()=='Meta / Cirúrgico'
    assert page.locator('#cgMensal .cg-table thead tr').first.locator('th').nth(1).inner_text()=='Meta / Cirúrgico'
    assert page.evaluate("Array.from({length:16},(_,i)=>PcpAnnualHistory.referenceLabel({ordem:i+1}))")==['Cirúrgico']*10+['Meta']*6
    assert page.locator('#cgDiario [data-cg-annual]').count()==0
    assert page.locator('#cgDiario [data-cg-daily]').count()==4
    assert page.locator('#pcpConteudo [data-cg-indicator="1"]').count()==0
    assert page.locator('#pcpConteudo [data-cg-indicator="11"]').count()==2
    assert page.locator('#pcpConteudo [data-cg-indicator="15"]').count()==2
    assert page.locator('#pcpConteudo [data-cg-indicator="16"]').count()==2
    assert page.locator('#cgMensal [data-cg-annual]').count()==4
    initial=page.locator('#cgDiario').inner_text()
    page.locator('#cgMensal [data-cg-annual="1"]').click()
    page.wait_for_function("document.querySelector('.cg-annual-status').textContent.includes('meses com dados')")
    snapshot=page.evaluate("""()=>{const d=document.querySelector('.cg-annual-dialog'),c=echarts.getInstanceByDom(d.querySelector('.cg-annual-chart')),o=c.getOption();return {title:d.querySelector('h2').textContent,series:o.series.slice(0,4).map(s=>s.data),labels:o.xAxis[0].data,overflow:d.scrollWidth>d.clientWidth+2}}""")
    assert len(snapshot['labels'])==12 and len(snapshot['series'])==4
    # Rótulos reais renderizados seguem visíveis em todos os meses desenhados.
    visibility=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart'));return c.getModel().getSeries().map(s=>{const data=s.getData();return Array.from({length:data.count()},(_,i)=>{const el=data.getItemGraphicEl(i),t=el?.getTextContent();return t?{hidden:!!t.ignore,text:t.style.text}:null}).filter(Boolean)})}""")
    assert all(not label['hidden'] and label['text'] for series in visibility for label in series)

    assert abs(snapshot['series'][2][0]-.101)<1e-9
    assert not snapshot['overflow']
    assert page.locator('#cgAnnualUnitMulti').count()==0
    reference=page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series.at(-1)")
    assert reference['name'].startswith('Cirúrgico') and reference['lineStyle']['type']=='dashed'
    assert reference['data']==[.0883]*12
    assert page.evaluate("Object.values(echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().legend[0].selected).every(Boolean)")
    # A legenda altera apenas a janela; filtro e tabelas da página ficam intactos.
    for name in ['1º turno - AN','2º turno - AN']:
     page.evaluate("name=>echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).dispatchAction({type:'legendToggleSelect',name})",name)
    page.wait_for_function("document.querySelector('.cg-annual-context').textContent==='2026 · Ave Nova - AN + Real Alimentos'")
    assert page.evaluate("document.getElementById('cgUnidade').value")==''
    assert page.locator('#cgDiario').inner_text()==initial
    assert 'Ave Nova - AN + Real Alimentos' in page.locator('.cg-annual-context').inner_text()
    layout=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')),s=c.getOption().series.filter(x=>['Ave Nova - AN','Real Alimentos'].includes(x.name));return [4,5,6].map(i=>s.map(x=>{const center=c.convertToPixel({yAxisIndex:0},x.data[i]);return x.labelLayout({dataIndex:i,rect:{x:100,width:10,y:center-5,height:10},labelRect:{height:16}}).y-center}))}""")
    assert layout[0][0]>0 and layout[0][1]<0
    assert layout[1][0]<0 and layout[1][1]>0
    assert layout[2][0]>0 and layout[2][1]<0
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series.slice(2,4).map(s=>s.itemStyle.color)")==['#168cff','#b51f32']
    assert page.locator('.cg-annual-dialog').bounding_box()['height']<800 if width>700 else True
    page.screenshot(path=str(OUT/f'historico-{width}.png'),full_page=True)
    assert page.locator('.cg-annual-detail').count()==0
    page.locator('.cg-annual-close').click()
    # O ícone diário usa os valores da tabela, sem consulta extra nem janela antiga.
    page.locator('#cgDiario [data-cg-daily="1"]').click()
    page.wait_for_function("document.querySelector('.cg-annual-status').textContent.includes('dias com dados')")
    assert 'Evolução diária' in page.locator('#cgAnnualTitle').inner_text()
    daily=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')),o=c.getOption();return {labels:o.xAxis[0].data,values:o.series[2].data,expected:window.annualPayload.dias.filter(r=>r.data<=window.annualPayload.data_limite).sort((a,b)=>a.data.localeCompare(b.data)).map(r=>r.valores['10'][0]).filter(v=>v!=null)}}""")
    assert [v for v in daily['values'] if v is not None]==daily['expected']
    assert daily['labels']==['05/01/2026','07/01/2026','08/01/2026','15/06/2026','02/12/2026']
    assert daily['values'][1]==0
    for name in ['1º turno - AN','2º turno - AN','Real Alimentos']:
     page.evaluate("name=>echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).dispatchAction({type:'legendToggleSelect',name})",name)
    page.wait_for_function("document.querySelector('.cg-annual-context').textContent==='2026 · Ave Nova - AN'")
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().xAxis[0].data")==['05/01/2026','07/01/2026','15/06/2026','02/12/2026']
    assert page.evaluate("document.getElementById('cgUnidade').value")==''
    page.screenshot(path=str(OUT/f'evolucao-diaria-{width}.png'),full_page=True)
    page.locator('.cg-annual-close').click()
    assert page.locator('#cgDiario').inner_text()==initial
    # Restricao de unidade nao altera os valores mensais nem traz outro turno.
    page.evaluate("const u=document.getElementById('cgUnidade');u.value='111';u.dispatchEvent(new Event('change',{bubbles:true}));")
    page.locator('#cgMensal [data-cg-annual="15"]').click();page.wait_for_function("document.querySelector('.cg-annual-status').textContent.includes('meses com dados')")
    page.screenshot(path=str(OUT/f'paradas-zero-{width}.png'),full_page=True)
    # Ao reabrir, a seleção da página é preservada, incluindo legenda e resumo.
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().legend[0].selected['Real Alimentos']")
    assert page.evaluate("['1º turno - AN','2º turno - AN','Ave Nova - AN','Real Alimentos'].filter(n=>echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().legend[0].selected[n]).length")==1
    assert page.locator('.cg-annual-context').inner_text()=='2026 · Real Alimentos'
    data=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')),s=c.getOption().series;return {values:s[3].data,count:s.length,meta:s.at(-1).data,style:s.at(-1).lineStyle.type,step:s.at(-1).step,color:s.at(-1).lineStyle.color}}""")
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series[3].itemStyle.color")== '#b51f32'
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series[3].label.position")== 'top'
    assert data['values']==[m*400+3 for m in range(1,12)]+[3]
    assert data['count']==5 and data['style']=='dashed'
    assert data['step']=='middle' and data['color']=='#555555'
    assert reference['lineStyle']['color']=='#bd7200'
    assert data['meta']==[sum(datetime.date(2026,m,d).weekday()!=6 for d in range(1,calendar.monthrange(2026,m)[1]+1))*30 for m in range(1,13)]
    bounds=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')),o=c.getOption(),s=o.series[3];const y=s.labelLayout({dataIndex:11,rect:{x:100,width:10,y:c.convertToPixel({yAxisIndex:0},3)-5,height:10},labelRect:{height:16}}).y;return {min:o.yAxis[0].min({min:0,max:4403}),y,bottom:c.getHeight()-45}}""")
    assert bounds['min']==0 and bounds['y']>=55 and bounds['y']+16<=bounds['bottom']
    page.locator('.cg-annual-close').click()
    page.locator('#cgMensal [data-cg-annual="16"]').click();page.wait_for_function("document.querySelector('.cg-annual-status').textContent.includes('meses com dados')")
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series[3].data[6]") is None
    assert page.evaluate('window.annualRequests')==1, 'Trocar indicador ou unidade não deve repetir a consulta anual'
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series.filter(s=>!s.name.startsWith('Meta')).every(s=>s.labelLine.show===false)")
    page.locator('.cg-annual-close').click()
    selected_day=page.evaluate("window.dailyPayload.dias.find(r=>r.data<=window.dailyPayload.data_limite).data")
    page.evaluate("day=>{const d=document.getElementById('cgDia');d.value=day;d.dispatchEvent(new Event('change',{bubbles:true}));}",selected_day)
    page.locator('#cgDiario [data-cg-daily="15"]').click()
    page.wait_for_function("document.querySelector('.cg-annual-status').textContent.includes('dias com dados')")
    detail=page.evaluate("""()=>{const c=echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')),o=c.getOption();return {labels:o.xAxis[0].data,meta:o.series.at(-1).data,selected:o.legend[0].selected}}""")
    assert detail['labels']==['05/01/2026','15/06/2026','02/12/2026']
    assert detail['meta']==[30]*3 and detail['selected']['Real Alimentos']
    assert page.evaluate("echarts.getInstanceByDom(document.querySelector('.cg-annual-chart')).getOption().series.at(-1).markLine.data[0].yAxis")==30
    # Escape fecha modal e descarta o grafico.
    page.keyboard.press('Escape');assert page.locator('.cg-annual-dialog[open]').count()==0
    assert not errors,errors
    results.append({'width':width,'ok':True,'daily_and_monthly_icons':True,'months':12,'daily_preserved':True,'unit_preserved':True,'stops_are_monthly_totals':True,'missing_not_zero':True})
    page.close()
   browser.close()
 finally:server.shutdown()
 (OUT/'resultado.json').write_text(json.dumps(results,indent=2),encoding='utf-8');print(json.dumps(results))
if __name__=='__main__':main()
