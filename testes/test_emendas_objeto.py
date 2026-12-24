"""Testes da junção portal × TCE por emenda. Todos os dados são inventados."""
import json
import os
import shutil
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(AQUI), "coletor"))
import emendas_objeto as eo  # noqa: E402


def m(data, valor, **k):
    return dict(data=data, valor=valor, **k)


class Estornos(unittest.TestCase):
    # portal: o estorno é lançado na data em que foi feito; a ordem do dia é a do número do lançamento de caixa
    PORTAL = [m("2026-02-10", 852.8, lancamento="1168/2026"), m("2026-02-12", -852.8, lancamento="2560/2026"), m("2026-02-12", 852.8, lancamento="2561/2026")]
    TCE = [m("2026-02-10", 852.8), m("2026-02-10", -852.8), m("2026-02-12", 852.8)]      # estorno na linha do pagamento original

    def test_pagamento_efetivo_e_o_ultimo_nao_estornado_nas_duas_convencoes(self):
        self.assertEqual(eo.efetivos_por_dia(self.PORTAL), {"2026-02-12": 852.8})
        self.assertEqual(eo.efetivos_por_dia(self.TCE), {"2026-02-12": 852.8})

    def test_pagamento_repetido_e_estornado_no_mesmo_dia_nao_muda_a_data_do_primeiro(self):
        # pago em 30/04; em 04/05 um segundo pagamento igual foi lançado e estornado: vale o de 30/04
        portal = [m("2026-04-30", 536.0, lancamento="900/2026"), m("2026-05-04", 536.0, lancamento="950/2026"), m("2026-05-04", -536.0, lancamento="951/2026")]
        self.assertEqual(eo.efetivos_por_dia(portal), {"2026-04-30": 536.0})
        self.assertEqual(eo.conferir_pagamentos(portal, [m("2026-04-30", 536.0)], "2026-10"), {"situacao": "confere"})

    def test_dois_pagamentos_iguais_no_mesmo_dia_contam_os_dois(self):
        portal = [m("2024-08-23", 10504.2, lancamento="7/2024"), m("2024-08-23", 10504.2, lancamento="7/2024")]
        self.assertEqual(eo.conferir_pagamentos(portal, [m("2024-08-23", 21008.4)], "2026-10"), {"situacao": "confere"})

    def test_estorno_anula_o_pagamento_do_mesmo_dia_e_nao_um_igual_mais_antigo(self):
        # TCE: em 08/05 dois pagamentos de 20 mil e um estorno; havia outro pagamento de 20 mil em março
        tce = [m("2026-03-09", 20000.0), m("2026-05-08", 20000.0), m("2026-05-08", 20000.0), m("2026-05-08", -20000.0)]
        portal = [m("2026-03-09", 20000.0, lancamento="2572/2026"), m("2026-05-08", 20000.0, lancamento="4496/2026"),
                  m("2026-05-08", -20000.0, lancamento="5244/2026"), m("2026-05-08", 20000.0, lancamento="5245/2026")]
        self.assertEqual(eo.efetivos_por_dia(tce), {"2026-03-09": 20000.0, "2026-05-08": 20000.0})
        self.assertEqual(eo.efetivos_por_dia(portal), {"2026-03-09": 20000.0, "2026-05-08": 20000.0})
        self.assertEqual(eo.conferir_pagamentos(portal, tce, "2026-10"), {"situacao": "confere"})
        # nos restos a pagar o TCE pode trazer o dia somado numa linha só (pago 40 mil, estorno 20 mil)
        somado = [m("2026-03-09", 20000.0), m("2026-05-08", 40000.0), m("2026-05-08", -20000.0)]
        self.assertEqual(eo.efetivos_por_dia(somado), {"2026-03-09": 20000.0, "2026-05-08": 20000.0})
        self.assertEqual(eo.conferir_pagamentos(portal, somado, "2026-10"), {"situacao": "confere"})

    def test_estorno_parcial_abate_do_pagamento_mais_recente(self):
        self.assertEqual(eo.efetivos_por_dia([m("2025-01-10", 100.0), m("2025-02-10", 300.0), m("2025-02-15", -50.0)]),
                         {"2025-01-10": 100.0, "2025-02-10": 250.0})

    def test_estornado_e_refeito_nao_e_divergencia(self):
        self.assertEqual(eo.conferir_pagamentos(self.PORTAL, self.TCE, "2026-10"),
                         {"situacao": "explicada", "motivo": "pagamento_estornado_e_refeito"})


