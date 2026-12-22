-- Histórico de alcance: a média é recalculada para cada data de referência.
CREATE OR REPLACE FUNCTION pcp.alcance_estoque_bi(inicio date, fim date, unidades text[])
RETURNS TABLE(unidade text, produto text, descricao text, dia date,
              estoque numeric, faturamento numeric, media_diaria numeric, alcance numeric)
LANGUAGE sql STABLE AS $$
WITH dias AS (
 SELECT d::date AS dia FROM generate_series($1::timestamp,$2::timestamp,interval '1 day') d
), empresas(unidade,empresa) AS (VALUES ('10','Ave Nova'),('111','Real Alimentos')),
cargas AS (
 SELECT DISTINCT ON (u.unidade,coalesce(e.data_referencia,e.data))
 u.unidade,coalesce(e.data_referencia,e.data) dia,e.carga_id
 FROM pcp.estoque_online e JOIN empresas u ON e.empresa=u.empresa AND ltrim(btrim(e.unidade_codigo),'0')=u.unidade
 WHERE u.unidade=ANY($3) AND e.secao='Estoque' AND e.carga_id IS NOT NULL
 AND coalesce(e.data_referencia,e.data) BETWEEN $1 AND $2
 ORDER BY u.unidade,coalesce(e.data_referencia,e.data),e.importado_em DESC,e.carga_id DESC
), estoque_base AS (
 SELECT c.unidade,c.dia,ltrim(btrim(e.codigo),'0') codigo,e.descricao_produto descricao,e.saldo_atual::numeric saldo
 FROM cargas c JOIN empresas u ON u.unidade=c.unidade JOIN pcp.estoque_online e ON e.carga_id=c.carga_id
 AND coalesce(e.data_referencia,e.data)=c.dia AND e.empresa=u.empresa AND ltrim(btrim(e.unidade_codigo),'0')=c.unidade
 WHERE e.secao='Estoque' AND nullif(ltrim(btrim(e.codigo),'0'),'') IS NOT NULL
), estoque AS (
 SELECT unidade,dia,CASE WHEN unidade='111' AND codigo ~ '^1[0-9]{3}$' THEN ltrim(substr(codigo,2),'0') ELSE codigo END produto,
 max(descricao) descricao, CASE WHEN count(*)=count(DISTINCT codigo) THEN sum(saldo) END estoque
 FROM estoque_base GROUP BY 1,2,3
), vendas_base AS (
 SELECT u.unidade,f.data::date dia,ltrim(btrim(f.produto),'0') codigo,f.produto_descricao descricao,f.peso::numeric peso
 FROM comercial.faturamento_cfop f JOIN empresas u ON ltrim(btrim(f.unidade_documento),'0')=u.unidade
 WHERE u.unidade=ANY($3) AND f.data>=($1-interval '3 months')::date
 AND f.data<least($2+1,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date)
 AND translate(lower(coalesce(f.cfop_descricao, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') NOT LIKE '%remessa%'
 AND translate(lower(coalesce(f.cfop_descricao, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') NOT LIKE '%outras saidas%' AND nullif(ltrim(btrim(f.produto),'0'),'') IS NOT NULL
), vendas AS (
 SELECT unidade,dia,CASE WHEN unidade='111' AND codigo ~ '^1[0-9]{3}$' THEN ltrim(substr(codigo,2),'0') ELSE codigo END produto,
 max(descricao) descricao,sum(peso) faturamento FROM vendas_base GROUP BY 1,2,3
), produtos AS (
 SELECT unidade,produto,max(descricao) descricao FROM (
 SELECT unidade,produto,descricao FROM estoque WHERE estoque<>0
 UNION ALL SELECT unidade,produto,descricao FROM vendas
 ) p GROUP BY 1,2
), serie AS (
 SELECT p.unidade,p.produto,p.descricao,d.dia,e.estoque,
 CASE WHEN d.dia<(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date THEN coalesce(v.faturamento,0) END faturamento,
 h.total/nullif(d.dia-(d.dia-interval '3 months')::date,0) media_diaria
 FROM produtos p CROSS JOIN dias d
 LEFT JOIN estoque e ON e.unidade=p.unidade AND e.produto=p.produto AND e.dia=d.dia
 LEFT JOIN vendas v ON v.unidade=p.unidade AND v.produto=p.produto AND v.dia=d.dia
 LEFT JOIN LATERAL (SELECT sum(x.faturamento) total FROM vendas x WHERE x.unidade=p.unidade AND x.produto=p.produto AND x.dia>= (d.dia-interval '3 months')::date AND x.dia<d.dia) h ON true
)
SELECT unidade,produto,descricao,dia,estoque,faturamento,media_diaria,
 CASE WHEN estoque>=0 AND media_diaria>0 THEN estoque/media_diaria END
 FROM serie ORDER BY unidade,produto,dia;
$$;
