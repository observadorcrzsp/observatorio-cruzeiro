"""Testes do coletor do TCE para emendas. Dados de exemplo sintéticos em testes/exemplos/tce (nada é real).
Rodar: python3 -m unittest discover -s testes"""
import json
import os
import shutil
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(AQUI), "coletor"))
import emendas_tce as et  # noqa: E402

EX = os.path.join(AQUI, "exemplos", "tce")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.antes = (et.DEST, et.DEST_MOV, et.PORTAL_JSON)
        et.DEST = os.path.join(self.tmp, "emendas.json")
        et.DEST_MOV = os.path.join(self.tmp, "emendas-tce-empenhos.json")
        et.PORTAL_JSON = os.path.join(self.tmp, "emendas-portal.json")
        # o portal liga o empenho 300/2024 a uma emenda, embora o código de aplicação no TCE não seja de emenda
        json.dump({"emendas": [{"empenhos": [{"empenho": "300", "data": "05/05/2024"}]}]}, open(et.PORTAL_JSON, "w"))

    def tearDown(self):
        et.DEST, et.DEST_MOV, et.PORTAL_JSON = self.antes
        shutil.rmtree(self.tmp)

    def rodar(self, anos_rec, anos_desp, anos_rp, mesclar=True):
        """Simula uma rodada do robô, que só baixa alguns anos."""
        pasta = tempfile.mkdtemp(dir=self.tmp)
        for a in anos_rec:
            shutil.copy(os.path.join(EX, "receitas-cruzeiro-%d.csv" % a), pasta)
        for a in anos_desp:
            shutil.copy(os.path.join(EX, "despesas-cruzeiro-%d.csv" % a), pasta)
        for a in anos_rp:
            shutil.copy(os.path.join(EX, "cruzeiro-%d.zip.csv" % a), pasta)
        out = et.main(pasta, mesclar=mesclar)
        return out, json.load(open(et.DEST_MOV, encoding="utf-8"))