class Pagamentos(unittest.TestCase):
    def test_confere_somando_o_dia(self):
        # o portal separa os lançamentos do dia; o TCE publica o total do dia
        p = [m("2023-10-09", 594.01), m("2023-10-09", 1306.82), m("2023-12-21", 27799.61)]
        t = [m("2023-10-09", 1900.83), m("2023-12-21", 27799.61)]
        self.assertEqual(eo.conferir_pagamentos(p, t, "2026-10"), {"situacao": "confere"})

    def test_tce_aguardando_so_para_mes_nao_publicado(self):
        p = [m("2026-07-01", 10.0), m("2026-12-15", 20.0)]
        self.assertEqual(eo.conferir_pagamentos(p, [m("2026-07-01", 10.0)], "2026-10"), {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"})
        self.assertEqual(eo.conferir_pagamentos([m("2026-12-15", 20.0)], None, "2026-10")["situacao"], "tce_aguardando")
        # mesmo pagamento em mês que o TCE já publicou: aí é divergência
        self.assertEqual(eo.conferir_pagamentos(p, [m("2026-07-01", 10.0)], "2026-12"), {"situacao": "diverge", "motivo": "pagamento_ausente_no_tce"})

    def test_so_no_tce(self):
        self.assertEqual(eo.conferir_pagamentos([m("2025-01-10", 10.0)], [m("2025-01-10", 10.0), m("2025-03-01", 5.0)], "2026-10"),
                         {"situacao": "so_no_tce", "motivo": "pagamento_ausente_no_portal"})
        self.assertEqual(eo.conferir_pagamentos(None, [m("2025-03-01", 5.0)], "2026-10")["situacao"], "so_no_tce")

    def test_diverge_em_valor_e_em_data(self):
        self.assertEqual(eo.conferir_pagamentos([m("2025-01-10", 10.0)], [m("2025-01-10", 12.0)], "2026-10"), {"situacao": "diverge", "motivo": "valores_diferentes"})
        self.assertEqual(eo.conferir_pagamentos([m("2025-01-10", 10.0)], [m("2025-01-12", 10.0)], "2026-10"), {"situacao": "diverge", "motivo": "datas_diferentes"})

    def test_sem_pagamento_nas_duas_nao_tem_situacao(self):
        self.assertIsNone(eo.conferir_pagamentos([], [], "2026-10"))
        self.assertIsNone(eo.conferir_pagamentos([], None, "2026-10"))


class OutrasConferencias(unittest.TestCase):
    def test_empenhado(self):
        f = eo.conferir_empenhado
        self.assertEqual(f(1000.0, 1000.0, 1000.0, "2024-09-10", "2026-10"), {"situacao": "confere"})
        self.assertEqual(f(-1999.9, 1999.9, 1999.9, "2024-09-10", "2026-10"), {"situacao": "explicada", "motivo": "tce_igual_ao_modulo_de_empenhos"})
        self.assertEqual(f(1000.0, 1000.0, 500.0, "2024-09-10", "2026-10"), {"situacao": "diverge", "motivo": "valores_diferentes"})
        self.assertEqual(f(1000.0, 1000.0, None, "2026-11-20", "2026-10"), {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"})
        self.assertEqual(f(1000.0, 1000.0, None, "2025-03-20", "2026-10"), {"situacao": "diverge", "motivo": "sem_registro_no_tce"})

    def test_chegada(self):
        f = eo.conferir_chegada
        self.assertEqual(f(300000.0, 300000.0), {"situacao": "confere"})
        self.assertEqual(f(0.0, 300000.0), {"situacao": "so_no_tce", "motivo": "portal_sem_valor_repassado"})
        self.assertEqual(f(746250.0, 673119.66), {"situacao": "diverge", "motivo": "valores_diferentes"})
        self.assertEqual(f(500000.0, None), {"situacao": "diverge", "motivo": "sem_registro_no_tce"})
        self.assertIsNone(f(0.0, None))   # não chegou em nenhuma das duas

    def test_rendimento_nunca_recebe_confere(self):
        f = eo.conferir_rendimento
        self.assertEqual(f(0.0, 13493.82, False), {"situacao": "so_no_tce", "motivo": "portal_sem_conta_cadastrada"})
        self.assertEqual(f(0.0, 100.0, True), {"situacao": "so_no_tce", "motivo": "portal_sem_rendimento"})
        self.assertEqual(f(26420.85, 26091.07, True), {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"})
        self.assertEqual(f(8184.94, 22636.19, True), {"situacao": "portal_parcial"})
        self.assertEqual(f(4822.47, 4822.47, True), {"situacao": "igual"})
        self.assertIsNone(f(0.0, 0.0, False))
        for args in ((0.0, 1.0, False), (5.0, 1.0, True), (1.0, 5.0, True), (5.0, 5.0, True)):
            self.assertNotEqual(f(*args)["situacao"], "confere")

    def test_pix_com_codigo_800_no_tce(self):
        t = {"tipo": "Individual", "codigo_aplicacao": "800.15", "descricao": "Transferência Especial da União - 2026.000.00001 - FULANO"}
        c = eo.classificar("federal", "Individual (Transferência Especial)", t)
        self.assertTrue(c["pix"])
        self.assertEqual((c["autoria"], c["repasse"]), ("individual", "transferência especial"))
        self.assertEqual(c["conferencia"], {"situacao": "diverge", "motivo": "codigo_tce_generico"})
        self.assertEqual(c["impositiva"], {"valor": True, "deduzido_de": "autoria (individual)"})
        # com o código 802 no TCE, confere
        self.assertEqual(eo.classificar("federal", "Individual (Transferência Especial)", dict(t, codigo_aplicacao="802.1"))["conferencia"], {"situacao": "confere"})
        # finalidade definida não é pix; comissão não é impositiva
        self.assertFalse(eo.classificar("federal", "Individual (Finalidade Definida)", None)["pix"])
        self.assertFalse(eo.classificar("federal", "Comissão", None)["impositiva"]["valor"])
        self.assertFalse(eo.classificar("estadual", "Individual (Transferência Especial)", None)["pix"])   # pix só nas federais

    def test_motivos_sao_lista_fechada(self):
        with self.assertRaises(AssertionError):
            eo.conf("diverge", "um_motivo_inventado")


def dados():
    """Uma emenda nas duas fontes (com retenção, licitação e um credor pessoa física), uma registrada no TCE pelo
    nº da proposta, uma só no TCE e uma manual."""
    portal = {"atualizado": "2026-12-23", "emendas": [
        {"id": "7", "esfera": "federal", "ano": 2024, "numero": "202499990001", "autor": "FULANO EXEMPLO", "situacao": "Em Execução",
         "indicado": 100000.0, "objeto": "Obra de exemplo", "tipo": "Individual (Transferência Especial)", "area": "Urbanismo",
         "repassado": 100000.0, "rendimento": 0.0, "empenhado": 1150.0, "liquidado": 1000.0, "pago": 936.0, "contas": [], "dotacao": [],
         "url": "https://pmcruzeiro.geosiap.net.br/portal-transparencia/emendas-parlamentares/detalhes/7", "anexos": [{"id": 3, "nome": "Plano"}],
         "empenhos": [
             {"empenho": "100", "data": "10/09/2024", "credor": "EMPRESA EXEMPLO LTDA - 00.000.000/0001-91", "historico": "Serviço de exemplo CPF 000.000.000-00",
              "empenhado": 1000.0, "liquidado": 1000.0, "pago": 936.0, "id_empenho": "9001", "empenhado_empenhos": 1000.0,
              "processo": {"tipo": "Licitação", "numero": "43/2023", "modalidade": "Pregão Presencial", "numero_modalidade": "8/2023"},
              "liquidacoes": [{"numero": "77/2024", "data": "2024-10-01", "valor": 1000.0, "vencimento": "2024-10-10",
                               "nota_fiscal": {"numero": "496", "emissao": "2024-10-04", "vencimento": "2024-10-10", "valor": 1000.0}}],
              "movimentos": [m("2024-10-01", 24.0, estorno=False, lancamento="1/2024"), m("2024-10-01", 40.0, estorno=False, lancamento="2/2024"),
                             m("2024-10-15", 936.0, estorno=False, lancamento="3/2024")]},
             {"empenho": "500", "data": "02/02/2024", "credor": "Pessoa física", "historico": "Pagamento a PESSOA INVENTADA", "empenhado": 150.0, "liquidado": 0.0, "pago": 0.0,
              "id_empenho": "9005", "empenhado_empenhos": 150.0, "processo": {"tipo": "Compra direta", "numero": None, "modalidade": None, "numero_modalidade": None},
              "liquidacoes": [], "movimentos": []},
             {"empenho": "20", "data": "20/11/2026", "credor": "OUTRA EMPRESA LTDA - 11.111.111/0001-11", "historico": "Outro serviço", "empenhado": 80.0, "liquidado": 80.0, "pago": 80.0,
              "id_empenho": "9020", "empenhado_empenhos": 80.0, "processo": {"tipo": "Licitação", "numero": "43/2023", "modalidade": "Pregão Presencial", "numero_modalidade": "8/2023"},
              "liquidacoes": [], "movimentos": [m("2026-12-01", 80.0, estorno=False, lancamento="9/2026")]}]},
        {"id": "8", "esfera": "federal", "ano": 2025, "numero": "37000001", "autor": "BELTRANA TESTE", "situacao": "Em Execução", "indicado": 5000.0,
         "tipo": "Individual (Finalidade Definida)", "repassado": 0.0, "rendimento": 0.0, "empenhado": 0.0, "pago": 0.0, "empenhos": []},
    ]}
    tce = {"atualizado": "2026-12-23", "emendas": [
        {"id": "e1", "esfera": "federal", "tipo": "Individual", "codigo_aplicacao": "800.15", "descricao": "Transferência Especial da União - 202499990001 - FULANO EXEMPLO",
         "numero": "202499990001", "autor": "Fulano Exemplo", "recebido": 100000.0, "primeiro_recebimento": "2024-07",
         "recebimentos": [{"mes": "2024-07", "valor": 100000.0}], "rendimentos": {"total": 200.0, "meses": [{"mes": "2024-07", "valor": 200.0}]}, "empenhos": []},
        # o TCE registra pelo nº da proposta; o portal, pelo nº da emenda: casa por esfera, ano, valor e autor
        {"id": "e2", "esfera": "federal", "tipo": "Individual", "codigo_aplicacao": "800.18", "descricao": "Emenda Parlamentar - Proposta nº 36000000000202500 - BELTRANA TESTE - FNS",
         "numero": "36000000000202500", "autor": "Beltrana Teste", "recebido": 5000.0, "primeiro_recebimento": "2025-03",
         "recebimentos": [{"mes": "2025-03", "valor": 5000.0}], "rendimentos": 12.5, "empenhos": []},   # formato antigo: só o número
        {"id": "e3", "esfera": "estadual", "tipo": "Individual", "codigo_aplicacao": "801.2", "descricao": "Emenda - 2023.000.11111 - Sicrano", "numero": "2023.000.11111",
         "autor": "Sicrano", "recebido": 900.0, "primeiro_recebimento": "2023-05", "recebimentos": [{"mes": "2023-05", "valor": 900.0}],
         "rendimentos": {"total": 0.0, "meses": []},
         "empenhos": [{"ano": 2023, "empenho": "30-2023", "data": "01/06/2023", "credor": "Pessoa física", "historico": "Auxílio a PESSOA INVENTADA", "empenhado": 900.0, "pago": 900.0}]},
    ]}
    mov = {"publicado_ate": "2026-10", "empenhos": {
        "100-2024": {"empenhado": 1000.0, "liquidacoes": [m("2024-10-01", 1000.0)], "pagamentos": [m("2024-10-01", 64.0), m("2024-10-15", 936.0)], "rp": {"inscrito": 0.0, "cancelamentos": []}},
        "500-2024": {"empenhado": 150.0, "liquidacoes": [], "pagamentos": [], "rp": {"inscrito": 150.0, "cancelamentos": [m("2025-03-20", 150.0)]}},
        "30-2023": {"empenhado": 900.0, "liquidacoes": [], "pagamentos": [m("2023-06-10", 900.0)], "rp": {"inscrito": 0.0, "cancelamentos": []}},
    }}
    lic = [{"processo": "43/2023", "edital": "8/2023", "modalidade": "Pregão presencial", "tipo": "Registro de preço", "situacao": "Homologada",
            "objeto": "Registro de preços de exemplo", "valor_estimado": 7000.0, "valor_homologado": 6900.0, "datas": {"homologacao": "2023-04-04"},
            "vencedores": [{"nome": "EMPRESA EXEMPLO LTDA", "cnpj": "00.000.000/0001-91", "pessoa_fisica": False, "valor": 6900.0}],
            "anexos": [{"nome": "Edital", "url": "https://exemplo.invalid/edital.pdf"}]}]
    tg = {"planos": {"202499990001": {"docs": [{"nome": "Plano de trabalho no Transferegov", "url": "https://exemplo.invalid/plano"}]}}}
    man = {"emendas": [{"esfera": "federal", "ano": 2025, "numero": "202500000009", "autor": "Autor Manual", "tipo": "Individual — doação de bens", "indicado": 10.0,
                        "fonte_doc": "Ofício de exemplo", "docs": []}]}
    return portal, tce, mov, lic, tg, man


class Montagem(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.objs = eo.montar(*dados())
        cls.por = {o["numero"]: o for o in cls.objs}
        cls.e = cls.por["202499990001"]
        cls.emp = {x["numero"]: x for x in cls.e["empenhos"]}

    def test_uma_emenda_por_objeto_sem_duplicar(self):
        self.assertEqual(sorted(o["id"] for o in self.objs), ["m-202500000009", "p7", "p8", "t-202300011111"])

    def test_retencao_no_dia_da_liquidacao_explica_o_modulo_de_emendas(self):
        e = self.emp["100"]
        self.assertEqual([(i["data"], i["valor"], i["tipo"]) for i in e["pagamentos"]],
                         [("2024-10-01", 24.0, "retenção"), ("2024-10-01", 40.0, "retenção"), ("2024-10-15", 936.0, "pagamento")])
        self.assertEqual(e["pago"]["portal_emendas"], 936.0)
        self.assertEqual((e["pago"]["portal_empenhos"], e["pago"]["tce"]), (1000.0, 1000.0))
        self.assertEqual(e["pago"]["conferencia"], {"situacao": "confere"})
        self.assertEqual(e["pago"]["modulo_emendas"], {"situacao": "explicada", "motivo": "retencao_fora_do_modulo_de_emendas"})
        self.assertTrue(all(i["portal"] and i["tce"] for i in e["pagamentos"]))
        self.assertEqual(e["empenhado"]["conferencia"], {"situacao": "confere"})

    def test_prazos_usam_o_pagamento_ao_credor(self):
        self.assertEqual(self.emp["100"]["prazos"], {"dias_empenho_ate_1o_pagamento": 35, "dias_empenho_ate_ultimo_pagamento": 35,
                                                     "dias_1o_vencimento_nf_ate_1o_pagamento": 5})
        self.assertEqual(self.emp["100"]["pago"]["ultimo_pagamento"], "2024-10-15")

    def test_processo_de_compra_e_vencedor(self):
        self.assertEqual(self.emp["100"]["processo"], {"tipo": "Licitação", "numero": "43/2023", "modalidade": "Pregão Presencial",
                                                       "numero_modalidade": "8/2023", "vinculo": "edital",
                                                       "credor_consta_entre_vencedores": True})
        self.assertFalse(self.emp["20"]["processo"]["credor_consta_entre_vencedores"])
        self.assertEqual(self.emp["500"]["processo"]["tipo"], "Compra direta")
        p = self.e["processos"]
        self.assertEqual(len(p), 1)   # a mesma licitação atende dois empenhos e aparece uma vez
        self.assertEqual((p[0]["numero"], p[0]["homologacao"], p[0]["valor_homologado"]), ("43/2023", "2023-04-04", 6900.0))
        self.assertTrue(p[0]["homologada_antes_da_chegada"])   # homologada em 04/2023; o dinheiro chegou em 07/2024
        self.assertEqual(p[0]["documentos"], [{"nome": "Edital", "url": "https://exemplo.invalid/edital.pdf"}])

    def test_pessoa_fisica_sem_nome_documento_nem_historico(self):
        e = self.emp["500"]
        self.assertEqual(e["credor"], {"tipo": "pessoa física"})
        self.assertIsNone(e["historico"])
        txt = json.dumps(self.objs, ensure_ascii=False)
        self.assertNotIn("PESSOA INVENTADA", txt)
        self.assertNotIn("000.000.000-00", txt)   # CPF em texto livre é mascarado
        self.assertIn({"tipo": "pessoa física", "empenhos": 1, "empenhado": 150.0, "pago": 0.0}, self.e["empresas"])

    def test_empenho_posterior_ao_ultimo_mes_do_tce_fica_aguardando(self):
        e = self.emp["20"]
        self.assertEqual(e["empenhado"]["conferencia"], {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"})
        self.assertEqual(e["pago"]["conferencia"], {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"})
        self.assertEqual(e["pagamentos"][0]["tce"], False)

    def test_restos_a_pagar_cancelados(self):
        self.assertEqual(self.emp["500"]["restos_a_pagar"], {"inscrito": 150.0, "cancelado": 150.0, "pago": 0.0})
        self.assertEqual(self.e["totais"]["restos_a_pagar_cancelados"], 150.0)

    def test_chegada_rendimento_e_classificacao(self):
        e = self.e
        self.assertEqual(e["chegada"]["conferencia"], {"situacao": "confere"})
        self.assertEqual(e["chegada"]["tce"]["primeiro_mes"], "2024-07")
        self.assertEqual(e["rendimento"]["tce"], {"total": 200.0, "meses": [{"mes": "2024-07", "valor": 200.0}]})
        self.assertEqual(e["rendimento"]["conferencia"], {"situacao": "so_no_tce", "motivo": "portal_sem_conta_cadastrada"})
        self.assertTrue(e["classificacao"]["pix"])
        self.assertEqual(e["classificacao"]["conferencia"]["motivo"], "codigo_tce_generico")

    def test_resumo_de_conferencia_da_emenda(self):
        c = self.e["conferencia"]
        self.assertEqual(c["pagamentos"], {"confere": 1, "tce_aguardando": 1})
        self.assertEqual(c["empenhado"], {"confere": 2, "tce_aguardando": 1})
        self.assertEqual(c["modulo_emendas"], {"explicada": 1, "igual": 1})
        self.assertEqual(c["situacoes"], ["confere", "diverge", "so_no_tce", "tce_aguardando"])
        self.assertFalse(c["tudo_confere"])

    def test_links_oficiais_como_fonte(self):
        o = self.e["origem"]
        self.assertEqual(o["portal_emendas"], {"id": "7", "url": "https://pmcruzeiro.geosiap.net.br/portal-transparencia/emendas-parlamentares/detalhes/7"})
        self.assertEqual(o["tce"]["publicado_ate"], "2026-10")
        self.assertIn("https://transparencia.tce.sp.gov.br/sites/default/files/csv/despesas-cruzeiro-2024.zip", o["tce"]["arquivos"])
        self.assertEqual(o["transferegov"], {"url": "https://exemplo.invalid/plano"})
        self.assertEqual(self.e["documentos"][0]["url"], eo.URL_ANEXO % 3)

    def test_rendendo_enquanto_ha_saldo(self):
        self.assertEqual(self.e["totais"]["rendendo"], {"situacao": "rendendo", "desde": "2024-07"})
        self.assertEqual(self.e["totais"]["pago"], {"portal_emendas": 936.0, "portal_empenhos": 1080.0, "tce": 1000.0})

    def test_casamento_pelo_numero_da_proposta_e_rendimento_no_formato_antigo(self):
        e = self.por["37000001"]
        self.assertEqual(e["proposta_no_tce"], "36000000000202500")
        self.assertEqual(e["fontes"], {"portal": True, "tce": True})
        self.assertEqual(e["chegada"]["conferencia"], {"situacao": "so_no_tce", "motivo": "portal_sem_valor_repassado"})
        self.assertEqual(e["rendimento"]["tce"], {"total": 12.5, "meses": []})
        self.assertFalse(e["classificacao"]["pix"])

    def test_emenda_so_no_tce(self):
        e = self.por["2023.000.11111"]
        self.assertEqual(e["fontes"], {"portal": False, "tce": True})
        self.assertEqual(e["chegada"]["conferencia"], {"situacao": "so_no_tce", "motivo": "emenda_ausente_do_portal"})
        self.assertIsNone(e["origem"]["portal_emendas"])
        self.assertEqual(e["empenhos"][0]["credor"], {"tipo": "pessoa física"})
        self.assertIsNone(e["empenhos"][0]["historico"])
        self.assertEqual(e["empenhos"][0]["pagamentos"], [{"data": "2023-06-10", "valor": 900.0, "tipo": "pagamento", "portal": False, "tce": True}])
        # toda paga: rendeu da chegada (05/2023) até o último pagamento (06/2023)
        self.assertEqual(e["totais"]["rendendo"], {"situacao": "rendeu", "desde": "2023-05", "ate": "2023-06-10", "meses": 1})

    def test_emenda_manual(self):
        e = self.por["202500000009"]
        self.assertEqual(e["fontes"], {"portal": False, "tce": False, "documento_oficial": "Ofício de exemplo"})
        self.assertTrue(e["indicacao"]["doacao_de_bens"])

    def test_nenhum_campo_de_juizo(self):
        txt = json.dumps(self.objs, ensure_ascii=False).lower()
        for palavra in ("irregular", "suspeit", "atrasad", "fraude"):
            self.assertNotIn(palavra, txt)

    def test_valor_em_dobro_da_lista_de_empenhos_nao_e_mostrado(self):
        tce = {"empenhado": 6000.0, "liquidacoes": [], "pagamentos": [], "rp": {"inscrito": 0.0, "cancelamentos": []}}
        e = eo.montar_empenho("9642", 2025, "2025-09-09", "EMPRESA EXEMPLO LTDA - 00.000.000/0001-91", "x", {"empenhado": 6000.0, "pago": 0.0},
                              {"movimentos": [], "liquidacoes": [], "empenhado_empenhos": 12000.0}, tce, "2026-10")
        self.assertEqual(e["empenhado"], {"portal": 6000.0, "portal_empenhos": None, "tce": 6000.0, "conferencia": {"situacao": "confere"}})
        # quando o módulo de emendas difere e a lista bate com o TCE, o valor da lista aparece e explica a diferença
        e = eo.montar_empenho("1", 2024, "2024-01-01", "EMPRESA EXEMPLO LTDA - 00.000.000/0001-91", "x", {"empenhado": -1999.9, "pago": 0.0},
                              {"movimentos": [], "liquidacoes": [], "empenhado_empenhos": 1999.9}, dict(tce, empenhado=1999.9), "2026-10")
        self.assertEqual(e["empenhado"]["portal_empenhos"], 1999.9)
        self.assertEqual(e["empenhado"]["conferencia"], {"situacao": "explicada", "motivo": "tce_igual_ao_modulo_de_empenhos"})

    def test_pagamento_estornado_e_refeito_dentro_do_objeto(self):
        portal = {"movimentos": Estornos.PORTAL, "liquidacoes": [], "empenhado_empenhos": 852.8}
        tce = {"empenhado": 852.8, "liquidacoes": [], "pagamentos": Estornos.TCE, "rp": {"inscrito": 852.8, "cancelamentos": []}}
        e = eo.montar_empenho("9647", 2025, "2025-09-09", "FARMACIA EXEMPLO LTDA - 22.222.222/0001-22", "Material", {"empenhado": 852.8, "pago": 852.8}, portal, tce, "2026-10")
        self.assertEqual(e["pago"]["conferencia"], {"situacao": "explicada", "motivo": "pagamento_estornado_e_refeito"})
        self.assertEqual(e["pago"]["ultimo_pagamento"], "2026-02-12")
        self.assertEqual(sorted((i["data"], i["tipo"], i.get("estornado")) for i in e["pagamentos"]),
                         [("2026-02-10", "pagamento", 852.8), ("2026-02-12", "estorno", None), ("2026-02-12", "pagamento", None)])
        self.assertEqual((e["pago"]["portal_empenhos"], e["pago"]["tce"]), (852.8, 852.8))
        self.assertEqual(e["restos_a_pagar"], {"inscrito": 852.8, "cancelado": 0.0, "pago": 852.8})


class CasamentoPeloNumero(unittest.TestCase):
    """O portal repete o número de uma emenda em vários registros e o TCE divide uma emenda em duas."""
    def p(self, id, numero, indicado, repassado=0.0):
        return {"id": id, "esfera": "estadual", "ano": 2025, "numero": numero, "autor": "FULANO", "indicado": indicado, "repassado": repassado}

    def t(self, id, numero, recebido):
        return {"id": id, "esfera": "estadual", "numero": numero, "autor": None, "recebido": recebido, "primeiro_recebimento": "2025-12"}

    def test_numero_com_zero_a_esquerda_e_pontuacao_diferente(self):
        par, usados, amb = eo.casar([self.p("1", "02024.000.11111", 300.0)], [self.t("a", "2024.000.11111", 300.0)])
        self.assertEqual(par["1"]["id"], "a")

    def test_tce_dividido_em_capital_e_custeio_casa_pelo_valor(self):
        par, usados, amb = eo.casar([self.p("5", "2024.000.11111", 200.0), self.p("6", "02024.000.11111", 300.0)],
                               [self.t("cap", "2024.000.11111", 300.0), self.t("cus", "2024.000.11111", 200.0)])
        self.assertEqual((par["5"]["id"], par["6"]["id"]), ("cus", "cap"))

    def test_registro_repetido_no_portal_nao_recebe_o_dinheiro_duas_vezes(self):
        par, usados, amb = eo.casar([self.p("170", "2023.000.11111", 0.0), self.p("253", "202300011111", 2000.0, 2000.0)],
                               [self.t("a", "202300011111", 2000.0)])
        self.assertEqual(list(par), ["253"])

    def test_numero_unico_casa_mesmo_com_valor_diferente(self):
        par, usados, amb = eo.casar([self.p("1", "2024.000.11111", 746.0)], [self.t("a", "2024.000.11111", 673.0)])
        self.assertEqual(par["1"]["id"], "a")   # a diferença aparece na conferência da chegada


class PropostaAmbigua(unittest.TestCase):
    """Duas emendas do portal e duas propostas do TCE com o mesmo valor, ano e autor: ninguém escolhe o par."""
    @classmethod
    def setUpClass(cls):
        def p(id, numero):
            return {"id": id, "esfera": "federal", "ano": 2026, "numero": numero, "autor": "BANCADA", "tipo": "Bancada/Bloco", "indicado": 200.0,
                    "repassado": 200.0, "rendimento": 0.0, "empenhado": 0.0, "pago": 0.0, "empenhos": []}

        def t(id, numero, rend):
            return {"id": id, "esfera": "federal", "tipo": "Bancada", "codigo_aplicacao": "900.0" + id[-1], "descricao": "Proposta nº %s - BANCADA" % numero,
                    "numero": numero, "autor": "Bancada (emenda coletiva)", "recebido": 200.0, "primeiro_recebimento": "2026-06",
                    "recebimentos": [{"mes": "2026-06", "valor": 200.0}], "rendimentos": {"total": rend, "meses": [{"mes": "2026-06", "valor": rend}]}, "empenhos": []}
        cls.objs = {o["id"]: o for o in eo.montar({"emendas": [p("190", "2026.000.50001"), p("192", "2026.00050001")]},
                                                   {"emendas": [t("e7", "36000000000000001", 586.09), t("e8", "36000000000000002", 163.57)]})}

    def test_nenhuma_proposta_e_atribuida_e_o_motivo_fica_no_objeto(self):
        self.assertEqual(sorted(self.objs), ["p190", "p192"])   # as propostas não viram emendas "só no TCE"
        for o in self.objs.values():
            self.assertIsNone(o["proposta_no_tce"])
            v = o["vinculo_tce"]
            self.assertEqual((v["por"], v["situacao"], v["motivo"]), (None, "ambiguo", "propostas_iguais_no_tce"))
            self.assertEqual([c["proposta"] for c in v["candidatas"]], ["36000000000000001", "36000000000000002"])
            self.assertEqual(v["emendas_do_portal"], ["2026.000.50001", "2026.00050001"])
            self.assertIn("propostas_iguais_no_tce", eo.MOTIVOS)

    def test_o_que_e_comum_aparece_e_o_que_e_de_cada_proposta_nao(self):
        o = self.objs["p190"]
        self.assertEqual(o["chegada"]["tce"]["recebido"], 200.0)       # igual nas duas propostas
        self.assertIsNone(o["rendimento"]["tce"])                        # diferente em cada uma: não é atribuído
        self.assertEqual([c["rendimento"] for c in o["vinculo_tce"]["candidatas"]], [586.09, 163.57])
        self.assertEqual(o["conferencia"]["vinculo_tce"], {"situacao": "diverge", "motivo": "propostas_iguais_no_tce"})
        self.assertFalse(o["conferencia"]["tudo_confere"])
        self.assertIsNone(eo.resumir(o)["rendimento"] or None)
        self.assertEqual(eo.resumir(o)["vinculo_tce"]["situacao"], "ambiguo")

    def test_par_unico_continua_casando_pela_proposta(self):
        e = {o["numero"]: o for o in eo.montar(*dados())}["37000001"]
        self.assertEqual(e["proposta_no_tce"], "36000000000202500")
        self.assertEqual(e["vinculo_tce"]["por"], "proposta")


class VinculoComLicitacao(unittest.TestCase):
    """O empenho só é ligado a uma licitação coletada quando há evidência de que é a mesma."""
    LIC = {"1/2025": [{"processo": "1/2025", "edital": "02/2025", "modalidade": "Pregão - Eletrônico",
                       "vencedores": [{"nome": "EMPRESA EXEMPLO LTDA", "cnpj": "00.000.000/0001-91", "valor": 10.0}]}]}
    CREDOR = {"tipo": "empresa", "nome": "EMPRESA EXEMPLO LTDA", "cnpj": "00.000.000/0001-91"}
    OUTRO = {"tipo": "empresa", "nome": "ENTIDADE INVENTADA", "cnpj": "11.111.111/0001-11"}

    def proc(self, tipo, edital):
        return {"tipo": tipo, "numero": "1/2025", "modalidade": "x", "numero_modalidade": edital}

    def test_dispensa_de_mesmo_numero_nao_e_o_pregao(self):
        for tipo in ("Dispensa ou inexigibilidade", "Compra direta", "Outros/Não aplicável"):
            ref, lic = eo.montar_processo(self.proc(tipo, None), self.LIC, self.OUTRO, None)
            self.assertIsNone(lic)
            self.assertNotIn("credor_consta_entre_vencedores", ref)

    def test_edital_com_zero_a_esquerda_e_o_mesmo(self):
        ref, lic = eo.montar_processo(self.proc("Licitação", "2/2025"), self.LIC, self.OUTRO, None)
        self.assertEqual((ref["vinculo"], ref["credor_consta_entre_vencedores"], lic["edital"]), ("edital", False, "02/2025"))

    def test_edital_diferente_so_liga_se_o_credor_venceu(self):
        ref, lic = eo.montar_processo(self.proc("Licitação", "9/2025"), self.LIC, self.CREDOR, None)
        self.assertEqual((ref["vinculo"], ref["credor_consta_entre_vencedores"]), ("processo_e_credor", True))
        self.assertIsNotNone(lic)
        ref, lic = eo.montar_processo(self.proc("Adesão à ata de registro de preço", "9/2025"), self.LIC, self.OUTRO, None)
        self.assertIsNone(lic)
        self.assertIsNone(ref["vinculo"])


class Arquivos(unittest.TestCase):
    def test_grava_resumo_e_um_arquivo_por_emenda(self):
        tmp = tempfile.mkdtemp()
        antes = (eo.DADOS, eo.PASTA, eo.RESUMO)
        try:
            eo.DADOS, eo.PASTA, eo.RESUMO = tmp, os.path.join(tmp, "emendas"), os.path.join(tmp, "emendas-resumo.json")
            portal, tce, mov, lic, tg, man = dados()
            for nome, d in (("emendas-portal.json", portal), ("emendas.json", tce), ("emendas-tce-empenhos.json", mov),
                            ("licitacoes-prefeitura-2023.json", {"licitacoes": lic}), ("emendas-transferegov.json", tg), ("emendas-manuais.json", man)):
                json.dump(d, open(os.path.join(tmp, nome), "w", encoding="utf-8"))
            os.makedirs(eo.PASTA)
            open(os.path.join(eo.PASTA, "p999.json"), "w").write("{}")   # emenda que deixou de existir
            eo.main()
            self.assertEqual(sorted(os.listdir(eo.PASTA)), ["m-202500000009.json", "p7.json", "p8.json", "t-202300011111.json"])
            r = json.load(open(eo.RESUMO, encoding="utf-8"))
            self.assertEqual(len(r["emendas"]), 4)
            self.assertEqual(r["fontes"]["tce"]["publicado_ate"], "2026-10")
            self.assertIn("pagamento_estornado_e_refeito", r["motivos"])
            linha = next(x for x in r["emendas"] if x["id"] == "p7")
            self.assertEqual((linha["pix"], linha["recebido"], linha["primeiro_recebimento"], linha["rendimento"], linha["pago"]), (True, 100000.0, "2024-07", 200.0, 1080.0))
            self.assertEqual(linha["conferencia"]["situacoes"], ["confere", "diverge", "so_no_tce", "tce_aguardando"])
            det = json.load(open(os.path.join(eo.PASTA, "p7.json"), encoding="utf-8"))
            self.assertEqual(det["numero"], "202499990001")
            # rodar de novo sem mudança não regrava o detalhe
            t0 = os.stat(os.path.join(eo.PASTA, "p7.json")).st_mtime_ns
            eo.main()
            self.assertEqual(os.stat(os.path.join(eo.PASTA, "p7.json")).st_mtime_ns, t0)
        finally:
            eo.DADOS, eo.PASTA, eo.RESUMO = antes
            shutil.rmtree(tmp)


class Excecoes(unittest.TestCase):
    """A lista de exceções do resumo: tudo o que não confere, com os números de cada fonte; o que confere fica de fora."""
    def test_lista_so_o_que_nao_confere_com_os_valores_de_cada_fonte(self):
        o = {
            "chegada": {"portal": {"repassado": 500.0}, "tce": {"recebido": 450.0}, "conferencia": {"situacao": "diverge", "motivo": "valores_diferentes"}},
            "rendimento": {"portal": 3.0, "tce": {"total": 3.0, "meses": []}, "conferencia": {"situacao": "igual"}},
            "classificacao": {"fontes": {"portal": "Individual (Transferência Especial)", "tce": {"tipo": "Individual"}},
                              "conferencia": {"situacao": "diverge", "motivo": "codigo_tce_generico"}},
            "empenhos": [
                {"numero": "100", "ano": 2025, "empenhado": {"portal": 80.0, "portal_empenhos": None, "tce": 80.0, "conferencia": {"situacao": "confere"}},
                 "pago": {"portal_emendas": 70.0, "portal_empenhos": 80.0, "tce": 80.0, "conferencia": {"situacao": "confere"},
                          "modulo_emendas": {"situacao": "explicada", "motivo": "retencao_fora_do_modulo_de_emendas"}}},
                {"numero": "200", "ano": 2026, "empenhado": {"portal": 40.0, "portal_empenhos": None, "tce": None,
                                                              "conferencia": {"situacao": "tce_aguardando", "motivo": "mes_nao_publicado"}},
                 "pago": {"portal_emendas": 0.0, "portal_empenhos": None, "tce": None, "conferencia": None, "modulo_emendas": {"situacao": "igual"}}}],
        }
        self.assertEqual(eo.excecoes(o), [
            {"dado": "chegada", "situacao": "diverge", "motivo": "valores_diferentes", "portal": 500.0, "tce": 450.0},
            {"dado": "classificacao", "situacao": "diverge", "motivo": "codigo_tce_generico", "portal": "Individual (Transferência Especial)", "tce": "Individual"},
            {"dado": "modulo_emendas", "situacao": "explicada", "motivo": "retencao_fora_do_modulo_de_emendas", "empenho": "100/2025",
             "portal_emendas": 70.0, "portal_empenhos": 80.0},
            {"dado": "empenhado", "situacao": "tce_aguardando", "motivo": "mes_nao_publicado", "empenho": "200/2026",
             "portal": 40.0, "portal_empenhos": None, "tce": None}])

    def test_emenda_sem_nada_a_conferir_tem_lista_vazia(self):
        self.assertEqual(eo.excecoes({"chegada": None, "rendimento": None, "classificacao": {"conferencia": None}, "empenhos": []}), [])


if __name__ == "__main__":
    unittest.main()
