# Bloqueio balança


## Dias do Comparativo x Cirúrgico (14/12/2026)

- Dias sem valores nos indicadores selecionados ficam ocultos. Zero informado é preservado.
- Domingo pertence à segunda-feira seguinte na visão de rendimento. Os fatos originais não são alterados.
- Razões industriais usam os numeradores e denominadores de cada data original, consolidados antes da divisão; não se somam percentuais.
- OC bloqueadas e carregadas somam as contagens originais de domingo e segunda; o percentual é recalculado. O detalhamento consulta essas duas datas, mantendo Dt Saída e Data Bloqueio originais.
- A data de destino deve respeitar D−1. Domingo pendente entra quando a segunda-feira estiver dentro desse limite.
- Viradas de mês/ano seguem a segunda-feira de destino, consultando também o domingo anterior ao começo do período.
- Paradas somam minutos e a aderência soma as contagens dos produtos planejados. A coleta original e a visão de produtividade mantêm suas datas originais.

Implementação da API: Banco/postgresql_granja/modulos_persistentes/pcp_comparativo.py e pcp_balanca.py. Testes e conferência: Automacao/PCP_Domingo_20261214.
