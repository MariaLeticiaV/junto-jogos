# Junto

Protótipo mobile-first de uma coleção de jogos para jogar em grupo. O primeiro jogo jogável é **The Mind**, com salas em tempo real.

## Preparar e iniciar

É necessário ter Node.js instalado. Na primeira execução, instale a dependência e inicie o servidor:

```powershell
npm install
npm start
```

O site fica em `http://localhost:8000`. Se essa porta já estiver ocupada, rode `npm start -- 8001` e use a porta 8001.

## Hospedar para jogar de qualquer lugar

O arquivo `render.yaml` prepara um único serviço público no Render: ele entrega o site e mantém as salas Socket.IO no mesmo endereço. O plano configurado é o Free. Para publicar, conecte um repositório GitHub à conta Render e crie o serviço a partir do Blueprint deste arquivo. O Render fornece um endereço HTTPS público para compartilhar com a turma.

No plano Free, o serviço pode dormir após 15 minutos sem tráfego e levar cerca de um minuto para despertar. As salas vivem na memória do servidor e são encerradas se o processo reiniciar. Esta versão ainda não persiste partidas entre reinícios nem tem reconexão de jogadores.

## Jogar The Mind

1. Em um aparelho, selecione The Mind, digite um apelido e crie a sala.
2. Compartilhe o código de seis caracteres com 1 a 3 amigos.
3. Cada amigo abre o mesmo endereço, digita seu apelido e o código da sala.
4. O anfitrião começa quando houver pelo menos duas pessoas. Cada celular recebe apenas as cartas daquele jogador.
5. Joguem em ordem crescente. Há níveis progressivos de 1 a 12 e uma vida por pessoa no início.

O servidor embaralha e distribui as cartas, valida jogadas e publica somente o estado público da mesa e a mão individual de cada jogador. As salas ficam na memória do processo; reiniciar o servidor encerra as salas abertas. Este protótipo é para pessoas na mesma rede local; para jogar de redes diferentes, o servidor precisará ser publicado na internet.

## Próximas evoluções

- Reconexão à sala depois de atualizar a página.
- Regras completas e opções do The Mind.
- Salas públicas na internet e persistência.
- Implementar Não Pode e Nem a Pato na mesma estrutura de salas.
