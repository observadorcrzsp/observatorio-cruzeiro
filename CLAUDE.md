# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## O que é

Observatório Cidadão de Cruzeiro: site estático de transparência pública de Cruzeiro-SP, publicado no GitHub Pages. Um coletor em Python ("o robô") busca dados oficiais todo dia, grava JSON já somado em `dados/`, e páginas em HTML + JS puro desenham esses dados no navegador.

Tudo é em português do Brasil: textos das páginas, nomes no código, comentários e mensagens de commit (`Área: o que mudou`, por exemplo `Educação: diretores por concurso`). Mantenha assim. O texto do site é escrito para o morador, em linguagem simples, e todo número diz de onde vem.

## Comandos

Não há build, dependências, linter nem testes. O coletor usa só a biblioteca padrão do Python (o CI roda Python 3.12).

```sh
# Ver o site localmente (as páginas fazem fetch de dados/*.json; file:// não funciona)
python3 -m http.server 8000

# Coletor: consulta os portais de verdade e regrava dados/
python3 coletor/coletar.py              # ano corrente + todos os extras diários
python3 coletor/coletar.py 2024         # um ano (também roda os extras, relativos a esse ano)
python3 coletor/coletar.py 2008-2025    # carga histórica; ano que falha é registrado e pulado
SO_LICITACOES=1 python3 coletor/coletar.py 2025         # só licitações
SO_ORCAMENTO=1 python3 coletor/coletar.py 2025          # rebusca orçamento + receitas nos arquivos de ano já existentes
SO_ORCAMENTO=receitas python3 coletor/coletar.py 2025   # só receitas

# Subcoletores sozinhos
python3 coletor/controle_mp.py                       # recomendações do MP no site da Prefeitura
python3 coletor/comissionados.py                           # comissionados: meses novos (baixa e extrai)
python3 coletor/comissionados.py baixar --mes 2026-11       # portal -> bruto/ (retoma de onde parou; --limite N para testar)
python3 coletor/comissionados.py extrair --mes 2026-11      # bruto/ -> dados/comissionados.json, sem tocar no portal
python3 coletor/educacao_tce.py --baixar 2025 2026   # baixa os CSVs do TCE-SP e regera
python3 coletor/educacao_tce.py <pasta>              # processa CSVs já baixados
```

## Publicação (`.github/workflows/pages.yml`)

- Push na `main`: só publica.
- Cron diário (08:17 UTC) ou disparo manual: roda `coletar.py`, faz commit de `dados/` e `arquivo/` como "Robô do Observatório" (`Dados atualizados em …`) e depois publica. A publicação roda mesmo se a coleta falhar, para o site continuar com os últimos dados bons.
- O passo de publicação copia uma **lista explícita de arquivos HTML** mais `assets/`, `dados/` e `arquivo/` para `_site`. Página nova precisa entrar nessa linha de `cp`, senão não vai ao ar.
- `__V__` no HTML (`?v=__V__` nos links de CSS/JS e no script de recarga embutido) é trocado por `<sha>-<timestamp>` na publicação, e `versao.txt` é gravado; o script embutido recarrega a página quando a versão publicada é outra. Use `?v=__V__` em toda referência nova a CSS/JS. Localmente `__V__` fica literal e o script não faz nada.

Como o robô faz commit na `main` todo dia, faça pull antes de dar push.

## Arquitetura

### Coletor → `dados/`

`coletor/coletar.py` é o único ponto de entrada que o CI roda. `main()` coleta o ano de cada item de `ENTIDADES` (só `prefeitura`, id 2 no portal, está ligada; o portal também tem 1 Câmara, 3 SAAE, 4 ESC). Quando roda para um ano só, executa em seguida cada extra no seu próprio `try/except`, para que uma fonte com erro não pare as outras: dívida (Tesouro/Siconfi), fila das creches, pessoal da educação, `comissionados.main()`, `controle_mp.main()`, `educacao_tce.atualizar()` e licitações do ano anterior e do corrente.

Conferência obrigatória: em `coletar_ano`, a soma do `empenhado` tem de bater com o total do próprio portal com diferença de até R$ 1; se não bater, a execução para com `Soma não confere com o portal`. Não afrouxe isso: é a garantia de que os números do site são os oficiais.

Nomes dos arquivos em `dados/`:

- `<chave>-<ano>.json`: um arquivo por ano; `<chave>.json` é a cópia do ano corrente, que as páginas abrem por padrão; `<chave>-anos.json` é o índice entre anos (refeito por `indice()`).
- O mesmo padrão vale para `licitacoes-prefeitura-*` e `educacao-*`.

