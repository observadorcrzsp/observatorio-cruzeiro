"""Testes do coletor do portal para emendas. As respostas da API são inventadas (nada é real)."""
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(AQUI), "coletor"))
import emendas_portal as ep  # noqa: E402


class PortalFalso:
    """Faz o papel da API do portal e conta as consultas por caminho."""

    def __init__(self):
        self.consultas = []
        self.pago = "R$ 936,00"
        self.pagamentos = {2024: [
            {"nr_tp_lancamento_caixa": "1/2024", "estorno": 0.0, "dt_movimento": "2024-10-01", "vl_movimento": 64.0},
            {"nr_tp_lancamento_caixa": "2/2024", "estorno": 0.0, "dt_movimento": "2024-10-15", "vl_movimento": 936.0}]}

    def __call__(self, caminho, params):
        self.consultas.append(caminho)
        if caminho == "emendas_parlamentares/receitas":
            if params["ano_emenda"] == 2024 and params["esfera_governo"] == "1":
                return {"receitas": [{"id_emenda_parlamentar": "7", "ano_emenda": "2024", "nr_emenda": "202499990001",
                                      "ds_autoria": "FULANO EXEMPLO", "ds_situacao": "Em Execução", "vl_previsto": "R$ 100.000,00"}]}
            return {"receitas": []}
        if caminho == "emendas_parlamentares/detalhes-emenda":
            return {
                "emenda": {"objeto": "Obra de exemplo", "ds_tp_emenda_parlamentar": "Individual (Transferência Especial)", "ds_funcao": "Urbanismo",
                           "ds_subfuncao": "Infra-estrutura Urbana", "destinacao": "I", "orgao_repassador": ".", "beneficiario_final": None},
                "resumo_geral": {"receita": "R$ 100.000,00", "despesa": "R$ 1.150,00", "saldo": "R$ 98.850,00"},
                "orcamento": [{"nr_ficha": "10", "orgao": "02 - PREFEITURA", "uo": "02.04 - OBRAS", "programa": "0024 - OBRAS", "acao": "1118 - OBRAS",
                               "natureza_despesa": "4.4.90.51.00 - Obras", "fonte_recurso": "1700 - TRANSFERÊNCIAS"}],
                "contas_bancarias": [{"banco": "Banco Exemplo S.A.", "agencia": "1234", "numero_conta": "567890", "descricao_conta": "Transferência Especial - 202499990001"}],
                "contratos_convenios": [{"tipo_contrato": "Contrato", "nr_contrato": "5", "ano_contrato": "2024", "nr_processo": "9", "ano_processo": "2024",
                                         "nome_contratado": "EMPRESA EXEMPLO LTDA", "documento_contratado": "00000000000191"},
                                        {"tipo_contrato": "Contrato", "nr_contrato": "6", "ano_contrato": "2024", "nome_contratado": "PESSOA INVENTADA", "documento_contratado": "00000000000"}],
                "valores_receita": {"repassado": "R$ 100.000,00", "rendimento": "R$ 150,00"},
                "valores_despesa": {"empenhado": "R$ 1.150,00", "liquidado": "R$ 1.000,00", "pago": self.pago},
                "execucao": [
                    {"nr_empenho": "100", "dt_empenho": "10/09/2024", "credor": "EMPRESA EXEMPLO LTDA - 00.000.000/0001-91", "historico": "Serviço de exemplo",
                     "vl_empenhado": "R$ 1.000,00", "vl_liquidado": "R$ 1.000,00", "vl_pago": self.pago},
                    {"nr_empenho": "500", "dt_empenho": "02/02/2024", "credor": "PESSOA INVENTADA DA SILVA", "historico": "Pagamento CPF 000.000.000-00",
                     "vl_empenhado": "R$ 150,00", "vl_liquidado": "R$ 0,00", "vl_pago": "R$ 0,00"}],
                "anexos": {}, "ocorrencias": [],
            }
        if caminho == "execucao/empenhos/empenhos":
            return {"empenhos": [
                {"nr_empenho": "100", "ano_empenho": "2024", "id_empenho": "9001", "ds_tp_processo": "Licitação", "nr_processo": "43", "ano_processo": "2023",
                 "ds_tp_modalidade": "Pregão Presencial", "nr_modalidade": "8", "ano_modalidade": "2023", "vl_empenhado_acu": "R$ 1.000,00"},
                {"nr_empenho": "500", "ano_empenho": "2024", "id_empenho": "9005", "ds_tp_processo": "Compra direta", "nr_processo": "-", "ano_processo": "-",
                 "ds_tp_modalidade": "", "vl_empenhado_acu": "R$ 150,00"}]}
        if caminho == "execucao/empenhos/liquidacoes":
            if params["id_empenho"] == "9001":
                d = {2024: "2024-10-01", 2025: "2025-01-01"}.get(params["ano"])   # no ano seguinte reaparece como saldo
                return [{"nr_liquidacao": "77/2024", "dt_movimento": d, "vl_movimento": 1000.0, "dt_vencimento": "2024-10-10",
                         "ds_nf": "NFS - Eletrônica - Nº 496 - Emissão 04/10/2024 - Venc. 10/10/2024 - Valor 1.000,00 - Chave ."}] if d else []
            return []
        if caminho == "execucao/empenhos/pagamentos":
            return self.pagamentos.get(params["ano"], []) if params["id_empenho"] == "9001" else []
        raise AssertionError(caminho)


