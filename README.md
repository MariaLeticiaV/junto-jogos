# Junto

Jogos rápidos para curtir com a sua turma, feitos para funcionar bem no celular.

## Acessar o jogo

Abra **[junto-jogos.onrender.com](https://junto-jogos.onrender.com)** em qualquer celular ou computador. Não é preciso instalar nada nem estar na mesma rede Wi-Fi.

## Jogar The Mind

1. Selecione **The Mind**, escolha um apelido e crie uma sala.
2. Compartilhe o código de seis caracteres com 1 a 3 amigos. O código fica visível para todos na sala.
3. Cada pessoa abre o mesmo link, informa o próprio apelido e digita o código.
4. Só quem criou a sala pode iniciar a partida. Cada pessoa recebe sua própria mão de cartas.
5. Joguem as cartas em ordem crescente. Há níveis de 1 a 12 e uma vida por pessoa no início.

Se alguém perder a conexão ao alternar de aplicativo ou voltar ao navegador, o jogo tenta retomar a sala e preservar a mão por até cinco minutos. O botão **Sair da sala** encerra a participação imediatamente.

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
- Completar regras e opções do The Mind.
- Implementar **Não Pode** e **Nem a Pato**.