**Gerado × mantido à mão.** A maior parte de `dados/` é regravada pelo robô; mexa no coletor, não na saída. Estes arquivos são escritos à mão e nenhum script toca neles:

- `notas.json`: notas ligadas ao `id_contrato` do portal
- `notas-educacao.json`: notas ligadas ao código INEP da escola
- `controle.json`: resumos das recomendações do MP e dos pontos dos relatórios do TCE
- `educacao-escolas.json` (Censo Escolar), `educacao-ideb.json` (INEP)

`comissionados.json` é misto: o robô regrava `meses`, `atual` e a coluna `portal` da tabela `lei`; as linhas da tabela `lei` (`cargo`, `cargo_portal`, `vagas`) são escritas à mão. Quem gera é `coletor/comissionados.py`, em duas etapas: `baixar` guarda em `bruto/remuneracoes/prefeitura/AAAA-MM/` as respostas do portal como vieram (folha do mês, um arquivo por holerite, lista de servidores ativos) e `extrair` lê só essa pasta e grava as somas. A fonte é a consulta antiga de Remunerações do portal (`websis/.../lai_remuneracoes`); o vínculo vem do campo "Vínculo" do holerite, não de uma lista de cargos, porque a API nova não informa o vínculo por servidor. Agentes políticos (prefeito, secretários, chefe de gabinete) são contados à parte, nos campos `agentes_politicos` e `gasto_agentes_politicos`, e nunca somados aos comissionados. O histórico também pode ser regravado a partir da base de holerites do projeto sp-cruzeiro: `coletor/comissionados_sp_cruzeiro.sql` gera um CSV só com somas e `comissionados.py importar` o grava. Um mês novo são cerca de 3 mil holerites, um por vez e sem pausa (uns 15 minutos); mês já gravado não é coletado de novo, e `extrair` se recusa a somar um mês com holerite faltando. Os meses de 2021-01 a 2026-11 foram carregados uma vez a partir de uma coleta completa de holerites feita fora deste repositório, com as mesmas definições; a extração foi conferida contra ela em 2021-01 e 2026-11.

As notas nunca alteram o dado oficial; aparecem ao lado dele e precisam dizer de onde vem a informação.

`controle.html` junta duas fontes: o `controle.json`, escrito à mão, e o `controle-mp-portal.json`, gerado pelo robô. Itens do portal cujo `link` não bate com nenhuma `pagina` do arquivo manual aparecem como "ainda sem resumo". O `controle_mp.py` também guarda cada PDF em `arquivo/mp/<sha1 da url, 12 caracteres>.pdf` e mantém os itens que depois somem do site da Prefeitura (`sumiu_da_busca_em`).

### Regras de privacidade embutidas nos coletores

- Nenhum CPF é gravado. Pessoas físicas entram só como total agregado nos gastos e, nos contratos, só com o nome.
- A fila das creches guarda só totais: nunca nome, protocolo ou qualquer dado por criança.
- Dados de educação do TCE: pessoas físicas são somadas, nunca listadas por nome ou documento.
- Comissionados: a pasta `bruto/` tem nome, CPF mascarado e pagamento de cada pessoa. Ela está no `.gitignore` e nunca deve ser commitada nem publicada (o workflow só envia `dados/` e `arquivo/`); em `dados/comissionados.json` só entram somas.

Preserve essas regras ao acrescentar campos ou fontes novas.

### Front-end

Seis páginas independentes na raiz (`index`, `prefeitura`, `educacao`, `licitacoes`, `casos`, `controle`), um `assets/estilo.css` compartilhado e um script IIFE por página em `assets/` (estilo ES5, sem módulos, sem framework, sem bundler). Não há templates: o menu do cabeçalho, o rodapé, o script de recarga de versão e o trecho do GoatCounter estão repetidos em cada HTML, então mudar o menu significa editar os seis arquivos.

Cada script redefine seus próprios utilitários (`$`, `esc`, `brl`, `json`) em vez de compartilhá-los. Todo texto vindo dos dados passa por `esc()` antes de entrar em `innerHTML`. O ano é escolhido por `?ano=AAAA`. Valores em dinheiro aparecem sempre completos, com centavos.

As fotos do topo são definidas por página com `style="--foto:url(img/….jpg)"`; o caminho é relativo a `assets/estilo.css`, onde a variável é usada.
