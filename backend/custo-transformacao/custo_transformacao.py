"""Custos de transformação: wsc281r9 / empresa 1 / unidades 10 e 111."""
from decimal import Decimal
from pathlib import Path
from datetime import date
import json,hashlib,unicodedata
from fastapi import APIRouter,Request,HTTPException
ACCOUNTS=[('357','Embalagem','Custo Embalagem'),('356','Mão de obra','Custo Mao Obra'),('358','Condimento','Custo Condim'),('359','Congelamento','Custo Energia/Congel'),('355','Recep/Abat/Evis/Chil','REC/AB EVIS/CHIL(T)'),('360','Manutenção','MANUT INDUS(T)'),('361','Depreciação','DEPREC IMOBIL(T)'),('362','Apoio','AREAS APOIO(T)'),('363','Administrativo','ADM FRIGOR(T)'),('366','Câmara Est/Exp','CAMAR EST/EXP(T)'),('364','Outros Gastos','OUTROS GASTOS(T)')]
UNITS={'10':'Ave Nova','111':'Real Alimentos'}
def norm(v):return ''.join(c for c in unicodedata.normalize('NFKD',str(v).upper())if not unicodedata.combining(c)).strip()
def money(text):
 s=text.replace('\xa0','').replace(' ','').strip();neg=s.startswith('(');s=s.strip('()');return Decimal(s.replace('.','').replace(',','.'))*(-1 if neg else 1)if s else Decimal(0)
def parse(path,unit):
 from bs4 import BeautifulSoup
 soup=BeautifulSoup(Path(path).read_text(encoding='utf-8'),'html.parser');heads=None;total=None
 for tr in soup.find_all('tr'):
  cells=tr.find_all(['td','th'],recursive=False)
  if not cells:continue
  if norm(cells[0].get_text())=='CODIGO':heads=[norm(c.get_text(' ',strip=True))for c in cells]
  if cells[0].get_text(strip=True)=='Totais:':
   total=[]
   for c in cells:total.extend([c.get_text(' ',strip=True)]+['']*(int(c.get('colspan',1))-1))
 assert heads and total and len(total)==len(heads),'Cabecalho e totais incompatíveis'
 values=dict(zip(heads,total));costs={code:money(values[norm(header)])for code,_,header in ACCOUNTS}
 production=money(values[norm('Produção Mês (KG)')]);amount=money(values[norm('Custo Transfor')])
 assert production>0 and abs(sum(costs.values())-amount)<=Decimal('.02'),'Componentes nao conferem com total oficial'
 return dict(unidade=unit,producao_kg=production,custos=costs,custo_total=amount,arquivo=str(Path(path).resolve()),sha256=hashlib.sha256(Path(path).read_bytes()).hexdigest())
def create_router(banco):
 router=APIRouter()
 @router.get('/custo-transformacao')
 def data(request:Request):
  from pcp_paradas import acesso_autorizado
  if not acesso_autorizado(request):raise HTTPException(403,'Abra pelo portal para validar sua sessão.')
  with banco()as c:
   c.execute('SET LOCAL max_parallel_workers_per_gather=0')
   rows=c.execute("SELECT * FROM pcp.custo_transformacao_mensal ORDER BY mes,unidade").fetchall()
   if not rows:return {'ok':True,'dados':[],'contas':ACCOUNTS,'unidades':UNITS}
   first=min(r['mes']for r in rows);last=max(r['mes']for r in rows);end=date(last.year+last.month//12,last.month%12+1,1)
   days=c.execute("""WITH daily AS(SELECT unidade_codigo,data,sum(quantidade) FILTER(WHERE secao='Abate - Total') abate,sum(quantidade)FILTER(WHERE secao='Recepção de Aves Vivas') recepcao FROM pcp.diario_industria WHERE data>=%s AND data<%s AND unidade_codigo IN('10','111') AND descricao='Cabeças' GROUP BY 1,2)SELECT unidade_codigo,date_trunc('month',data)::date mes,count(*) dias FROM daily WHERE coalesce(abate,recepcao)>0 GROUP BY 1,2""",(first,end)).fetchall()
   counts={(r['unidade_codigo'],r['mes']):r['dias']for r in days}
  output=[]
  for r in rows:
   d=counts.get((r['unidade'],r['mes']));output.append(dict(unidade=r['unidade'],nome=UNITS[r['unidade']],ano=r['mes'].year,mes=r['mes'].month,producao_kg=float(r['producao_kg']),dias_abate=d,producao_diaria=float(r['producao_kg'])/d if d else None,custo_total=float(r['custo_total']),custos={k:float(v)for k,v in r['custos'].items()},carregado_em=r['carregado_em'].isoformat()))
  return {'ok':True,'dados':output,'contas':ACCOUNTS,'unidades':UNITS,'fonte':'Agrosys wsc281r9 · Gerencial · empresa 01','dias_regra':'Cabeças > 0 em Abate - Total; Recepção somente quando Total ausente; datas distintas, sem duplicar turnos.'}
 return router
