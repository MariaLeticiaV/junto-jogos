# Junto

Jogos rápidos para curtir com a sua turma, feitos para funcionar bem no celular.

## Acessar o jogo

Abra **[junto-jogos.onrender.com](https://junto-jogos.onrender.com)** em qualquer celular ou computador. Não é preciso instalar nada nem estar na mesma rede Wi-Fi.

## Jogar The Mind

1. Selecione **The Mind**, escolha um apelido e crie uma sala.
2. Compartilhe o código de seis caracteres com até 5 amigos. O código fica visível para todos na sala.
3. Cada pessoa abre o mesmo link, informa o próprio apelido e digita o código.
4. Só quem criou a sala pode iniciar a partida. Cada pessoa recebe sua própria mão de cartas.
5. Joguem as cartas em ordem crescente. Com 2 pessoas, são 12 níveis e 2 vidas iniciais; com 3, 10 níveis e 3 vidas; com 4, 8 níveis e 4 vidas; com 5, 6 níveis e 5 vidas; com 6, 5 níveis e 5 vidas.

O manual oficial é para 2 a 4 pessoas. Jogar com 5 ou 6 é uma adaptação do site; os níveis máximos foram ajustados e as vidas iniciais ficam limitadas a 5.

Ao concluir os níveis 3, 6 e 9, o grupo ganha uma vida, até o limite de 5. Se alguém jogar uma carta fora de ordem, o grupo perde uma vida e descarta as cartas menores que ainda estavam nas mãos. A partida termina se as vidas acabarem.

Se alguém sair durante uma partida, a rodada volta ao início e o aviso sobre a saída desaparece quando a primeira rodada após o reinício for concluída.

Se alguém perder a conexão ao alternar de aplicativo ou voltar ao navegador, o jogo tenta retomar a sala e preservar a mão por até cinco minutos. O botão **Sair da sala** encerra a participação imediatamente.

## Jogar Nem a Pato

1. Selecione **Nem a Pato**, escolha um apelido e crie a sala.
2. Compartilhe o código com a turma. A partida aceita de 2 a 10 pessoas e só começa quando quem criou a sala iniciar.
3. Em cada uma das 10 rodadas, a pessoa da vez faz um palpite numérico maior que o anterior ou contesta com **Nem a Pato!**.
4. Ao contestar, a resposta é revelada e a carta vai para quem perdeu o desafio. Quem contestou começa a rodada seguinte.
5. Cada carta vale 1 pato. No fim, quem tiver mais cartas perde; se houver empate na maior quantidade, todos os empatados perdem.

A versão digital traz 112 perguntas numéricas próprias, divididas entre 10 categorias. Cada partida sorteia 10 perguntas e garante pelo menos uma de cada categoria. Algumas perguntas trazem uma data ou referência para deixar claro quando o dado pode variar. As cartas físicas e os módulos avançados não estão incluídos ainda.

## Jogar Não Pode

1. Selecione **Não Pode**, reúna de 3 a 8 pessoas e quem criou a sala inicia a partida.
2. Com 4 a 8 pessoas, o site forma dois times equilibrados. Cada pessoa recebe duas vezes de 60 segundos para descrever palavras ao próprio time, sem dizer os cinco termos proibidos. Os turnos da mesma pessoa não são consecutivos. O time adversário vê a carta e pode fiscalizar.
3. O passador marca **Acertamos!** para pontuar. Se o time adversário sinalizar **NÃO PODE!**, a carta é descartada sem ponto.
4. Com 3 pessoas, a partida usa o modo **Todos contra o passador**: uma pessoa descreve e as outras duas tentam adivinhar; quem tocar primeiro em **Acertamos!** ganha o ponto. Cada pessoa passa duas vezes, sem turnos consecutivos.
5. A partida termina depois de todas as pessoas terem passado duas vezes; vence o time ou jogador com mais pontos.

Esta é uma adaptação digital com cartas originais. Como a descrição e os palpites são falados, cada grupo deve usar conversa presencial ou uma chamada de voz/vídeo à parte. A carta sinalizada como proibida é descartada sem ponto como regra desta versão.

## Hospedagem

O site e o servidor Socket.IO estão publicados juntos no Render, no plano Free. Após um período sem uso, o primeiro acesso pode levar cerca de um minuto para acordar o serviço. As salas ficam na memória do servidor; se o processo reiniciar, as salas abertas são encerradas.

## Desenvolvimento local

É necessário ter Node.js instalado. Na primeira execução, instale as dependências e inicie o servidor:

```powershell
npm install
npm start
```

O site ficará em `http://localhost:8000`. Para trocar a porta, use `npm start -- 8001`.

## Próximas evoluções

- Persistir salas para sobreviver a reinicializações do servidor.
- Criar mais jogos e modos de sala.