class Movimentos(Base):
    def setUp(self):
        super().setUp()
        self.out, self.mov = self.rodar([2024, 2025, 2026], [2024, 2025, 2026], [2025, 2026], mesclar=False)
        self.e = self.mov["empenhos"]

    def test_estorno_nos_restos_a_pagar_vem_negativo_e_nao_soma(self):
        # pago 500 e estornado no mesmo dia (10/02), pago de novo em 12/02: o total pago é 500, não 1500
        pg = self.e["200-2024"]["pagamentos"]
        self.assertEqual(pg, [{"data": "2025-02-10", "valor": 500.0}, {"data": "2025-02-10", "valor": -500.0},
                              {"data": "2025-02-12", "valor": 500.0}])
        self.assertEqual(sum(i["valor"] for i in pg), 500.0)

    def test_estorno_nas_despesas_do_ano_fica_como_movimento_negativo(self):
        pg = self.e["300-2024"]["pagamentos"]
        self.assertEqual([i["valor"] for i in pg], [300.0, -300.0, 300.0])
        self.assertEqual([i["data"] for i in pg], ["2024-06-06", "2024-06-07", "2024-06-08"])

    def test_linha_repetida_em_dois_balancetes_conta_uma_vez(self):
        self.assertEqual(self.e["600-2024"]["liquidacoes"], [{"data": "2025-01-30", "valor": 700.0}])
        self.assertEqual(self.e["600-2024"]["pagamentos"], [{"data": "2025-02-15", "valor": 700.0}])

    def test_inscricao_repetida_em_arquivos_de_anos_diferentes_nao_dobra(self):
        self.assertEqual(self.e["200-2024"]["rp"]["inscrito"], 500.0)
        self.assertEqual(self.e["700-2024"]["rp"]["inscrito"], 400.0)

    def test_cancelamento_de_resto_a_pagar(self):
        self.assertEqual(self.e["700-2024"]["rp"]["cancelamentos"], [{"data": "2025-03-20", "valor": 100.0}])
        self.assertEqual(self.e["700-2024"]["pagamentos"], [{"data": "2026-05-05", "valor": 300.0}])

    def test_empenhado_liquido_de_reforco_e_anulacao(self):
        self.assertEqual(self.e["800-2024"]["empenhado"], 750.0)

    def test_pagamentos_do_mesmo_dia_no_ano_do_empenho(self):
        self.assertEqual(self.e["100-2024"]["pagamentos"], [{"data": "2024-10-01", "valor": 64.0}, {"data": "2024-10-15", "valor": 936.0}])
        self.assertEqual(self.e["100-2024"]["liquidacoes"], [{"data": "2024-10-01", "valor": 1000.0}])

    def test_so_entram_empenhos_de_emenda_ou_ligados_pelo_portal(self):
        self.assertIn("300-2024", self.e)       # ligado pelo portal
        self.assertNotIn("400-2024", self.e)    # nem emenda nem no portal
        self.assertNotIn("999-2024", self.e)    # outro órgão

    def test_ultimo_mes_publicado(self):
        self.assertEqual(self.mov["publicado_ate"], "2026-08")

    def test_pessoa_fisica_nunca_tem_nome(self):
        # o arquivo de movimentos não leva nome de ninguém; no emendas.json o credor vira "Pessoa física" e o CPF é mascarado
        self.assertNotIn("PESSOA INVENTADA", open(et.DEST_MOV, encoding="utf-8").read())
        self.assertNotIn("000.000.000-00", open(et.DEST, encoding="utf-8").read())
        self.assertNotIn("PESSOA INVENTADA DA SILVA", open(et.DEST, encoding="utf-8").read())
        todos = self.out["empenhos_sem_emenda"] + [i for e in self.out["emendas"] for i in e["empenhos"]]
        self.assertEqual([i["credor"] for i in todos if i["empenho"] == "500-2024"], ["Pessoa física"])

    def test_arquivo_de_movimentos_tem_um_empenho_por_linha(self):
        linhas = open(et.DEST_MOV, encoding="utf-8").read().splitlines()
        self.assertEqual(sum(1 for l in linhas if l.startswith('"') and "-20" in l[:12]), len(self.e))


class Rendimento(Base):
    def test_formato_total_e_meses(self):
        out, _ = self.rodar([2024, 2025, 2026], [2024], [], mesclar=False)
        r = out["emendas"][0]["rendimentos"]
        self.assertEqual(r["total"], 200.0)
        self.assertEqual(r["meses"], [{"mes": "2024-07", "valor": 100.0}, {"mes": "2024-08", "valor": 50.0},
                                      {"mes": "2025-01", "valor": 20.0}, {"mes": "2026-03", "valor": 30.0}])

    def test_rendimento_nao_diminui_na_virada_de_ano(self):
        # em 2025 o robô baixa 2024 e 2025; em 2026 baixa 2025 e 2026. O rendimento de 2024 tem de continuar lá.
        a, _ = self.rodar([2024, 2025], [2024, 2025], [2025])
        total_2025 = a["emendas"][0]["rendimentos"]["total"]
        self.assertEqual(total_2025, 170.0)
        b, _ = self.rodar([2025, 2026], [2025, 2026], [2025, 2026])
        r = b["emendas"][0]["rendimentos"]
        self.assertGreaterEqual(r["total"], total_2025)
        self.assertEqual(r["total"], 200.0)
        self.assertIn({"mes": "2024-07", "valor": 100.0}, r["meses"])
        # e o dinheiro que chegou em 2024 também continua
        self.assertEqual(b["emendas"][0]["recebido"], 100000.0)

    def test_rodar_duas_vezes_os_mesmos_anos_nao_dobra(self):
        self.rodar([2024, 2025], [2024, 2025], [2025])
        b, _ = self.rodar([2024, 2025], [2024, 2025], [2025])
        self.assertEqual(b["emendas"][0]["rendimentos"]["total"], 170.0)

    def test_arquivo_anterior_no_formato_antigo_nao_quebra(self):
        a, _ = self.rodar([2024, 2025], [2024, 2025], [2025])
        velho = json.load(open(et.DEST, encoding="utf-8"))
        for e in velho["emendas"]:
            e["rendimentos"] = 170.0   # formato antigo: só o número
        json.dump(velho, open(et.DEST, "w", encoding="utf-8"))
        b, _ = self.rodar([2025, 2026], [2025, 2026], [2026])
        # sem os meses não há como preservar 2024; fica o que foi relido, sem erro
        self.assertEqual(b["emendas"][0]["rendimentos"], {"total": 50.0, "meses": [{"mes": "2025-01", "valor": 20.0}, {"mes": "2026-03", "valor": 30.0}]})


