-- Agregado mensal dos comissionados da Prefeitura a partir da base de holerites do projeto sp-cruzeiro
-- (Postgres com as tabelas folha e folha_rubrica e a função tipo_provento).
-- Mesmas definições de coletor/comissionados.py. Só somas: nenhuma linha por pessoa.
--
-- Uso (no projeto sp-cruzeiro, com o Postgres no ar):
--   docker compose exec -T postgres psql -U cruzeiro -d cruzeiro --csv \
--     < coletor/comissionados_sp_cruzeiro.sql > comissionados.csv
--   python3 coletor/comissionados.py importar comissionados.csv
--
-- grupo = 'mes': uma linha por mês com os totais (n = comissionados).
-- grupo = 'comissionado' ou 'agente_politico': uma linha por função em cada mês (n = pessoas).
WITH base AS (
    SELECT f.id, to_char(f.ano, 'FM0000') || '-' || to_char(f.mes, 'FM00') AS m, f.funcao,
           f.vinculo ILIKE '%COMISS%' AS comissionado, f.vinculo ILIKE '%POLITIC%' AS politico, f.total_proventos
    FROM folha f
    WHERE f.entidade_id = 2          -- Prefeitura
      AND f.mes <= 12                -- a folha do 13º (mês 13) fica de fora
      AND f.ano >= 2021
      AND f.holerite_status = 'ok'
),
incompletos AS (  -- meses em que algum holerite ainda não foi coletado não entram
    SELECT DISTINCT to_char(ano, 'FM0000') || '-' || to_char(mes, 'FM00') AS m
    FROM folha WHERE entidade_id = 2 AND mes <= 12 AND holerite_status NOT IN ('ok', 'indisponivel')
),
horas AS (
    SELECT r.folha_id, sum(r.vencimento) AS valor
    FROM folha_rubrica r
    WHERE r.vencimento IS NOT NULL AND tipo_provento(r.descricao) = 'Horas extras e jornada adicional'
    GROUP BY 1
)
SELECT b.m, 'mes' AS grupo, '' AS funcao,
       count(*) FILTER (WHERE b.comissionado)                                              AS n,
       count(*)                                                                            AS vinculos_folha,
       coalesce(sum(b.total_proventos) FILTER (WHERE b.comissionado), 0)                   AS gasto,
       coalesce(sum(h.valor) FILTER (WHERE b.comissionado AND b.total_proventos IS NOT NULL), 0) AS horas_extras,
       coalesce(sum(b.total_proventos), 0)                                                 AS folha,
       coalesce(sum(h.valor) FILTER (WHERE b.total_proventos IS NOT NULL), 0)              AS horas_extras_folha,
       count(*) FILTER (WHERE b.politico)                                                  AS agentes_politicos,
       coalesce(sum(b.total_proventos) FILTER (WHERE b.politico), 0)                       AS gasto_agentes_politicos
FROM base b LEFT JOIN horas h ON h.folha_id = b.id
WHERE b.m NOT IN (SELECT m FROM incompletos)
GROUP BY b.m
UNION ALL
SELECT b.m, CASE WHEN b.comissionado THEN 'comissionado' ELSE 'agente_politico' END, b.funcao, count(*),
       NULL, NULL, NULL, NULL, NULL, NULL, NULL
FROM base b
WHERE (b.comissionado OR b.politico) AND b.m NOT IN (SELECT m FROM incompletos)
GROUP BY 1, 2, 3
ORDER BY 1, 2 DESC, 3;