class Funcoes(unittest.TestCase):
    def test_nota_fiscal_guarda_so_numero_datas_e_valor(self):
        nf = ep.nota_fiscal("NFS - Eletrônica - Nº 496 - Emissão 04/10/2023 - Venc. 16/10/2023 - Valor 29.700,44 - Chave .")
        self.assertEqual(nf, {"numero": "496", "emissao": "2023-10-04", "vencimento": "2023-10-16", "valor": 29700.44})
        self.assertIsNone(ep.nota_fiscal(""))

    def test_processo_de_compra(self):
        p = ep.processo_compra({"ds_tp_processo": "Licitação", "nr_processo": "43", "ano_processo": "2023", "ds_tp_modalidade": "Pregão Presencial", "nr_modalidade": "8", "ano_modalidade": "2023"})
        self.assertEqual(p, {"tipo": "Licitação", "numero": "43/2023", "modalidade": "Pregão Presencial", "numero_modalidade": "8/2023"})
        self.assertIsNone(ep.processo_compra({"ds_tp_processo": "Compra direta", "nr_processo": "-", "ano_processo": "-"})["numero"])

    def test_estorno_do_portal_e_indicador_e_o_valor_ja_vem_negativo(self):
        def buscar(caminho, params):
            if caminho.endswith("pagamentos") and params["ano"] == 2026:
                return [{"nr_tp_lancamento_caixa": "1168/2026", "estorno": 0.0, "dt_movimento": "2026-02-10", "vl_movimento": 852.8},
                        {"nr_tp_lancamento_caixa": "2560/2026", "estorno": 1.0, "dt_movimento": "2026-02-12", "vl_movimento": -852.8},
                        {"nr_tp_lancamento_caixa": "2561/2026", "estorno": 0.0, "dt_movimento": "2026-02-12", "vl_movimento": 852.8}]
            return []
        _, pag = ep.movimentos_empenho(buscar, "1", 2025, 2026)
        self.assertEqual([(i["data"], i["valor"], i["estorno"]) for i in pag],
                         [("2026-02-10", 852.8, False), ("2026-02-12", 852.8, False), ("2026-02-12", -852.8, True)])
        self.assertEqual(round(sum(i["valor"] for i in pag), 2), 852.8)

    def test_dois_pagamentos_iguais_no_mesmo_lancamento_ficam_os_dois(self):
        def buscar(caminho, params):
            if caminho.endswith("pagamentos") and params["ano"] == 2024:
                return [{"nr_tp_lancamento_caixa": "7/2024", "estorno": 0.0, "dt_movimento": "2024-08-23", "vl_movimento": 10504.2}] * 2
            return []
        _, pag = ep.movimentos_empenho(buscar, "1", 2024, 2024)
        self.assertEqual([i["valor"] for i in pag], [10504.2, 10504.2])


