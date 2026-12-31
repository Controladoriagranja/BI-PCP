from pathlib import Path
import sys,json,time
from psycopg2.extras import Json
BASE=Path(__file__).resolve().parent
sys.path.insert(0,r'\\192.168.1.139\Controladoria\BI_Granja\PortalBI\BI_Suprimentos_novo\etl')
from suprimentos_store import connection
from planos_auxiliares import parse

def run():
 count=0
 with connection() as c:
  with c.cursor() as q:
   q.execute("CREATE TABLE IF NOT EXISTS pcp.planos_auxiliares_documentos(unidade text NOT NULL,plano text NOT NULL,referencia date NOT NULL,dados jsonb NOT NULL,carregado_em timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(unidade,plano,referencia))")
   q.execute("REVOKE ALL ON pcp.planos_auxiliares_documentos FROM PUBLIC")
   for p in BASE.glob('extracoes/*/relatorio.html'):
    state=json.loads((p.parent/'estado.json').read_text(encoding='utf-8'));d=parse(p,state)
    q.execute("INSERT INTO pcp.planos_auxiliares_documentos(unidade,plano,referencia,dados) VALUES(%s,%s,%s,%s) ON CONFLICT(unidade,plano,referencia) DO UPDATE SET dados=excluded.dados,carregado_em=now() WHERE planos_auxiliares_documentos.dados->>'sha256' IS DISTINCT FROM excluded.dados->>'sha256'",(d['unidade'],d['plano'],'2026-12-01',Json(d)))
    count+=1
 print('PLANOS IMPORTADOS',count,flush=True)
 return count
if __name__=='__main__':
 while True:
  try:
   n=run()
   if '--once' in sys.argv or n>=22:break
  except Exception as e:
   print(type(e).__name__,str(e),flush=True)
   if '--once' in sys.argv:raise
  time.sleep(30)
