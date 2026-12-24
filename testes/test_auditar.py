"""Testes da auditoria: os dados inventados passam sem erro, e cada defeito plantado é pego pela regra certa."""
import copy
import os
import sys
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(AQUI), "coletor"))
sys.path.insert(0, AQUI)
import auditar  # noqa: E402
import emendas_objeto as eo  # noqa: E402
from test_emendas_objeto import dados  # noqa: E402


def cenario():
    portal, tce, mov, lic, tg, man = dados()
    objs = eo.montar(portal, tce, mov, lic, tg, man)
    detalhes = {o["id"]: o for o in objs}
    resumo = {"emendas": [eo.resumir(o) for o in objs]}
    return portal, tce, mov, lic, resumo, detalhes


class Auditoria(unittest.TestCase):
    def setUp(self):
        self.c = list(copy.deepcopy(cenario()))
        # os dados inventados usam o domínio reservado exemplo.invalid no lugar dos endereços oficiais
        oficiais = auditar.DOMINIOS_OFICIAIS
        auditar.DOMINIOS_OFICIAIS = oficiais + ("exemplo.invalid",)
        self.addCleanup(setattr, auditar, "DOMINIOS_OFICIAIS", oficiais)

    def falhas(self):
        r = auditar.auditar(*self.c)
        return {k for k, f in r.falhas.items() if f and auditar.REGRAS[k][0] == auditar.ERRO}

    def emp(self, numero="100"):
        return next(e for e in self.c[5]["p7"]["empenhos"] if e["numero"] == numero)

    def test_dados_corretos_passam_sem_erro(self):
        r = auditar.auditar(*self.c)
        self.assertEqual({k: f for k, f in r.falhas.items() if f and auditar.REGRAS[k][0] == auditar.ERRO}, {})
        self.assertGreater(sum(r.conferidos.values()), 50)

    def test_arquivo_de_detalhe_faltando(self):
        del self.c[5]["p8"]
        self.assertIn("COB-1", self.falhas())

    def test_emenda_do_tce_usada_duas_vezes(self):
        outro = copy.deepcopy(self.c[5]["p7"])
        outro["id"] = "p8"
        self.c[5]["p8"] = outro
        self.assertIn("COB-2", self.falhas())

    def test_resumo_diferente_do_detalhe(self):
        self.c[4]["emendas"][0]["autor"] = "Outro Nome"
        self.assertIn("COB-3", self.falhas())

    def test_excecao_da_lista_diferente_do_detalhe(self):
        # a página explica o sinal com os números da lista: eles têm de ser os do detalhe
        self.assertNotIn("EXC-1", self.falhas())
        self.c[4]["emendas"][0]["excecoes"] = [{"dado": "chegada", "situacao": "diverge", "motivo": "valores_diferentes", "portal": 1.0, "tce": 2.0}]
        self.assertIn("EXC-1", self.falhas())

    def test_lista_sem_o_campo_de_excecoes(self):
        del self.c[4]["emendas"][0]["excecoes"]
        self.assertIn("EXC-1", self.falhas())

    def test_emenda_ligada_a_emenda_do_tce_de_outro_valor(self):
        self.c[1]["emendas"][1]["recebido"] = 9999.0   # a casada pela proposta
        self.assertIn("VIN-2", self.falhas())

    def test_valor_recebido_que_nao_e_o_do_tce(self):
        self.c[5]["p7"]["chegada"]["tce"]["recebido"] = 1.0
        self.assertIn("VIN-4", self.falhas())

    def test_empenho_que_nao_esta_na_fonte(self):
        self.c[0]["emendas"][0]["empenhos"].pop()
        self.assertIn("EMP-1", self.falhas())

    def test_empenho_em_duas_emendas(self):
        self.c[0]["emendas"][1]["empenhos"] = [copy.deepcopy(self.c[0]["emendas"][0]["empenhos"][0])]
        self.c[5]["p8"]["empenhos"] = [copy.deepcopy(self.emp())]
        self.assertIn("EMP-2", self.falhas())

    def test_pagamento_alterado(self):
        self.emp()["pagamentos"][2]["valor"] = 900.0
        self.assertIn("EMP-4", self.falhas())

    def test_confere_com_valores_diferentes(self):
        self.emp()["pago"]["tce"] = 5.0
        self.assertTrue({"EMP-4", "EMP-5"} <= self.falhas())

    def test_cnpj_trocado(self):
        self.emp()["credor"]["cnpj"] = "22.222.222/0001-22"
        self.assertIn("EMP-7", self.falhas())

    def test_prazo_errado(self):
        self.emp()["prazos"]["dias_empenho_ate_1o_pagamento"] = 1
        self.assertIn("EMP-8", self.falhas())

    def test_dispensa_ligada_a_licitacao(self):
        self.emp()["processo"]["tipo"] = "Dispensa ou inexigibilidade"
        self.assertIn("LIC-1", self.falhas())

    def test_licitacao_de_outro_edital(self):
        self.c[3][0]["edital"] = "99/2023"
        self.c[3][0]["vencedores"] = []
        self.assertIn("LIC-2", self.falhas())

    def test_credor_marcado_como_vencedor_sem_ser(self):
        self.emp("20")["processo"]["credor_consta_entre_vencedores"] = True
        self.assertIn("LIC-3", self.falhas())

    def test_link_fora_de_endereco_oficial(self):
        self.c[5]["p7"]["documentos"].append({"nome": "x", "url": "https://exemplo.com/arquivo.pdf"})
        self.assertIn("FON-2", self.falhas())

    def test_cpf_e_conta_bancaria(self):
        self.emp()["historico"] = "Pagamento a 123.456.789-09"
        self.c[5]["p7"]["chegada"]["contas"] = [{"banco": "x", "agencia": "1"}]
        self.assertTrue({"PRI-1", "PRI-2"} <= self.falhas())

    def test_pessoa_fisica_com_nome(self):
        self.emp("500")["credor"]["nome"] = "PESSOA INVENTADA"
        self.assertIn("PRI-3", self.falhas())

    def test_lista_os_arquivos_auditados_e_os_que_falharam(self):
        r = auditar.auditar(*self.c)
        self.assertIn("dados/emendas/p7.json", r.arquivos)
        self.assertIn("dados/emendas-resumo.json", r.arquivos)
        self.assertGreater(r.arquivos["dados/emendas/p7.json"]["conferencias"], 10)
        self.assertEqual(r.arquivos_com_falha("erros"), {})
        self.emp()["pago"]["tce"] = 5.0
        r = auditar.auditar(*self.c)
        self.assertEqual(list(r.arquivos_com_falha("erros")), ["dados/emendas/p7.json"])
        self.assertIn("EMP-4", r.arquivos_com_falha("erros")["dados/emendas/p7.json"])
        padrao, com_ok = auditar.relatorio(r), auditar.relatorio(r, com_ok=True)
        # agrupado pela regra: o texto da regra uma vez e, abaixo, o arquivo com o texto da falha
        self.assertIn("EMP-4 · 1 falhas em 1 arquivos · Os pagamentos do objeto", padrao)
        self.assertIn("  p7.json: empenho 100/2024: pago no TCE 5.0 × soma 1000.0", padrao)
        self.assertNotIn("p8.json", padrao)       # sem o parâmetro, arquivo e regra ok não são listados
        self.assertNotIn("COB-1", padrao)
        self.assertIn("p8.json", com_ok)
        self.assertIn("COB-1 ·", com_ok)

    def test_amostra_traz_onde_conferir(self):
        a = auditar.amostrar(self.c[0], self.c[2], self.c[5], 2, 1)
        self.assertIn("emenda casada pelo número", a)
        item = a["empenho com retenção"]["sorteados"][0]
        self.assertEqual(item["empenho"], "100/2024")
        self.assertIn("id_empenho=9001", item["portal_pagamentos"][0])
        self.assertEqual(a, auditar.amostrar(self.c[0], self.c[2], self.c[5], 2, 1))   # mesma semente, mesma amostra


if __name__ == "__main__":
    unittest.main()