class Coleta(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.dest = ep.DEST
        ep.DEST = os.path.join(self.tmp, "emendas-portal.json")
        self.portal = PortalFalso()

    def tearDown(self):
        ep.DEST = self.dest
        shutil.rmtree(self.tmp)

    def rodar(self):
        self.portal.consultas = []
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            out = ep.main(anos=[2024], buscar=self.portal, pausa=0)
        return out["emendas"][0]

    def test_empenho_ganha_id_processo_liquidacoes_e_pagamentos(self):
        e = self.rodar()
        i = e["empenhos"][0]
        self.assertEqual(i["id_empenho"], "9001")
        self.assertEqual(i["processo"]["numero"], "43/2023")
        self.assertEqual(i["empenhado_empenhos"], 1000.0)
        # a liquidação que reaparece no ano seguinte conta uma vez, na primeira data
        self.assertEqual(i["liquidacoes"], [{"numero": "77/2024", "data": "2024-10-01", "valor": 1000.0, "vencimento": "2024-10-10",
                                             "nota_fiscal": {"numero": "496", "emissao": "2024-10-04", "vencimento": "2024-10-10", "valor": 1000.0}}])
        self.assertEqual([(m["data"], m["valor"]) for m in i["movimentos"]], [("2024-10-01", 64.0), ("2024-10-15", 936.0)])
        # campos que já existiam continuam iguais
        self.assertEqual((i["empenho"], i["data"], i["empenhado"], i["liquidado"], i["pago"]), ("100", "10/09/2024", 1000.0, 1000.0, 936.0))

    def test_campos_novos_da_emenda(self):
        e = self.rodar()
        self.assertEqual(e["url"], "https://pmcruzeiro.geosiap.net.br/portal-transparencia/emendas-parlamentares/detalhes/7")
        self.assertEqual((e["subfuncao"], e["destinacao"], e["orgao_repassador"], e["saldo"]), ("Infra-estrutura Urbana", "Investimento", None, 98850.0))
        self.assertEqual(e["dotacao"][0]["secretaria"], "02.04 - OBRAS")
        # conta bancária: só banco e descrição
        self.assertEqual(e["contas"], [{"banco": "Banco Exemplo S.A.", "descricao": "Transferência Especial - 202499990001"}])
        # contrato com pessoa física não leva nome nem documento
        self.assertEqual(e["contratos"][0]["cnpj"], "00.000.000/0001-91")
        self.assertEqual((e["contratos"][1]["contratado"], e["contratos"][1]["cnpj"]), ("Pessoa física", None))

    def test_nada_de_pessoa_fisica_nem_de_conta_no_arquivo(self):
        self.rodar()
        txt = open(ep.DEST, encoding="utf-8").read()
        for proibido in ("PESSOA INVENTADA", "000.000.000-00", "567890", '"1234"', "agencia"):
            self.assertNotIn(proibido, txt)
        self.assertEqual(json.loads(txt)["emendas"][0]["empenhos"][1]["credor"], "Pessoa física")

    def test_so_reconsulta_o_empenho_quando_o_valor_muda(self):
        self.rodar()
        n1 = self.portal.consultas.count("execucao/empenhos/pagamentos")
        self.assertGreater(n1, 0)
        # segunda rodada, nada mudou: nenhuma consulta de pagamento, liquidação ou lista de empenhos
        e = self.rodar()
        for c in ("execucao/empenhos/pagamentos", "execucao/empenhos/liquidacoes", "execucao/empenhos/empenhos"):
            self.assertEqual(self.portal.consultas.count(c), 0, c)
        self.assertEqual(len(e["empenhos"][0]["movimentos"]), 2)     # os dados continuam lá
        self.assertEqual(e["empenhos"][0]["processo"]["numero"], "43/2023")
        # terceira rodada: o valor pago mudou -> consulta de novo, só aquele empenho
        self.portal.pago = "R$ 1.000,00"
        self.portal.pagamentos[2025] = [{"nr_tp_lancamento_caixa": "3/2025", "estorno": 0.0, "dt_movimento": "2025-01-20", "vl_movimento": 64.0}]
        e = self.rodar()
        self.assertGreater(self.portal.consultas.count("execucao/empenhos/pagamentos"), 0)
        self.assertEqual([m["data"] for m in e["empenhos"][0]["movimentos"]], ["2024-10-01", "2024-10-15", "2025-01-20"])


if __name__ == "__main__":
    unittest.main()
