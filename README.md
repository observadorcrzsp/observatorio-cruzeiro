# observatorio-cruzeiro
Observatório Cidadão de Cruzeiro-SP: dados oficiais da Prefeitura, SAAE e Câmara, explicados para o morador.

## Como funciona
- `coletor/coletar.py` consulta a API do Portal da Transparência (GeoSiap) e grava `dados/prefeitura.json`, já somado e sem CPF. Confere o total com o total do próprio portal e para se não bater.
- `.github/workflows/pages.yml` roda o coletor todo dia às 5h17 (Brasília), guarda os dados e republica o site. Também dá para rodar à mão em Actions › "Coletar dados e publicar site" › Run workflow.
- `dados/notas.json` guarda as notas escritas à mão sobre contratos (sempre com a fonte).

Entidades no portal: 2 Prefeitura, 1 Câmara, 3 SAAE, 4 ESC.
