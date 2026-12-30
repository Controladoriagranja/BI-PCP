from pathlib import Path
import sys,json,time,datetime,subprocess,msvcrt,calendar
from decimal import Decimal
from psycopg2.extras import Json
BASE=Path(__file__).resolve().parent
sys.path.insert(0,r'C:\BI_Granja\API\api_zootecnico');from custo_transformacao import parse
sys.path.insert(0,r'\\192.168.1.139\Controladoria\BI_Granja\PortalBI\BI_Suprimentos_novo\etl');from suprimentos_store import connection
lock=(BASE/'historico.lock').open('a+b');lock.write(b'0');lock.flush();lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
statefile=BASE/'historico.json';state=json.loads(statefile.read_text(encoding='utf-8'))if statefile.exists()else {'concluidos':[],'falhas':[]}
def save():
 state['atualizado_em']=datetime.datetime.now().isoformat();tmp=statefile.with_suffix('.tmp');tmp.write_text(json.dumps(state,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(statefile)
def publish(year,month):
 for unit in ('10','111'):
  folder=BASE/'extracoes'/f'{year}{month:02}_{unit}';info=json.loads((folder/'estado.json').read_text(encoding='utf-8'));assert info['status']=='BAIXADO'
  path=Path(info['arquivo']);from bs4 import BeautifulSoup
  header=BeautifulSoup(path.read_text(encoding='utf-8'),'html.parser').get_text(' ',strip=True)[:900]
  assert f'01/{month:02}/{year}' in header and f'{calendar.monthrange(year,month)[1]:02}/{month:02}/{year}'in header,'Periodo do relatorio divergente'
  r=parse(path,unit)
  with connection()as c,c.cursor()as q:
   q.execute("INSERT INTO pcp.custo_transformacao_mensal(unidade,mes,producao_kg,custos,custo_total,arquivo,sha256)VALUES(%s,%s,%s,%s,%s,%s,%s)ON CONFLICT(unidade,mes)DO UPDATE SET producao_kg=excluded.producao_kg,custos=excluded.custos,custo_total=excluded.custo_total,arquivo=excluded.arquivo,sha256=excluded.sha256,carregado_em=now()WHERE custo_transformacao_mensal.sha256<>excluded.sha256",(unit,datetime.date(year,month,1),r['producao_kg'],Json({k:str(v)for k,v in r['custos'].items()}),r['custo_total'],r['arquivo'],r['sha256']))
for index in range(2026*12+10,2024*12-1,-1):
 year,offset=divmod(index,12);month=offset+1;key=f'{year}-{month:02}'
 if key in state['concluidos']:continue
 state.update(status='COLETANDO',periodo=key);save()
 success=False
 for attempt in range(1,4):
  state['tentativa']=attempt;save()
  try:
   subprocess.run([sys.executable,'-u',str(BASE/'coletar.py'),'--ano',str(year),'--mes',str(month)],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
   publish(year,month);state['concluidos'].append(key);save();success=True;print('IMPORTADO E CONFERIDO',key,flush=True);break
  except Exception as e:
   state['ultimo_erro']=str(e);save();print('PENDENTE',key,str(e),flush=True)
   if attempt<3:time.sleep(60)
 if not success:state['falhas'].append(key);save()
state['status']='OK'if not state['falhas']else'PARCIAL';save()