class Mescla(Base):
    def test_movimentos_antigos_ficam_e_os_relidos_nao_dobram(self):
        _, a = self.rodar([2024, 2025], [2024, 2025], [2025])
        _, b = self.rodar([2025, 2026], [2025, 2026], [2025, 2026])
        e = b["empenhos"]
        # despesas de 2024 não foram relidas: o que é de 2024 vem do arquivo anterior
        self.assertEqual(e["100-2024"], a["empenhos"]["100-2024"])
        self.assertEqual(e["800-2024"]["empenhado"], 750.0)
        # restos a pagar de 2025 foram relidos: não dobram
        self.assertEqual(sum(i["valor"] for i in e["200-2024"]["pagamentos"]), 500.0)
        self.assertEqual(e["600-2024"]["liquidacoes"], [{"data": "2025-01-30", "valor": 700.0}])
        # e o pagamento de 2026 (restos de 2026) entra
        self.assertEqual(e["700-2024"]["pagamentos"], [{"data": "2026-05-05", "valor": 300.0}])
        self.assertEqual(e["700-2024"]["rp"], {"inscrito": 400.0, "cancelamentos": [{"data": "2025-03-20", "valor": 100.0}]})

    def test_restos_nao_relidos_ficam(self):
        self.rodar([2024, 2025], [2024, 2025], [2025])
        _, b = self.rodar([2026], [2026], [2026])   # só 2026: os restos de 2025 não foram relidos
        self.assertEqual(sum(i["valor"] for i in b["empenhos"]["200-2024"]["pagamentos"]), 500.0)
        self.assertEqual(b["empenhos"]["700-2024"]["rp"]["cancelamentos"], [{"data": "2025-03-20", "valor": 100.0}])
        self.assertEqual(b["publicado_ate"], "2026-08")

    def test_arquivo_de_restos_que_repete_o_ano_anterior_nao_dobra(self):
        # o arquivo de restos de 2026 repete a inscrição de 2024 e pode repetir movimentos de 2025:
        # rodar só com ele, sobre um arquivo que já tinha 2025, não pode dobrar nada
        _, a = self.rodar([2024, 2025], [2024, 2025], [2025])
        velho = json.load(open(et.DEST_MOV, encoding="utf-8"))
        _, b = self.rodar([2026], [2026], [2026])
        _, c = self.rodar([2026], [2026], [2026])
        self.assertEqual(b["empenhos"]["200-2024"], a["empenhos"]["200-2024"])
        self.assertEqual(c["empenhos"], b["empenhos"])
        self.assertEqual(et._juntar([{"data": "2024-01-25", "valor": 9051.56}], [{"data": "2024-01-25", "valor": 9051.56}], 2023, {2025, 2026}, {2025, 2026}),
                         [{"data": "2024-01-25", "valor": 9051.56}])
        # dois pagamentos iguais no mesmo dia, lidos agora, continuam sendo dois
        self.assertEqual(len(et._juntar([], [{"data": "2026-05-08", "valor": 20000.0}] * 2, 2025, {2025, 2026}, {2026})), 2)

    def test_empenho_liga_a_emenda_pelos_restos_a_pagar(self):
        out, _ = self.rodar([2024, 2025], [2024, 2025], [2025], mesclar=False)
        ligados = {i["empenho"] for e in out["emendas"] for i in e["empenhos"]}
        self.assertIn("200-2024", ligados)


if __name__ == "__main__":
    unittest.main()
