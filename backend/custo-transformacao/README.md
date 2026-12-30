# Custo de Transformação — BI Frigorífico

Rota autenticada: `/api/pcp/comparativo/custo-transformacao`, no mesmo serviço 8010 e Worker do BI Frigorífico. Os dados ficam em `pcp.custo_transformacao_mensal`.

Fonte inicial: relatórios oficiais wsc281r9, Gerencial, empresa 1, sem consolidação, novembro/2026. Unidade 10 processo 4128308; unidade 111 processo 4128310. Os HTMLs foram conferidos contra a planilha fornecida pelo usuário, linhas 92–102 e 112–122 de Custo Mensal. Produção: 5.393.160 e 4.008.610 kg. Custos: R$ 9.939.565,00 e R$ 7.358.861,18. Somente meses importados são apresentados como dados; não há extrapolação de histórico.

Dias de Produção: datas distintas com Cabeças > 0 na base diária PCP. Abate - Total tem prioridade; Recepção de Aves Vivas é usada somente se o Total estiver ausente, conforme regra já aplicada no comparativo do Frigorífico. Novembro conferido: 24 dias na unidade 10, 23 dias na unidade 111. Não contam dias corridos nem turnos duplicados. Ausência de cobertura retorna null, nunca zero por suposição.

Os componentes seguem as 11 contas da planilha: 357, 356, 358, 359, 355, 360, 361, 362, 363, 366 e 364. O parser expande colspan antes de alinhar as colunas e confere a soma com Custo Transfor. Cada registro guarda arquivo original e SHA-256.

Deploy: copiar `custo_transformacao.py` para `/app/custo_transformacao.py` e para a pasta fonte da API. O router de `pcp_comparativo.criar_router_comparativo` inclui `create_router(banco)` antes de retornar o router. O arquivo persistente é `C:/BI_Granja/Banco/postgresql_granja/modulos_persistentes/pcp_comparativo.py`. Reiniciar o serviço para registrar a rota. Em recriação da imagem, incluir esse módulo no build.

Coleta inicial e arquivos originais preservados em `C:/BI_Granja/Automacao/Frigorifico_Custo_20261230`. A conta 4 não foi utilizada. A pausa das demais extrações é independente e não deve ser liberada por este módulo.

## Histórico em segundo plano

Execução local: `C:/BI_Granja/Automacao/Frigorifico_Custo_20261230/historico.py`. Janeiro/2024 a novembro/2026, do mais recente ao mais antigo, unidades 10 e 111. Checkpoints por unidade/mês preservam o número do processo e a conta original. Arquivos BAIXADO não são solicitados novamente. A carga valida o período no cabeçalho, os componentes e Custo Transfor, antes de publicar. O UPSERT só troca registros quando o SHA do arquivo muda. A conta 4 não participa. Estado e falhas: `historico.json`, logs em `historico.log` e `historico.erro.log`.

Os scripts copiados nesta pasta são o registro versionado da instalação local; na execução usam a pasta local como BASE. O coletor deve se chamar `coletar.py` no diretório de execução.
