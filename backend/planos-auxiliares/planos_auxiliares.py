from pathlib import Path
import re,json,hashlib
from decimal import Decimal,ROUND_HALF_UP
from datetime import datetime
from zoneinfo import ZoneInfo
def closed(period):return period < datetime.now(ZoneInfo("America/Sao_Paulo")).strftime("%Y-%m")
def cents(v):return v.quantize(Decimal("0.01"),rounding=ROUND_HALF_UP)

def money(s):
 s=re.sub(r"\s+","",s);negative=s.startswith('(');s=s.strip('()');return Decimal(s.replace('.','').replace(',','.'))*(-1 if negative else 1)
def parse(path,state):
 from bs4 import BeautifulSoup
 soup=BeautifulSoup(Path(path).read_text(encoding='utf-8'),'html.parser');details=[];totals={};general={};columns=[];width=0;outside=False;context=False
 for tr in soup.find_all('tr'):
  if tr.find('table'):continue
  cells=tr.find_all(['td','th'],recursive=False);a=[c.get_text(' ',strip=True) for c in cells]
  if not a:continue
  if a[0]=='Sem Plano':outside=True
  if a[0].startswith(state['unidade']+' -') and any(x.startswith(state['plano']+' -') for x in a):context=True
  header=[]
  for c,v in zip(cells,a):header.extend([v]+['']*(int(c.get('colspan',1))-1))
  dates=[(i,re.fullmatch(r'\d{2}/(\d{2})/(\d{2})',v)) for i,v in enumerate(header)];dates=[(i,m)for i,m in dates if m]
  if dates:
   width=dates[0][0];columns=[(i,'20'+m[2]+'-'+m[1])for i,m in dates]
  if a[0]=='TOTAL GERAL':
   expanded=[]
   for c,v in zip(cells,a):expanded.extend([v]+['']*(int(c.get('colspan',1))-1))
   general={m:str(money(expanded[i])) for i,m in columns};continue
  if outside:continue
  if a[0]=='TOTAL' and width==6:
   expanded=[]
   for c,v in zip(cells,a):expanded.extend([v]+['']*(int(c.get('colspan',1))-1))
   totals={m:str(money(expanded[i]))for i,m in columns}
  elif width==6 and len(a)>6 and a[0].isdigit() and a[2].isdigit() and a[4].isdigit():
   details.append(dict(conta=a[0],nome_conta=a[1],analitico=a[2],nome_analitico=a[3],centro=a[4],nome_centro=a[5],valores={m:str(money(a[i]))for i,m in columns}))
 if not context or not totals or not general:raise ValueError('Contexto ou totais oficiais ausentes')
 return dict(unidade=state['unidade'],plano=state['plano'],processo=state['processo'],detalhes=details,totais=totals,total_geral=general,sem_plano=outside,sha256=hashlib.sha256(Path(path).read_bytes()).hexdigest())

def create_router(banco):
 from fastapi import APIRouter,Request,HTTPException,Query
 from pcp_paradas import acesso_autorizado
 router=APIRouter()
 @router.get('/planos-auxiliares')
 def data(request:Request,unidade:str=Query(...,pattern='^(10|111)$'),plano:str=Query(...,pattern='^(35[5-9]|36[0-4]|366)$'),periodo:str=Query(...,pattern='^20[0-9]{2}-(0[1-9]|1[0-2])$')):
  if not acesso_autorizado(request):raise HTTPException(403,'Abra pelo portal para validar sua sessão.')
  with banco() as c:
   r=c.execute("SELECT dados,carregado_em FROM pcp.planos_auxiliares_documentos WHERE unidade=%s AND plano=%s AND dados->'totais' ? %s ORDER BY referencia DESC,carregado_em DESC LIMIT 1",(unidade,plano,periodo)).fetchone()
   cost=c.execute("SELECT custos->>%s valor FROM pcp.custo_transformacao_mensal WHERE unidade=%s AND mes=%s::date",(plano,unidade,periodo+'-01')).fetchone()
  if not r:return {'ok':True,'disponivel':False,'mensagem':'Plano ainda em coleta para esta unidade e período.'}
  d=r['dados'];rows=[{**x,'valor':x['valores'][periodo]}for x in d['detalhes']];soma=sum((Decimal(x['valor'])for x in rows),Decimal(0));total=Decimal(d['totais'][periodo]);geral=Decimal(d['total_geral'][periodo]);valor=Decimal(cost['valor'])if cost and cost['valor'] is not None else None
  warnings=[]
  if closed(periodo) and cents(soma)!=cents(total):warnings.append('Soma dos lançamentos diferente do total do plano.')
  if closed(periodo) and valor is not None and cents(valor)!=cents(total):warnings.append('Plano Auxiliar diferente do custo: revisar e atualizar o Plano Auxiliar no Agrosys.')
  return dict(ok=True,disponivel=True,unidade=unidade,plano=plano,periodo=periodo,dados=rows,soma=str(soma),total_plano=str(total),total_geral=str(geral),custo=str(valor)if valor is not None else None,diferenca=str(total-valor)if valor is not None else None,avisos=warnings,processo=d['processo'],carregado_em=r['carregado_em'].isoformat())
 @router.get('/avisos-planos-auxiliares')
 def warnings(request:Request):
  if not acesso_autorizado(request):raise HTTPException(403,'Abra pelo portal para validar sua sessão.')
  with banco() as c:
   docs=c.execute("SELECT DISTINCT ON(unidade,plano) unidade,plano,dados FROM pcp.planos_auxiliares_documentos ORDER BY unidade,plano,referencia DESC,carregado_em DESC").fetchall()
   costs=c.execute("SELECT unidade,mes,custos FROM pcp.custo_transformacao_mensal").fetchall()
  lookup={(r['unidade'],r['mes'].strftime('%Y-%m')):r['custos'] for r in costs};out=[]
  for doc in docs:
   d=doc['dados']
   for period,raw in d['totais'].items():
    total=Decimal(raw);general=Decimal(d['total_geral'][period]);soma=sum((Decimal(x['valores'][period])for x in d['detalhes']),Decimal(0));rawcost=lookup.get((doc['unidade'],period),{}).get(doc['plano']);cost=Decimal(str(rawcost))if rawcost is not None else None
    if closed(period) and cost is not None and cents(total)!=cents(cost):out.append(dict(unidade=doc['unidade'],plano=doc['plano'],periodo=period,soma=str(soma),total_plano=str(total),total_geral=str(general),custo=str(cost)if cost is not None else None,diferenca=str(total-cost)if cost is not None else None))
  return {'ok':True,'avisos':out}
 return router
