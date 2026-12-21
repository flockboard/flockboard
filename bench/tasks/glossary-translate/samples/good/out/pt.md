# Harborline 4.0: chegou o Tidepool

Hoje lançamos o Harborline 4.0, a maior atualização desde que lançamos o plano gratuito há dois anos. O destaque é o Tidepool, uma nova forma de ver cada execução do seu espaço de trabalho em um só lugar.

## Por que criamos o Tidepool

As equipes nos contaram a mesma história muitas vezes. Uma implantação falha às 2 da manhã, o engenheiro de plantão abre cinco abas e ninguém sabe dizer qual execução mudou o quê. Os logs ficam em uma ferramenta, o painel em outra e o botão de reversão em outro lugar. O Tidepool reúne tudo isso.

## O que há de novo

- **Uma linha do tempo por espaço de trabalho.** Cada execução, de um teste rápido a uma implantação completa em produção, aparece em uma única linha do tempo. Clique em uma execução para ver as entradas, os logs e as pessoas que a aprovaram.
- **Reversão com um clique.** Se uma execução der errado, você pode iniciar uma reversão direto da linha do tempo. O Harborline mantém prontas as dez últimas execuções bem-sucedidas, então uma reversão costuma terminar em menos de um minuto.
- **Um painel mais tranquilo.** O novo painel mostra apenas o que precisa de atenção: execuções com falha, aprovações pendentes e alertas para quem estiver de plantão nesta semana. Todo o resto está a um clique.
- **Sincronização mais rápida pelo terminal.** O `hbl sync` agora envia apenas os arquivos alterados, então sincronizar um espaço de trabalho grande leva segundos em vez de minutos.

## Para equipes de plantão

Trabalhamos com engenheiros de plantão de quarenta empresas durante a criação do Tidepool. O pedido principal era simples: durante um incidente, mostre a última execução boa e me deixe voltar para ela. É exatamente isso que o fluxo de reversão faz. Os alertas do painel agora levam direto à execução que os disparou.

## Preços

O Tidepool está incluído em todos os planos, inclusive no plano gratuito. Espaços de trabalho no plano gratuito guardam trinta dias de histórico de execuções; os planos pagos guardam um ano inteiro. Futuramente, equipes no plano gratuito poderão comprar histórico extra sem fazer upgrade.

## O que vem a seguir

Esta versão é um primeiro passo. Futuramente, vamos abrir a linha do tempo do Tidepool para ferramentas de terceiros por meio de uma API pública, e planejamos levar a mesma reversão com um clique às migrações de banco de dados. Se você usa o `hbl sync` na sua CI, atualize a CLI para a versão 4.0 antes de segunda-feira.

## Experimente hoje

O Harborline 4.0 já está sendo liberado. Abra seu espaço de trabalho, escolha Tidepool na barra lateral e selecione qualquer execução para começar. Dúvidas? Nossa equipe de suporte e o fórum da comunidade estão prontos para ajudar.
